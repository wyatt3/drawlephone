<script setup>
import { computed, onMounted } from 'vue';
import { useSession } from './stores/session.js';
import HomeView from './views/HomeView.vue';
import LobbyView from './views/LobbyView.vue';
import PromptView from './views/PromptView.vue';
import PromptWaitingView from './views/PromptWaitingView.vue';
import GameView from './views/GameView.vue';
import RevealView from './views/RevealView.vue';

const { state, actions } = useSession();

onMounted(actions.reconnect);

const phase = computed(() => state.room?.phase ?? null);
const you = computed(() => state.room?.you ?? null);
</script>

<template>
  <div class="app">
    <header class="app-header">
      <span class="app-title">Drawlephone</span>
      <div class="header-meta">
        <span v-if="state.room" class="code-badge">Room {{ state.room.code }}</span>
        <span v-if="you" class="meta">{{ you.username }}</span>
        <span v-if="!state.connected" class="meta status-offline">Disconnected - reconnecting</span>
        <button v-if="state.room" class="small" @click="actions.leaveRoom()">Leave room</button>
      </div>
    </header>

    <main>
      <div v-if="state.error" class="error-banner">
        <span>{{ state.error }}</span>
        <button @click="actions.clearError()">Dismiss</button>
      </div>

      <div v-if="state.session && !state.room" class="panel">
        <h2>Reconnecting to your room</h2>
        <p class="muted">Waiting for the server to restore your session.</p>
        <button @click="actions.leaveRoom()">Start over</button>
      </div>
      <HomeView v-else-if="!state.room" />
      <LobbyView v-else-if="phase === 'LOBBY'" />
      <PromptWaitingView
        v-else-if="phase === 'PROMPT_SELECTION' && state.room.prompt?.selected"
      />
      <PromptView v-else-if="phase === 'PROMPT_SELECTION'" />
      <GameView v-else-if="phase === 'PLAYING'" />
      <RevealView v-else-if="phase === 'REVEAL'" />
    </main>
  </div>
</template>
