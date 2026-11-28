import crypto from 'node:crypto';
import {
  samplePrompts,
  randomPrompt,
  normalizePrompt,
  validatePromptInput,
} from './prompts.js';
import {
  createRound,
  beginRound,
  activeStep,
  effectiveStepKind,
  submitStep as submitRoundStep,
  skipPlayerSteps,
  allChainsComplete,
} from './game.js';
import { buildRevealItems, itemDurationMs } from './reveal.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const USERNAME_LIMIT = 24;

function fail(error) {
  return { ok: false, error };
}

function makePlayer(username) {
  return {
    id: crypto.randomUUID(),
    username: username.trim().slice(0, USERNAME_LIMIT),
    token: crypto.randomUUID(),
    socketId: null,
    absent: false,
    disconnectTimer: null,
  };
}

function makeRoom(code, host) {
  return {
    code,
    phase: 'LOBBY',
    hostId: host.id,
    players: new Map([[host.id, host]]),
    roundNo: 0,
    selectedPrompts: new Map(),
    offers: {},
    round: null,
    reveal: null,
  };
}

export class RoomManager {
  constructor(config, emitter) {
    this.config = config;
    this.emitter = emitter;
    this.rooms = new Map();
  }

  generateCode() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }

  findRoom(code) {
    return this.rooms.get(String(code ?? '').trim().toUpperCase());
  }

  playerContext(playerId) {
    for (const room of this.rooms.values()) {
      const player = room.players.get(playerId);
      if (player) return { room, player };
    }
    return null;
  }

  broadcast(room) {
    this.emitter.toRoom(room, 'state', (playerId) => this.projectState(room, playerId));
  }

  isAbsent(room, playerId) {
    const player = room.players.get(playerId);
    return !player || player.absent;
  }

  usedNorms(room, exceptPlayerId = null) {
    return new Set(
      [...room.selectedPrompts.entries()]
        .filter(([id]) => id !== exceptPlayerId)
        .map(([, selected]) => selected.normalized),
    );
  }

  refreshOffers(room, changedPlayerId) {
    const used = this.usedNorms(room);
    for (const [id, offers] of Object.entries(room.offers)) {
      if (id === changedPlayerId || room.selectedPrompts.has(id)) continue;
      if (offers.some((prompt) => used.has(normalizePrompt(prompt)))) {
        room.offers[id] = samplePrompts(used);
      }
    }
  }

  createRoom(username) {
    if (typeof username !== 'string' || username.trim().length === 0) {
      return fail('Enter a username.');
    }
    const code = this.generateCode();
    const host = makePlayer(username);
    const room = makeRoom(code, host);
    this.rooms.set(code, room);
    return { ok: true, code, token: host.token, playerId: host.id };
  }

  joinRoom(code, username) {
    const room = this.findRoom(code);
    if (!room) return fail('Room not found.');
    if (room.phase !== 'LOBBY') return fail('A round is already in progress.');
    if (typeof username !== 'string' || username.trim().length === 0) {
      return fail('Enter a username.');
    }
    const player = makePlayer(username);
    room.players.set(player.id, player);
    this.broadcast(room);
    return { ok: true, code: room.code, token: player.token, playerId: player.id };
  }

  rejoinRoom(code, token) {
    const room = this.findRoom(code);
    if (!room) return fail('Room not found.');
    for (const player of room.players.values()) {
      if (player.token === token) return { ok: true, playerId: player.id };
    }
    return fail('Session not found.');
  }

  attachSocket(playerId, socketId) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    player.socketId = socketId;
    this.broadcast(room);
    return { ok: true };
  }

  handleSocketDisconnect(socketId) {
    for (const room of this.rooms.values()) {
      for (const player of room.players.values()) {
        if (player.socketId !== socketId) continue;
        player.socketId = null;
        if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
        player.disconnectTimer = setTimeout(
          () => this.onDisconnectTimeout(room.code, player.id),
          this.config.disconnectTimeoutMs,
        );
        this.broadcast(room);
        return;
      }
    }
  }

  onDisconnectTimeout(code, playerId) {
    const room = this.rooms.get(code);
    const player = room?.players.get(playerId);
    if (!room || !player || player.socketId) return;

    player.disconnectTimer = null;
    player.absent = true;

    if (room.phase === 'PLAYING' && room.round) {
      const complete = skipPlayerSteps(room.round, playerId, (id) => this.isAbsent(room, id));
      if (complete) this.startReveal(room);
    }
    if (room.phase === 'REVEAL' && room.reveal) {
      if (this.currentRevealOwner(room) === playerId && room.reveal.mode === 'manual') {
        this.setRevealModeInternal(room, 'auto');
      }
    }

    this.promoteHost(room);

    const anyoneConnected = [...room.players.values()].some((candidate) => candidate.socketId);
    if (!anyoneConnected) {
      this.clearRoom(room);
      return;
    }

    if (room.phase === 'PROMPT_SELECTION') this.maybeBeginRound(room);
    this.broadcast(room);
  }

  promoteHost(room) {
    const host = room.players.get(room.hostId);
    if (!host || !host.absent) return;
    const order = room.round?.passOrder ?? [...room.players.keys()];
    const start = Math.max(0, order.indexOf(host.id));
    for (let offset = 1; offset <= order.length; offset += 1) {
      const candidate = order[(start + offset) % order.length];
      if (candidate && candidate !== host.id && room.players.has(candidate)) {
        room.hostId = candidate;
        return;
      }
    }
  }

  startRound(playerId) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (player.id !== room.hostId) return fail('Only the host can start a round.');
    if (room.phase !== 'LOBBY') return fail('The round has already started.');
    const connected = [...room.players.values()].filter(
      (candidate) => candidate.socketId && !candidate.absent,
    );
    if (connected.length < 2) return fail('At least two connected players are needed.');

    room.phase = 'PROMPT_SELECTION';
    room.roundNo += 1;
    room.selectedPrompts.clear();
    room.offers = {};
    for (const candidate of connected) {
      room.offers[candidate.id] = samplePrompts(this.usedNorms(room));
    }
    this.broadcast(room);
    return { ok: true };
  }

  reshuffle(playerId) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (room.phase !== 'PROMPT_SELECTION') return fail('Prompts are not being selected.');
    if (player.absent) return fail('You are not participating in this round.');
    room.offers[playerId] = samplePrompts(this.usedNorms(room, playerId));
    this.broadcast(room);
    return { ok: true };
  }

  submitPrompt(playerId, input) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (room.phase !== 'PROMPT_SELECTION') return fail('Prompts are not being selected.');
    if (player.absent) return fail('You are not participating in this round.');

    const offers = room.offers[playerId] ?? [];
    const excluded = this.usedNorms(room, playerId);
    const result = validatePromptInput(input, offers, excluded);
    if (!result.ok) return result;

    room.selectedPrompts.set(playerId, {
      text: result.value,
      normalized: result.normalized,
      custom: input.custom === true,
    });
    this.refreshOffers(room, playerId);
    this.maybeBeginRound(room);
    if (room.phase === 'PROMPT_SELECTION') this.broadcast(room);
    return { ok: true };
  }

  maybeBeginRound(room) {
    if (room.phase !== 'PROMPT_SELECTION') return;
    const participants = [...room.players.values()].filter((player) => !player.absent);
    if (participants.length < 2) return;
    if (!participants.every((player) => room.selectedPrompts.has(player.id))) return;

    const promptsById = {};
    const excluded = new Set();
    for (const player of participants) {
      const selected = room.selectedPrompts.get(player.id);
      promptsById[player.id] = selected.text;
      excluded.add(selected.normalized);
    }
    for (const player of room.players.values()) {
      if (!player.absent && promptsById[player.id]) continue;
      const fallback = randomPrompt(excluded);
      promptsById[player.id] = fallback ?? `a mystery for round ${room.roundNo}`;
      excluded.add(normalizePrompt(promptsById[player.id]));
    }

    room.round = createRound([...room.players.keys()]);
    beginRound(room.round, promptsById, (id) => this.isAbsent(room, id));
    room.phase = 'PLAYING';
    this.broadcast(room);
  }

  submitStep(playerId, stepId, output) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room } = context;
    if (room.phase !== 'PLAYING' || !room.round) return fail('No round is in progress.');
    const result = submitRoundStep(room.round, playerId, stepId, output, (id) =>
      this.isAbsent(room, id),
    );
    if (!result.ok) return result;
    if (result.allComplete) {
      this.startReveal(room);
    } else {
      this.broadcast(room);
    }
    return { ok: true };
  }

  currentRevealOwner(room) {
    return room.reveal?.order[room.reveal.position] ?? null;
  }

  currentRevealItem(room) {
    const owner = this.currentRevealOwner(room);
    if (!owner) return null;
    return room.reveal.itemsByOwner[owner]?.[room.reveal.stepIndex] ?? null;
  }

  startReveal(room) {
    if (!room.round) return;
    const itemsByOwner = {};
    for (const chain of room.round.chains) {
      itemsByOwner[chain.ownerId] = buildRevealItems(chain, room.round.playerCount);
    }
    const order = room.round.passOrder.filter((id) => room.players.has(id));
    room.phase = 'REVEAL';
    room.reveal = {
      order,
      position: 0,
      stepIndex: 0,
      itemsByOwner,
      mode: 'manual',
      timer: null,
    };
    const owner = room.players.get(this.currentRevealOwner(room));
    if (!owner?.socketId || owner.absent) this.setRevealModeInternal(room, 'auto');
    else this.scheduleRevealTimer(room);
    this.broadcast(room);
  }

  clearRevealTimer(room) {
    if (room.reveal?.timer) {
      clearTimeout(room.reveal.timer);
      room.reveal.timer = null;
    }
  }

  scheduleRevealTimer(room) {
    if (!room.reveal || room.reveal.mode !== 'auto') return;
    const item = this.currentRevealItem(room);
    if (!item) return;
    room.reveal.timer = setTimeout(
      () => this.advanceReveal(room),
      itemDurationMs(item, this.config),
    );
  }

  setRevealModeInternal(room, mode) {
    if (!room.reveal) return;
    room.reveal.mode = mode;
    this.clearRevealTimer(room);
    this.scheduleRevealTimer(room);
  }

  setRevealMode(playerId, mode) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (room.phase !== 'REVEAL' || !room.reveal) return fail('No reveal is in progress.');
    if (this.currentRevealOwner(room) !== playerId || !player.socketId) {
      return fail('Only the current owner can change the reveal mode.');
    }
    if (mode !== 'manual' && mode !== 'auto') return fail('Unknown reveal mode.');
    this.setRevealModeInternal(room, mode);
    this.broadcast(room);
    return { ok: true };
  }

  advanceReveal(room) {
    if (!room.reveal) return;
    this.clearRevealTimer(room);
    const owner = this.currentRevealOwner(room);
    const items = room.reveal.itemsByOwner[owner] ?? [];
    room.reveal.stepIndex += 1;
    if (room.reveal.stepIndex >= items.length) {
      room.reveal.stepIndex = 0;
      room.reveal.position += 1;
      if (room.reveal.position >= room.reveal.order.length) {
        this.endReveal(room);
        return;
      }
      const nextOwner = room.players.get(this.currentRevealOwner(room));
      room.reveal.mode = nextOwner?.socketId && !nextOwner.absent ? 'manual' : 'auto';
    }
    this.scheduleRevealTimer(room);
    this.broadcast(room);
  }

  advanceRevealByPlayer(playerId) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (room.phase !== 'REVEAL' || !room.reveal) return fail('No reveal is in progress.');
    if (this.currentRevealOwner(room) !== playerId || !player.socketId) {
      return fail('Only the current owner can advance the reveal.');
    }
    if (room.reveal.mode !== 'manual') return fail('Auto-play is running.');
    this.advanceReveal(room);
    return { ok: true };
  }

  endReveal(room) {
    this.clearRevealTimer(room);
    room.reveal = null;
    room.round = null;
    room.phase = 'LOBBY';
    room.selectedPrompts.clear();
    room.offers = {};
    for (const player of room.players.values()) player.absent = false;
    this.broadcast(room);
  }

  leave(playerId) {
    const context = this.playerContext(playerId);
    if (!context) return fail('Session not found.');
    const { room, player } = context;
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);

    if (room.phase === 'PLAYING' && room.round) {
      skipPlayerSteps(room.round, playerId, (id) => id === playerId || this.isAbsent(room, id));
    }

    room.players.delete(playerId);
    room.selectedPrompts.delete(playerId);
    delete room.offers[playerId];

    if (room.hostId === playerId) {
      const order = room.round?.passOrder ?? [...room.players.keys()];
      room.hostId = order.find((id) => room.players.has(id)) ?? [...room.players.keys()][0] ?? null;
    }

    if (room.players.size === 0) {
      this.clearRoom(room);
      return { ok: true };
    }

    if (room.phase === 'PLAYING' && room.round && allChainsComplete(room.round)) {
      this.startReveal(room);
    } else {
      this.broadcast(room);
    }
    return { ok: true };
  }

  clearRoom(room) {
    this.clearRevealTimer(room);
    for (const player of room.players.values()) {
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    }
    this.rooms.delete(room.code);
  }

  projectState(room, viewerId) {
    const viewer = room.players.get(viewerId);
    const state = {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      roundNo: room.roundNo,
      you: viewer
        ? {
            id: viewer.id,
            username: viewer.username,
            isHost: viewer.id === room.hostId,
            absent: viewer.absent,
          }
        : null,
      players: [...room.players.values()].map((player) => ({
        id: player.id,
        username: player.username,
        connected: Boolean(player.socketId),
        absent: player.absent,
        isHost: player.id === room.hostId,
      })),
    };

    if (room.phase === 'PROMPT_SELECTION') {
      state.prompt = {
        offers: room.offers[viewerId] ?? [],
        selected: room.selectedPrompts.get(viewerId)?.text ?? null,
        readyCount: room.selectedPrompts.size,
        readyPlayerIds: [...room.selectedPrompts.keys()],
      };
    }

    if (room.phase === 'PLAYING' && room.round) {
      const active = activeStep(room.round, viewerId);
      let task = null;
      if (active) {
        let fromId = active.chain.ownerId;
        for (let i = active.step.index - 1; i >= 0; i -= 1) {
          const previous = active.chain.steps[i];
          if (previous.status !== 'blank' && previous.output != null) {
            fromId = previous.ownerId;
            break;
          }
        }

        let toId = active.chain.ownerId;
        for (let i = active.step.index + 1; i < active.chain.steps.length; i += 1) {
          const candidate = active.chain.steps[i];
          if (!this.isAbsent(room, candidate.ownerId)) {
            toId = candidate.ownerId;
            break;
          }
        }

        task = {
          stepId: active.step.id,
          kind: effectiveStepKind(active.step),
          input: active.step.input,
          stepIndex: active.step.index,
          totalSteps: active.chain.steps.length,
          chainOwnerId: active.step.chainOwnerId,
          fromPlayerName:
            fromId === viewerId
              ? null
              : room.players.get(fromId)?.username ?? 'Former player',
          toPlayerName: room.players.get(toId)?.username ?? 'Former player',
        };
      }
      state.game = {
        queueLength: room.round.queues[viewerId]?.length ?? 0,
        task,
        completedChains: room.round.chains.filter((chain) => chain.complete).length,
        totalChains: room.round.chains.length,
        playerQueues: (room.round.passOrder ?? [...room.players.keys()])
          .filter((id) => room.players.has(id))
          .map((id) => {
            const player = room.players.get(id);
            return {
              id,
              username: player?.username ?? 'Former player',
              queueLength: room.round.queues[id]?.length ?? 0,
              connected: Boolean(player?.socketId),
              absent: Boolean(player?.absent),
            };
          }),
      };
    }

    if (room.phase === 'REVEAL' && room.reveal) {
      const ownerId = this.currentRevealOwner(room);
      const currentItem = this.currentRevealItem(room);
      state.reveal = {
        ownerId,
        ownerName: room.players.get(ownerId)?.username ?? 'Former player',
        item: currentItem
          ? {
              ...currentItem,
              authorName:
                room.players.get(currentItem.authorId)?.username ?? 'Former player',
            }
          : null,
        index: room.reveal.stepIndex + 1,
        total: room.reveal.itemsByOwner[ownerId]?.length ?? 0,
        mode: room.reveal.mode,
        canControl: ownerId === viewerId && Boolean(viewer?.socketId),
      };
    }

    return state;
  }
}
