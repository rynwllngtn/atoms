<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { SIDEBAR_WIDTH_PX, useAtomStage } from '@/composables/useAtomStage'

const canvasEl = ref<HTMLCanvasElement | null>(null)
const { mountStage, unmountStage, hasInteracted, hudVisible, isMobile } = useAtomStage()

const stageCenterX = computed(() =>
  !isMobile.value && hudVisible.value ? `calc(50% + ${SIDEBAR_WIDTH_PX / 2}px)` : '50%',
)

onMounted(() => {
  if (canvasEl.value) {
    mountStage(canvasEl.value)
  }
})

onUnmounted(() => {
  unmountStage()
})
</script>

<template>
  <div class="stage-wrapper" :style="{ '--stage-center-x': stageCenterX }">
    <canvas
      ref="canvasEl"
      class="stage-canvas"
      aria-label="Visualização interativa 3D do modelo atômico"
    />
    <div class="stage-atmosphere" aria-hidden="true" />
    <Transition name="fade-fast">
      <p v-if="hudVisible && !hasInteracted && !isMobile" class="orbit-hint">
        Arraste para girar · Scroll para zoom
      </p>
    </Transition>
  </div>
</template>

<style scoped>
.stage-wrapper {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  width: 100dvw;
  height: 100dvh;
  overflow: hidden;
  z-index: 0;
}

.stage-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}

.stage-canvas:active {
  cursor: grabbing;
}

/* Subtle zero-WebGL-cost vignette & soft accent halo anchored behind the centered specimen */
.stage-atmosphere {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(
      circle at var(--stage-center-x) 50%,
      var(--accent-glow) 0%,
      transparent 44%
    ),
    radial-gradient(
      ellipse at var(--stage-center-x) 50%,
      transparent 52%,
      var(--vignette-edge) 100%
    );
}

.orbit-hint {
  position: fixed;
  bottom: 14px;
  left: var(--stage-center-x);
  transform: translateX(-50%);
  margin: 0;
  padding: 0.24rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  font-family: var(--font-mono);
  font-size: 0.67rem;
  letter-spacing: 0.02em;
  color: var(--text-muted);
  pointer-events: none;
  white-space: nowrap;
  transition: left 0.25s ease;
}
</style>
