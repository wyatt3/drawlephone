import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import { config } from './config.js';
import { loadPromptData } from './prompts.js';
import { RoomManager } from './rooms.js';

loadPromptData(config.dataDir);

const app = express();
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

const server = http.createServer(app);
const io = new Server(server, { path: '/ws' });

const emitter = {
  toRoom(room, event, payload) {
    for (const player of room.players.values()) {
      if (!player.socketId) continue;
      const value = typeof payload === 'function' ? payload(player.id) : payload;
      io.to(player.socketId).emit(event, value);
    }
  },
};

const manager = new RoomManager(config, emitter);

function run(ack, action) {
  let result;
  try {
    result = action();
  } catch (error) {
    console.error('Socket handler failed:', error);
    result = { ok: false, error: 'Something went wrong.' };
  }
  if (typeof ack === 'function') ack(result);
}

function requirePlayer(socketState, ack, action) {
  run(ack, () => {
    if (!socketState.playerId) return { ok: false, error: 'Join a room first.' };
    return action(socketState.playerId);
  });
}

io.on('connection', (socket) => {
  const socketState = { playerId: null };

  socket.on('room:create', (payload, ack) =>
    run(ack, () => {
      const result = manager.createRoom(payload?.username);
      if (!result.ok) return result;
      socketState.playerId = result.playerId;
      manager.attachSocket(result.playerId, socket.id);
      return result;
    }),
  );

  socket.on('room:join', (payload, ack) =>
    run(ack, () => {
      const result = manager.joinRoom(payload?.code, payload?.username);
      if (!result.ok) return result;
      socketState.playerId = result.playerId;
      manager.attachSocket(result.playerId, socket.id);
      return result;
    }),
  );

  socket.on('room:rejoin', (payload, ack) =>
    run(ack, () => {
      const result = manager.rejoinRoom(payload?.code, payload?.token);
      if (!result.ok) return result;
      socketState.playerId = result.playerId;
      manager.attachSocket(result.playerId, socket.id);
      return result;
    }),
  );

  socket.on('room:leave', (payload, ack) => {
    requirePlayer(socketState, ack, (playerId) => manager.leave(playerId));
    socketState.playerId = null;
  });

  socket.on('room:start', (payload, ack) =>
    requirePlayer(socketState, ack, (playerId) => manager.startRound(playerId)),
  );

  socket.on('prompt:reshuffle', (payload, ack) =>
    requirePlayer(socketState, ack, (playerId) => manager.reshuffle(playerId)),
  );

  socket.on('prompt:submit', (payload, ack) =>
    requirePlayer(socketState, ack, (playerId) => manager.submitPrompt(playerId, payload)),
  );

  socket.on('game:submit', (payload, ack) =>
    requirePlayer(socketState, ack, (playerId) =>
      manager.submitStep(playerId, payload?.stepId, payload?.output),
    ),
  );

  socket.on('reveal:setMode', (payload, ack) =>
    requirePlayer(socketState, ack, (playerId) => manager.setRevealMode(playerId, payload?.mode)),
  );

  socket.on('reveal:advance', (payload, ack) =>
    requirePlayer(socketState, ack, (playerId) => manager.advanceRevealByPlayer(playerId)),
  );

  socket.on('disconnect', () => {
    manager.handleSocketDisconnect(socket.id);
  });
});

server.listen(config.port, () => {
  console.log(`Drawlephone backend listening on port ${config.port}`);
});
