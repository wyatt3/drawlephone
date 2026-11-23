<script setup>
import { computed } from 'vue';
import { useSession } from '../stores/session.js';

const { state } = useSession();
const prompt = computed(() => state.room?.prompt ?? null);

function isReady(playerId) {
  return prompt.value?.readyPlayerIds?.includes(playerId) ?? false;
}
</script>

<template>
  <section class="panel">
    <h2>Prompt locked in</h2>
    <p class="muted">Your prompt is set. You can no longer change it before the round starts.</p>
    <div class="text-card">{{ prompt.selected }}</div>
  </section>

  <section class="panel">
    <h2>Players</h2>
    <p class="muted">{{ prompt.readyCount }} of {{ state.room.players.length }} players ready.</p>
    <ul class="player-list">
      <li v-for="player in state.room.players" :key="player.id">
        <span>{{ player.username }}</span>
        <span :class="isReady(player.id) ? 'tag tag-success' : 'tag'">
          {{ isReady(player.id) ? 'Ready' : 'Picking' }}
        </span>
      </li>
    </ul>
  </section>
</template>
