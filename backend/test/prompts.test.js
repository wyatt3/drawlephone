import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import {
  loadPromptData,
  samplePrompts,
  randomPrompt,
  normalizePrompt,
  validatePromptInput,
} from '../src/prompts.js';

loadPromptData(config.dataDir);

test('samplePrompts avoids prompts already chosen this round', () => {
  const excluded = new Set(['a cat riding a skateboard']);
  const offers = samplePrompts(excluded, 5, () => 0.3);
  assert.equal(offers.length, 5);
  assert.equal(new Set(offers).size, 5);
  assert.ok(!offers.some((prompt) => excluded.has(normalizePrompt(prompt))));
});

test('samplePrompts returns only remaining prompts when the bank is small', () => {
  const excluded = new Set();
  const first = samplePrompts(excluded, 1000, () => 0.5);
  assert.ok(first.length > 5);
  const remaining = samplePrompts(new Set(first.map(normalizePrompt)), 5, () => 0.5);
  assert.equal(remaining.length, 0);
  assert.equal(randomPrompt(new Set(first.map(normalizePrompt)), () => 0.5), null);
});

test('custom prompts with profanity are rejected', () => {
  const result = validatePromptInput({ text: 'this is fucked up', custom: true }, [], new Set());
  assert.equal(result.ok, false);
  assert.match(result.error, /different prompt/i);
});

test('custom prompts already used this round are rejected', () => {
  const excluded = new Set(['a robot making a sandwich']);
  const result = validatePromptInput(
    { text: 'A ROBOT MAKING A SANDWICH', custom: true },
    [],
    excluded,
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /already chosen/i);
});

test('bank prompts must come from the current offers', () => {
  const offers = ['a dog wearing sunglasses'];
  assert.equal(validatePromptInput({ text: 'a pirate at a grocery store' }, offers, new Set()).ok, false);
  const result = validatePromptInput({ text: offers[0] }, offers, new Set());
  assert.equal(result.ok, true);
  assert.equal(result.value, offers[0]);
});

test('custom prompts are accepted when clean', () => {
  const result = validatePromptInput({ text: '  a very odd sandwich  ', custom: true }, [], new Set());
  assert.equal(result.ok, true);
  assert.equal(result.value, 'a very odd sandwich');
});

test('the profanity filter does not reject harmless words that contain a bad word', () => {
  const result = validatePromptInput({ text: 'a class full of students', custom: true }, [], new Set());
  assert.equal(result.ok, true);
});
