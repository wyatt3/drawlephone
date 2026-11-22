<script setup>
import { computed } from 'vue';
import { useSession } from '../stores/session.js';
import DrawingCanvas from '../components/DrawingCanvas.vue';

const { state, actions } = useSession();
const reveal = computed(() => state.room.reveal ?? null);
const item = computed(() => reveal.value?.item ?? null);
const authorLabel = computed(() => {
  if (item.value?.type === 'draw') return 'Drawing by';
  if (item.value?.type === 'guess') return 'Guess by';
  if (item.value?.type === 'prompt') return 'Prompt by';
  return '';
});
</script>

<template>
  <section class="panel">
    <h2>Reveal</h2>
    <p class="muted">
      {{ reveal.ownerName }}'s chain - step {{ reveal.index }} of {{ reveal.total }}
    </p>

    <div v-if="item?.type === 'intro'" class="text-card">
      {{ item.authorName }}'s word was...
    </div>

    <template v-else>
      <p class="muted" style="margin: 0">{{ authorLabel }} {{ item?.authorName }}</p>
      <div v-if="item?.type === 'draw'" class="drawing-display">
        <DrawingCanvas :key="`reveal-${reveal.ownerId}-${reveal.index}`" :strokes="item.content" readonly />
      </div>
      <div v-else class="text-card">{{ item?.content }}</div>
    </template>

    <div v-if="reveal.canControl" class="row" style="margin-top: 1rem">
      <button :class="{ primary: reveal.mode === 'manual' }" @click="actions.setRevealMode('manual')">
        Manual
      </button>
      <button :class="{ primary: reveal.mode === 'auto' }" @click="actions.setRevealMode('auto')">
        Auto
      </button>
      <button v-if="reveal.mode === 'manual'" class="primary" @click="actions.advanceReveal()">
        Next
      </button>
    </div>
    <p v-else class="muted" style="margin-top: 1rem">
      {{ reveal.mode === 'auto' ? 'Auto-playing.' : `Waiting for ${reveal.ownerName} to advance.` }}
    </p>
  </section>
</template>
