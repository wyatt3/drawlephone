import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRevealItems, itemDurationMs } from '../src/reveal.js';

const config = { revealPromptMs: 5000, revealDrawingMs: 10000 };

function step(index, ownerId, kind, status, output, input = null) {
  return { index, ownerId, kind, status, output, input };
}

test('even chains open with an intro and skip blank steps', () => {
  const chain = {
    ownerId: 'owner',
    steps: [
      step(0, 'owner', 'draw', 'blank', null, 'start prompt'),
      step(1, 'guesser', 'guess', 'complete', 'a guess'),
      step(2, 'drawer', 'draw', 'complete', ['stroke']),
      step(3, 'owner', 'guess', 'complete', 'final guess'),
    ],
  };
  assert.deepEqual(buildRevealItems(chain, 4), [
    { type: 'intro', authorId: 'owner' },
    { type: 'prompt', content: 'start prompt', authorId: 'owner' },
    { type: 'guess', content: 'a guess', authorId: 'guesser' },
    { type: 'draw', content: ['stroke'], authorId: 'drawer' },
    { type: 'guess', content: 'final guess', authorId: 'owner' },
  ]);
});

test('odd chains open with an intro and show the prompt step once', () => {
  const chain = {
    ownerId: 'owner',
    steps: [
      step(0, 'owner', 'prompt', 'complete', 'start prompt'),
      step(1, 'drawer', 'draw', 'complete', ['stroke']),
      step(2, 'guesser', 'guess', 'complete', 'final guess'),
    ],
  };
  assert.deepEqual(buildRevealItems(chain, 3), [
    { type: 'intro', authorId: 'owner' },
    { type: 'prompt', content: 'start prompt', authorId: 'owner' },
    { type: 'draw', content: ['stroke'], authorId: 'drawer' },
    { type: 'guess', content: 'final guess', authorId: 'guesser' },
  ]);
});

test('auto-play timing uses the configured durations', () => {
  assert.equal(itemDurationMs({ type: 'draw' }, config), 10000);
  assert.equal(itemDurationMs({ type: 'prompt' }, config), 5000);
  assert.equal(itemDurationMs({ type: 'guess' }, config), 5000);
  assert.equal(itemDurationMs({ type: 'intro' }, config), 5000);
});
