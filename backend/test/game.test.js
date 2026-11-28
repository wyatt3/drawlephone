import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepKind,
  effectiveStepKind,
  createRound,
  beginRound,
  submitStep,
  skipPlayerSteps,
  activeStep,
} from '../src/game.js';

const rng = () => 0.42;
const players = ['a', 'b', 'c', 'd'];
const promptsById = { a: 'prompt a', b: 'prompt b', c: 'prompt c', d: 'prompt d' };
const strokes = [{ size: 4, points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }] }];

test('step kinds guarantee a final guess for even and odd player counts', () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => stepKind(4, i)), ['draw', 'guess', 'draw', 'guess']);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => stepKind(5, i)), ['prompt', 'draw', 'guess', 'draw', 'guess']);
});

test('createRound builds one chain per player in pass order', () => {
  const round = createRound(players, rng);
  assert.equal(round.chains.length, 4);
  assert.equal(round.passOrder.length, 4);
  for (const chain of round.chains) {
    assert.equal(chain.steps.length, 4);
    const offset = round.passOrder.indexOf(chain.ownerId);
    chain.steps.forEach((step, index) => {
      assert.equal(step.ownerId, round.passOrder[(offset + index) % 4]);
    });
  }
});

test('beginRound enqueues the first step for an even group', () => {
  const round = createRound(players, rng);
  beginRound(round, promptsById, () => false);
  for (const player of players) {
    assert.equal(round.queues[player].length, 1);
    assert.equal(activeStep(round, player).step.input, promptsById[player]);
    assert.equal(activeStep(round, player).step.kind, 'draw');
  }
});

test('beginRound forwards the chosen prompt for an odd group', () => {
  const group = ['a', 'b', 'c'];
  const round = createRound(group, rng);
  beginRound(round, promptsById, () => false);
  for (const player of group) {
    assert.equal(round.queues[player].length, 1);
    const step = activeStep(round, player).step;
    assert.equal(step.kind, 'draw');
    assert.notEqual(step.input, promptsById[player]);
  }
  const promptSteps = round.chains.flatMap((chain) => chain.steps).filter((step) => step.kind === 'prompt');
  assert.equal(promptSteps.length, 3);
  assert.ok(promptSteps.every((step) => step.status === 'complete'));
});

test('submissions are FIFO and advance the chain', () => {
  const round = createRound(players, rng);
  beginRound(round, promptsById, () => false);
  const first = activeStep(round, 'a').step;
  const second = { ...first, id: 'fake' };
  assert.equal(submitStep(round, 'a', second.id, strokes, () => false).ok, false);
  assert.equal(submitStep(round, 'a', first.id, 'not strokes', () => false).ok, false);
  const result = submitStep(round, 'a', first.id, strokes, () => false);
  assert.equal(result.ok, true);
  assert.equal(first.status, 'complete');
  const next = round.chains.find((chain) => chain.ownerId === first.chainOwnerId).steps[1];
  assert.deepEqual(next.input, strokes);
  assert.ok(round.queues[next.ownerId].includes(next.id));
});

test('skipping a disconnected player blanks their step and forwards the input', () => {
  const round = createRound(players, rng);
  beginRound(round, promptsById, () => false);
  const skipped = activeStep(round, 'a').step;
  const chain = round.chains.find((candidate) => candidate.ownerId === skipped.chainOwnerId);
  const next = chain.steps[1];
  const nextOwner = next.ownerId;
  skipPlayerSteps(round, 'a', (id) => id === 'a');

  assert.equal(skipped.status, 'blank');
  assert.equal(round.queues.a.length, 0);
  assert.ok(round.queues[nextOwner].includes(next.id));
  assert.equal(next.input, promptsById.a);
});

test('consecutive skips cascade without stalling the chain', () => {
  const round = createRound(players, rng);
  beginRound(round, promptsById, () => false);
  const chain = round.chains[0];
  const absent = new Set([chain.steps[0].ownerId, chain.steps[1].ownerId]);
  skipPlayerSteps(round, [...absent][0], (id) => absent.has(id));
  skipPlayerSteps(round, [...absent][1], (id) => absent.has(id));
  assert.equal(chain.steps[0].status, 'blank');
  assert.equal(chain.steps[1].status, 'blank');
  assert.equal(chain.steps[2].status, 'pending');
  assert.ok(round.queues[chain.steps[2].ownerId].includes(chain.steps[2].id));
});

test('skipping a guess step keeps drawing input aligned to a guess action', () => {
  const round = createRound(players, rng);
  beginRound(round, promptsById, () => false);

  const first = activeStep(round, 'a').step;
  const chain = round.chains.find((candidate) => candidate.ownerId === first.chainOwnerId);
  const guessStep = chain.steps[1];
  const nextStep = chain.steps[2];

  assert.equal(submitStep(round, first.ownerId, first.id, strokes, () => false).ok, true);
  assert.equal(guessStep.kind, 'guess');
  assert.deepEqual(guessStep.input, strokes);

  skipPlayerSteps(round, guessStep.ownerId, (id) => id === guessStep.ownerId);

  assert.equal(guessStep.status, 'blank');
  assert.deepEqual(nextStep.input, strokes);
  assert.equal(effectiveStepKind(nextStep), 'guess');
  assert.equal(
    submitStep(round, nextStep.ownerId, nextStep.id, 'a guess', () => false).ok,
    true,
  );
  assert.equal(nextStep.output, 'a guess');
});

test('effective step kind follows input when skips disrupt preassigned kinds', () => {
  assert.equal(
    effectiveStepKind({ kind: 'draw', input: [{ size: 1, points: [{ x: 0, y: 0 }] }] }),
    'guess',
  );
  assert.equal(effectiveStepKind({ kind: 'guess', input: 'prompt text' }), 'draw');
  assert.equal(effectiveStepKind({ kind: 'prompt', input: null }), 'prompt');
});
