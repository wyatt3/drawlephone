<script setup>
import { computed } from 'vue';
import { useSession } from '../stores/session.js';

const { state, actions } = useSession();
const connectedCount = computed(
  () => state.room?.players.filter((player) => player.connected && !player.absent).length ?? 0,
);
const canStart = computed(() => state.room?.you?.isHost && connectedCount.value >= 2);
const roundFinished = computed(() => (state.room?.roundNo ?? 0) > 0);
</script>

<template>
  <section class="panel">
    <h2>{{ roundFinished ? 'Round complete' : 'Lobby' }}</h2>
    <p>
      Share code <strong>{{ state.room.code }}</strong> with your players.
    </p>
    <p class="muted">
      {{ connectedCount }} connected player(s). New players can join between rounds.
    </p>

    <ul class="player-list">
      <li v-for="player in state.room.players" :key="player.id">
        <span>
          {{ player.username }}
          <span v-if="player.isHost" class="tag tag-primary">Host</span>
        </span>
        <span class="muted">
          {{ player.absent ? 'Out this round' : player.connected ? 'Connected' : 'Disconnected' }}
        </span>
      </li>
    </ul>
  </section>

  <section v-if="state.room.you?.isHost" class="panel">
    <div class="stack">
      <button class="primary full-width" :disabled="!canStart" @click="actions.startRound()">
        {{ roundFinished ? 'Start next round' : 'Start round' }}
      </button>
      <p v-if="!canStart" class="muted">At least two connected players are required.</p>
    </div>
  </section>
  <section v-else class="panel">
    <p class="muted">Waiting for the host to start the round.</p>
  </section>
</template>
