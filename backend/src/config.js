import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export const config = {
  port: positiveInt(process.env.PORT, 3000),
  disconnectTimeoutMs: positiveInt(process.env.DISCONNECT_TIMEOUT_MS, 30000),
  revealPromptMs: positiveInt(process.env.REVEAL_PROMPT_MS, 5000),
  revealDrawingMs: positiveInt(process.env.REVEAL_DRAWING_MS, 10000),
  dataDir: process.env.DATA_DIR ?? path.join(here, '..', 'data'),
};
