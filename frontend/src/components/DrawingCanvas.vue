<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps({
  strokes: { type: Array, default: () => [] },
  readonly: { type: Boolean, default: false },
});
const emit = defineEmits(['update:strokes']);

const canvas = ref(null);
const localStrokes = ref([...props.strokes]);
const size = ref(6);
const erasing = ref(false);
let activeStroke = null;
let observer = null;

watch(
  () => props.strokes,
  (value) => {
    localStrokes.value = [...value];
    draw();
  },
);

function toPoint(event) {
  const rect = canvas.value.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
  };
}

function draw() {
  if (!canvas.value) return;
  const rect = canvas.value.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.value.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.value.height = Math.max(1, Math.round(rect.height * ratio));
  const context = canvas.value.getContext('2d');
  context.scale(ratio, ratio);
  context.clearRect(0, 0, rect.width, rect.height);

  for (const stroke of localStrokes.value) {
    if (!stroke.points?.length) continue;
    context.save();
    context.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    context.strokeStyle = '#000';
    context.lineWidth = stroke.size;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    const first = stroke.points[0];
    context.moveTo(first.x * rect.width, first.y * rect.height);
    for (const point of stroke.points.slice(1)) {
      context.lineTo(point.x * rect.width, point.y * rect.height);
    }
    if (stroke.points.length === 1) {
      context.lineTo(first.x * rect.width + 0.01, first.y * rect.height);
    }
    context.stroke();
    context.restore();
  }
}

function publish() {
  emit('update:strokes', [...localStrokes.value]);
}

function pointerDown(event) {
  if (props.readonly) return;
  canvas.value.setPointerCapture(event.pointerId);
  activeStroke = { size: size.value, erase: erasing.value, points: [toPoint(event)] };
  localStrokes.value.push(activeStroke);
  publish();
  draw();
}

function pointerMove(event) {
  if (props.readonly || !activeStroke) return;
  activeStroke.points.push(toPoint(event));
  publish();
  draw();
}

function pointerUp() {
  activeStroke = null;
}

function undo() {
  if (props.readonly || localStrokes.value.length === 0) return;
  localStrokes.value.pop();
  publish();
  draw();
}

function clear() {
  if (props.readonly) return;
  localStrokes.value = [];
  publish();
  draw();
}

onMounted(() => {
  draw();
  observer = new ResizeObserver(draw);
  observer.observe(canvas.value);
});

onUnmounted(() => {
  observer?.disconnect();
});
</script>

<template>
  <div class="canvas-wrap">
    <canvas
      ref="canvas"
      @pointerdown="pointerDown"
      @pointermove="pointerMove"
      @pointerup="pointerUp"
      @pointercancel="pointerUp"
    />
  </div>

  <template v-if="!readonly">
    <div class="mt-sm">
      <label class="muted" for="brush-size">Brush size</label>
      <input
        id="brush-size"
        v-model.number="size"
        class="brush-size"
        type="range"
        min="1"
        max="30"
      />
    </div>
    <div class="toolbar mt-sm">
      <button
        type="button"
        :class="{ primary: !erasing }"
        aria-label="Pen"
        title="Pen"
        @click="erasing = false"
      >
        <i class="bi bi-pencil"></i>
      </button>
      <button
        type="button"
        :class="{ primary: erasing }"
        aria-label="Eraser"
        title="Eraser"
        @click="erasing = true"
      >
        <i class="bi bi-eraser"></i>
      </button>
      <button
        type="button"
        aria-label="Undo"
        title="Undo"
        :disabled="localStrokes.length === 0"
        @click="undo()"
      >
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
      <button
        type="button"
        aria-label="Clear"
        title="Clear"
        :disabled="localStrokes.length === 0"
        @click="clear()"
      >
        <i class="bi bi-trash3"></i>
      </button>
    </div>
  </template>
</template>
