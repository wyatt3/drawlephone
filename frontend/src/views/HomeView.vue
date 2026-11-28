<script setup>
import { ref } from 'vue';
import { useSession } from '../stores/session.js';

const { state, actions } = useSession();
const mode = ref(null);
const hostName = ref(state.savedName);
const joinName = ref(state.savedName);
const joinCode = ref('');
const submitting = ref(false);

function back() {
  mode.value = null;
  hostName.value = state.savedName;
  joinName.value = state.savedName;
  joinCode.value = '';
}

function onCodeInput(event) {
  joinCode.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

async function start() {
  if (submitting.value || !hostName.value.trim()) return;
  submitting.value = true;
  await actions.createRoom(hostName.value);
  submitting.value = false;
}

async function join() {
  if (submitting.value || !joinName.value.trim() || joinCode.value.length !== 4) return;
  submitting.value = true;
  const result = await actions.joinRoom(joinCode.value, joinName.value);
  submitting.value = false;
  if (result.ok) {
    joinName.value = '';
    joinCode.value = '';
  }
}
</script>

<template>
  <section v-if="!mode" class="panel">
    <h2>Play Drawlephone</h2>
    <p class="muted">Host a new game, or join one with a four-letter code.</p>
    <div class="choice-buttons">
      <button class="primary full-width" @click="mode = 'join'">Join</button>
      <button class="full-width" @click="mode = 'host'">Host</button>
    </div>
  </section>

  <section v-else-if="mode === 'host'" class="panel">
    <h2>Host a game</h2>
    <form class="stack" @submit.prevent="start">
      <input
        :value="hostName"
        type="text"
        placeholder="Your name"
        maxlength="24"
        @input="hostName = $event.target.value"
      />
      <div class="stack">
        <button
          class="primary full-width"
          type="submit"
          :disabled="submitting || !hostName.trim()"
        >
          Start
        </button>
        <button class="full-width" type="button" @click="back()">Back</button>
      </div>
    </form>
  </section>

  <section v-else class="panel">
    <h2>Join a game</h2>
    <form class="stack" @submit.prevent="join">
      <input
        :value="joinName"
        type="text"
        placeholder="Your name"
        maxlength="24"
        @input="joinName = $event.target.value"
      />
      <input
        :value="joinCode"
        type="text"
        placeholder="Four-letter code"
        maxlength="4"
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
        class="code-input"
        @input="onCodeInput"
      />
      <div class="stack">
        <button
          class="primary full-width"
          type="submit"
          :disabled="submitting || !joinName.trim() || joinCode.length !== 4"
        >
          Join
        </button>
        <button class="full-width" type="button" @click="back()">Back</button>
      </div>
    </form>
  </section>
</template>
