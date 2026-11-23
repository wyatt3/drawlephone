<script setup>
import { computed, ref, watch } from 'vue';
import { useSession } from '../stores/session.js';
import DrawingCanvas from '../components/DrawingCanvas.vue';

const { state, actions } = useSession();
const game = computed(() => state.room.game ?? null);
const task = computed(() => game.value?.task ?? null);
const strokes = ref([]);
const guess = ref('');
const submitting = ref(false);

const inputIsText = computed(() => typeof task.value?.input === 'string');
const inputIsStrokes = computed(() => Array.isArray(task.value?.input));

watch(
  () => task.value?.stepId,
  () => {
    strokes.value = [];
    guess.value = '';
  },
);

async function sendDrawing() {
  if (!task.value || submitting.value) return;
  submitting.value = true;
  await actions.submitStep(task.value.stepId, strokes.value);
  submitting.value = false;
}

async function sendGuess() {
  if (!task.value || submitting.value || !guess.value.trim()) return;
  submitting.value = true;
  await actions.submitStep(task.value.stepId, guess.value.trim());
  submitting.value = false;
}
</script>

<template>
  <section class="panel">
    <h2>Your turn</h2>
    <p class="muted">
      {{ game.queueLength }} task(s) in your queue.
      {{ game.completedChains }} of {{ game.totalChains }} chains finished.
    </p>

    <div v-if="!task">
      <p>You are caught up. The next task will appear here as soon as it arrives.</p>
    </div>

    <div v-else class="stack">
      <p class="task-label">
        Step {{ task.stepIndex + 1 }} of {{ task.totalSteps }}
        <span v-if="task.kind === 'draw'">- draw what you received</span>
        <span v-else>- guess what the drawing shows</span>
      </p>

      <div v-if="inputIsText" class="text-card">{{ task.input }}</div>
      <div v-else-if="inputIsStrokes" class="drawing-display">
        <DrawingCanvas :key="`input-${task.stepId}`" :strokes="task.input" readonly />
      </div>

      <template v-if="task.kind === 'draw'">
        <DrawingCanvas :key="`edit-${task.stepId}`" v-model:strokes="strokes" />
        <button class="primary full-width" :disabled="submitting" @click="sendDrawing">
          Send drawing
        </button>
      </template>

      <template v-else>
        <input
          v-model="guess"
          type="text"
          maxlength="200"
          placeholder="Your guess"
          @keyup.enter="sendGuess"
        />
        <button
          class="primary full-width"
          :disabled="submitting || !guess.trim()"
          @click="sendGuess"
        >
          Send guess
        </button>
      </template>
    </div>
  </section>
</template>
