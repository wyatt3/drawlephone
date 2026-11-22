import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { loadPromptData } from '../src/prompts.js';
import { RoomManager } from '../src/rooms.js';

loadPromptData(config.dataDir);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(overrides = {}) {
  const emitter = {
    toRoom(room, event, payload) {
      for (const player of room.players.values()) {
        if (!player.socketId) continue;
        const value = typeof payload === 'function' ? payload(player.id) : payload;
        void event;
        void value;
      }
    },
  };
  const manager = new RoomManager(
    { ...config, disconnectTimeoutMs: 20, revealPromptMs: 5, revealDrawingMs: 5, ...overrides },
    emitter,
  );
  return manager;
}

function makeGroup(manager, count = 4) {
  const host = manager.createRoom('Host');
  manager.attachSocket(host.playerId, `socket-${host.playerId}`);
  const ids = [host.playerId];
  for (let i = 1; i < count; i += 1) {
    const joined = manager.joinRoom(host.code, `Player ${i}`);
    assert.equal(joined.ok, true);
    manager.attachSocket(joined.playerId, `socket-${joined.playerId}`);
    ids.push(joined.playerId);
  }
  return { code: host.code, ids, room: manager.findRoom(host.code) };
}

function pickPrompts(manager, room, ids) {
  assert.equal(manager.startRound(ids[0]).ok, true);
  for (const id of ids) {
    const state = manager.projectState(room, id);
    assert.equal(state.phase, 'PROMPT_SELECTION');
    assert.ok(state.prompt.offers.length > 0);
    assert.equal(manager.submitPrompt(id, { text: state.prompt.offers[0], custom: false }).ok, true);
  }
  assert.equal(room.phase, 'PLAYING');
}

function finishGameplay(manager, room, ids) {
  let guard = 0;
  while (room.phase === 'PLAYING' && guard < 200) {
    for (const id of ids) {
      if (room.phase !== 'PLAYING') break;
      const task = manager.projectState(room, id).game?.task;
      if (!task) continue;
      const output = task.kind === 'draw' ? [{ size: 5, points: [{ x: 0.1, y: 0.1 }] }] : 'a guess';
      const result = manager.submitStep(id, task.stepId, output);
      assert.equal(result.ok, true, result.error);
    }
    guard += 1;
  }
  assert.ok(guard < 200, 'gameplay did not finish');
  assert.equal(room.phase, 'REVEAL');
}

function finishReveal(manager, room) {
  let guard = 0;
  while (room.phase === 'REVEAL' && guard < 200) {
    const owner = manager.currentRevealOwner(room);
    const result = manager.advanceRevealByPlayer(owner);
    if (!result.ok) manager.advanceReveal(room);
    guard += 1;
  }
  assert.ok(guard < 200, 'reveal did not finish');
  assert.equal(room.phase, 'LOBBY');
}

test('a full round runs from lobby through reveal and back to lobby', () => {
  const manager = setup();
  const { ids, room } = makeGroup(manager);
  pickPrompts(manager, room, ids);
  finishGameplay(manager, room, ids);
  assert.equal(room.reveal.order.length, 4);
  const firstItem = manager.projectState(room, ids[0]).reveal.item;
  assert.equal(firstItem.type, 'intro');
  assert.equal(firstItem.authorId, room.reveal.order[0]);
  assert.equal(firstItem.authorName, room.players.get(firstItem.authorId).username);
  finishReveal(manager, room);
  assert.equal(room.roundNo, 1);
  assert.equal(room.players.size, 4);
  assert.ok([...room.players.values()].every((player) => !player.absent));
  assert.equal(manager.startRound(ids[0]).ok, true);
  assert.equal(room.phase, 'PROMPT_SELECTION');
});

test('a full round works with an odd number of players', () => {
  const manager = setup();
  const { ids, room } = makeGroup(manager, 3);
  pickPrompts(manager, room, ids);
  finishGameplay(manager, room, ids);
  const finalSteps = room.round.chains.map((chain) => chain.steps.at(-1));
  assert.ok(finalSteps.every((step) => step.kind === 'guess'));
  finishReveal(manager, room);
  assert.equal(room.phase, 'LOBBY');
});

test('a disconnected player is skipped and the round still completes', async () => {
  const manager = setup();
  const { ids, room } = makeGroup(manager);
  pickPrompts(manager, room, ids);

  const skipped = ids[1];
  manager.handleSocketDisconnect(`socket-${skipped}`);
  await wait(35);

  assert.equal(room.players.get(skipped).absent, true);
  assert.equal(room.phase, 'PLAYING');
  finishGameplay(manager, room, ids);
  const blanks = room.round.chains.flatMap((chain) => chain.steps).filter((step) => step.status === 'blank');
  assert.ok(blanks.length > 0);
  finishReveal(manager, room);
  assert.equal(room.phase, 'LOBBY');
});

test('the host is promoted after a disconnect timeout', async () => {
  const manager = setup();
  const { ids, room } = makeGroup(manager);
  pickPrompts(manager, room, ids);
  const hostIndex = room.round.passOrder.indexOf(ids[0]);
  const expected = room.round.passOrder[(hostIndex + 1) % room.round.passOrder.length];
  manager.handleSocketDisconnect(`socket-${ids[0]}`);
  await wait(35);
  assert.equal(room.hostId, expected);
  assert.equal(room.players.get(ids[0]).absent, true);
});

test('prompt state exposes which players are ready', () => {
  const manager = setup();
  const { ids, room } = makeGroup(manager);
  assert.equal(manager.startRound(ids[0]).ok, true);
  assert.deepEqual(manager.projectState(room, ids[0]).prompt.readyPlayerIds, []);

  const offer = manager.projectState(room, ids[0]).prompt.offers[0];
  assert.equal(manager.submitPrompt(ids[0], { text: offer, custom: false }).ok, true);

  const state = manager.projectState(room, ids[1]);
  assert.equal(state.prompt.readyCount, 1);
  assert.deepEqual(state.prompt.readyPlayerIds, [ids[0]]);
});

test('joining during a round is rejected', () => {
  const manager = setup();
  const { code, ids, room } = makeGroup(manager);
  pickPrompts(manager, room, ids);
  const result = manager.joinRoom(code, 'Late player');
  assert.equal(result.ok, false);
  assert.match(result.error, /already in progress/i);
});

test('a single player cannot start a round', () => {
  const manager = setup();
  const host = manager.createRoom('Solo');
  manager.attachSocket(host.playerId, `socket-${host.playerId}`);
  const result = manager.startRound(host.playerId);
  assert.equal(result.ok, false);
  assert.match(result.error, /two connected players/i);
});

test('rejoining rebinds a fresh socket to the same player', async () => {
  const manager = setup();
  const { code, ids, room } = makeGroup(manager);
  const playerId = ids[2];
  const token = room.players.get(playerId).token;
  manager.handleSocketDisconnect(`socket-${playerId}`);
  const rejoined = manager.rejoinRoom(code, token);
  assert.equal(rejoined.ok, true);
  assert.equal(rejoined.playerId, playerId);
  assert.equal(manager.attachSocket(playerId, 'fresh-socket').ok, true);
  await wait(35);
  assert.equal(room.players.get(playerId).absent, false);
});
