import { reactive } from 'vue';
import { io } from 'socket.io-client';

const STORAGE_KEY = 'drawlephone.session';
const NAME_KEY = 'drawlephone.name';
const USERNAME_LIMIT = 24;

function readStoredSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeStoredSession(value) {
  if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  else localStorage.removeItem(STORAGE_KEY);
}

function readSavedName() {
  try {
    const value = localStorage.getItem(NAME_KEY);
    return typeof value === 'string' ? value.trim().slice(0, USERNAME_LIMIT) : '';
  } catch {
    return '';
  }
}

function writeSavedName(value) {
  const name = String(value ?? '').trim().slice(0, USERNAME_LIMIT);
  try {
    if (name) localStorage.setItem(NAME_KEY, name);
    else localStorage.removeItem(NAME_KEY);
  } catch {
    // Ignore storage failures and keep the in-memory value.
  }
  return name;
}

const state = reactive({
  connected: false,
  room: null,
  session: readStoredSession(),
  savedName: readSavedName(),
  error: '',
});

let socket = null;

function request(event, payload) {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'Not connected to the server.' });
      return;
    }
    socket.emit(event, payload, (result) => {
      resolve(result && typeof result === 'object' ? result : { ok: true });
    });
  });
}

function setError(result) {
  return Promise.resolve(result).then((value) => {
    state.error = value && !value.ok ? value.error || 'Something went wrong.' : '';
    return value;
  });
}

function connect() {
  if (socket) return;
  socket = io({ path: '/ws' });

  socket.on('connect', async () => {
    state.connected = true;
    if (!state.session) return;
    const result = await request('room:rejoin', state.session);
    if (!result.ok) {
      state.session = null;
      state.room = null;
      writeStoredSession(null);
    }
  });

  socket.on('disconnect', () => {
    state.connected = false;
  });

  socket.on('state', (room) => {
    state.room = room;
  });
}

function remember(result, username) {
  if (!result.ok) return result;
  state.savedName = writeSavedName(username);
  state.session = { code: result.code, token: result.token };
  writeStoredSession(state.session);
  return result;
}

const actions = {
  createRoom: (username) => setError(request('room:create', { username }).then((result) => remember(result, username))),
  joinRoom: (code, username) => setError(request('room:join', { code, username }).then((result) => remember(result, username))),
  startRound: () => setError(request('room:start')),
  reshuffle: () => setError(request('prompt:reshuffle')),
  submitPrompt: (prompt) => setError(request('prompt:submit', prompt)),
  submitStep: (stepId, output) => setError(request('game:submit', { stepId, output })),
  setRevealMode: (mode) => setError(request('reveal:setMode', { mode })),
  advanceReveal: () => setError(request('reveal:advance')),
  async leaveRoom() {
    if (state.session) {
      await request('room:leave');
    }
    state.room = null;
    state.session = null;
    state.error = '';
    writeStoredSession(null);
  },
  reconnect: connect,
  clearError: () => {
    state.error = '';
  },
};

export function useSession() {
  return { state, actions };
}
