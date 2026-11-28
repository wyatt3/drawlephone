<script setup>
import { computed, ref } from 'vue';
import { useSession } from '../stores/session.js';

const { state, actions } = useSession();
const customText = ref('');
const submitting = ref(false);
const offers = computed(() => state.room?.prompt?.offers ?? []);

async function pick(text) {
  if (submitting.value) return;
  submitting.value = true;
  await actions.submitPrompt({ text, custom: false });
  submitting.value = false;
}

async function submitCustom() {
  if (submitting.value || !customText.value.trim()) return;
  submitting.value = true;
  await actions.submitPrompt({ text: customText.value, custom: true });
  submitting.value = false;
}
</script>

<template>
  <section class="panel">
    <h2>Pick a prompt</h2>
    <p class="muted">
      {{ state.room.prompt.readyCount }} of {{ state.room.players.length }} players ready.
      Choose one below or write your own.
    </p>

    <div class="prompt-grid">
      <button
        v-for="offer in offers"
        :key="offer"
        class="prompt-option"
        :disabled="submitting"
        @click="pick(offer)"
      >
        {{ offer }}
      </button>
    </div>

    <div class="row mt-md">
      <button :disabled="submitting" @click="actions.reshuffle()">Shuffle prompts</button>
    </div>
  </section>

  <section class="panel">
    <h2>Custom prompt</h2>
    <form class="stack" @submit.prevent="submitCustom">
      <input
        :value="customText"
        type="text"
        maxlength="120"
        placeholder="Write your own prompt"
        @input="customText = $event.target.value"
      />
      <button
        class="primary full-width"
        type="submit"
        :disabled="submitting || !customText.trim()"
      >
        Use custom prompt
      </button>
    </form>
  </section>
</template>
