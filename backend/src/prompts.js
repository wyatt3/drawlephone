import fs from 'node:fs';
import path from 'node:path';

let bank = [];
let profanityPatterns = [];

export function loadPromptData(dataDir) {
  bank = JSON.parse(fs.readFileSync(path.join(dataDir, 'prompts.json'), 'utf8'));
  profanityPatterns = JSON.parse(fs.readFileSync(path.join(dataDir, 'profanity.json'), 'utf8'))
    .map((word) => new RegExp(`(^|[^a-z])${String(word).toLowerCase()}[a-z]*([^a-z]|$)`));
}

export function normalizePrompt(text) {
  return String(text).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function samplePrompts(excluded = new Set(), count = 5, rng = Math.random) {
  const used = excluded instanceof Set ? excluded : new Set(excluded);
  const pool = bank.filter((prompt) => !used.has(normalizePrompt(prompt)));
  const available = [...pool];
  const picked = [];
  while (picked.length < count && available.length > 0) {
    const index = Math.floor(rng() * available.length);
    picked.push(available.splice(index, 1)[0]);
  }
  return picked;
}

export function randomPrompt(excluded = new Set(), rng = Math.random) {
  return samplePrompts(excluded, 1, rng)[0] ?? null;
}

export function validatePromptInput(input, offers = [], excluded = new Set()) {
  if (!input || typeof input.text !== 'string' || input.text.trim().length === 0) {
    return { ok: false, error: 'Enter a prompt.' };
  }
  const value = input.text.trim().replace(/\s+/g, ' ');
  if (value.length > 120) {
    return { ok: false, error: 'Prompts must be 120 characters or fewer.' };
  }
  const normalized = normalizePrompt(value);
  if (excluded.has(normalized)) {
    return { ok: false, error: 'That prompt was already chosen this round.' };
  }
  if (input.custom === true) {
    const lower = value.toLowerCase();
    if (profanityPatterns.some((pattern) => pattern.test(lower))) {
      return { ok: false, error: 'Please choose a different prompt.' };
    }
  } else if (!offers.includes(value)) {
    return { ok: false, error: 'Choose one of the offered prompts.' };
  }
  return { ok: true, value, normalized };
}
