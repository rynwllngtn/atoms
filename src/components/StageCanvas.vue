<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  type ComponentPublicInstance,
} from 'vue'
import {
  BOTTOM_DOCK_HEIGHT_PX,
  HEADER_HEIGHT_PX,
  MOBILE_HEADER_HEIGHT_PX,
  useAtomStage,
} from '@/composables/useAtomStage'
import type { ProjectedAnnotation } from '@/engine/types'

interface CalloutMeta {
  readonly id: string
  readonly label: string
  readonly detail?: string
  readonly swatch?: string
}

const canvasEl = ref<HTMLCanvasElement | null>(null)
const callouts = shallowRef<readonly CalloutMeta[]>([])

const lineRefs = new Map<string, SVGPolylineElement>()
const dotRefs = new Map<string, SVGCircleElement>()
const ringRefs = new Map<string, SVGCircleElement>()
const cardRefs = new Map<string, HTMLDivElement>()

let lastSignature = ''
let unsubscribe: (() => void) | null = null

const {
  mountStage,
  unmountStage,
  subscribeAnnotations,
  hasInteracted,
  hudVisible,
  isAmbient,
  isMobile,
  mobileSheetHeight,
} = useAtomStage()

const stageCenterX = '50%'

const stageCenterY = computed(() => {
  if (isAmbient.value || !hudVisible.value) return '50%'
  const top = isMobile.value ? MOBILE_HEADER_HEIGHT_PX : HEADER_HEIGHT_PX
  const bottom = isMobile.value ? mobileSheetHeight.value : BOTTOM_DOCK_HEIGHT_PX
  const offset = (top - bottom) / 2
  return offset === 0 ? '50%' : `calc(50% + ${offset}px)`
})

function setLineRef(id: string, el: Element | ComponentPublicInstance | null): void {
  if (el instanceof SVGPolylineElement) lineRefs.set(id, el)
  else lineRefs.delete(id)
}

function setDotRef(id: string, el: Element | ComponentPublicInstance | null): void {
  if (el instanceof SVGCircleElement) dotRefs.set(id, el)
  else dotRefs.delete(id)
}

function setRingRef(id: string, el: Element | ComponentPublicInstance | null): void {
  if (el instanceof SVGCircleElement) ringRefs.set(id, el)
  else ringRefs.delete(id)
}

function setCardRef(id: string, el: Element | ComponentPublicInstance | null): void {
  if (el instanceof HTMLDivElement) cardRefs.set(id, el)
  else cardRefs.delete(id)
}

function computeSignature(items: readonly ProjectedAnnotation[]): string {
  if (items.length === 0) return ''
  let out = ''
  for (const item of items) {
    out += `${item.id}|${item.label}|${item.detail ?? ''}|${item.swatch ?? ''};`
  }
  return out
}

function applyPositions(items: readonly ProjectedAnnotation[]): void {
  for (const item of items) {
    const line = lineRefs.get(item.id)
    const dot = dotRefs.get(item.id)
    const ring = ringRefs.get(item.id)
    const card = cardRefs.get(item.id)

    const display = item.visible ? '' : 'none'
    if (line) {
      line.style.display = display
      if (item.visible) {
        line.setAttribute(
          'points',
          `${item.anchorX.toFixed(1)},${item.anchorY.toFixed(1)} ${item.kneeX.toFixed(1)},${item.kneeY.toFixed(1)} ${item.labelX.toFixed(1)},${item.labelY.toFixed(1)}`,
        )
      }
    }
    if (dot) {
      dot.style.display = display
      if (item.visible) {
        dot.setAttribute('cx', item.anchorX.toFixed(1))
        dot.setAttribute('cy', item.anchorY.toFixed(1))
      }
    }
    if (ring) {
      ring.style.display = display
      if (item.visible) {
        ring.setAttribute('cx', item.anchorX.toFixed(1))
        ring.setAttribute('cy', item.anchorY.toFixed(1))
      }
    }
    if (card) {
      card.style.opacity = item.visible ? '1' : '0'
      if (item.visible) {
        const shiftX = item.align === 'right' ? '-100%' : '0%'
        card.style.transform = `translate3d(${item.labelX.toFixed(1)}px, ${item.labelY.toFixed(1)}px, 0) translate(${shiftX}, -50%)`
        card.dataset.align = item.align
      }
    }
  }
}

function handleAnnotationsFrame(items: readonly ProjectedAnnotation[]): void {
  const signature = computeSignature(items)
  if (signature !== lastSignature) {
    lastSignature = signature
    callouts.value = items.map((item) => ({
      id: item.id,
      label: item.label,
      detail: item.detail,
      swatch: item.swatch,
    }))
    // Apply coordinates immediately after Vue inserts newly declared nodes
    void nextTick(() => {
      if (lastSignature === signature) {
        applyPositions(items)
      }
    })
    return
  }
  applyPositions(items)
}

onMounted(() => {
  unsubscribe = subscribeAnnotations(handleAnnotationsFrame)
  if (canvasEl.value) {
    mountStage(canvasEl.value)
  }
})

onUnmounted(() => {
  unsubscribe?.()
  unsubscribe = null
  unmountStage()
})
</script>

<template>
  <div
    class="stage-wrapper"
    :class="{ 'is-ambient': isAmbient }"
    :style="{ '--stage-center-x': stageCenterX, '--stage-center-y': stageCenterY }"
  >
    <canvas
      ref="canvasEl"
      class="stage-canvas"
      aria-label="Visualização interativa 3D do modelo atômico"
    />
    <div class="stage-atmosphere" aria-hidden="true" />

    <!-- Floating leader-line callouts anchored imperatively to projected 3D objects -->
    <div v-if="callouts.length > 0" class="annotations-layer" aria-hidden="true">
      <svg class="annotations-svg">
        <g v-for="item in callouts" :key="item.id">
          <polyline
            :ref="(el) => setLineRef(item.id, el)"
            class="leader-line"
          />
          <circle
            :ref="(el) => setRingRef(item.id, el)"
            class="anchor-ring"
            r="5.5"
            :style="{ stroke: item.swatch ?? 'var(--accent)' }"
          />
          <circle
            :ref="(el) => setDotRef(item.id, el)"
            class="anchor-dot"
            r="2.6"
            :style="{ fill: item.swatch ?? 'var(--accent)' }"
          />
        </g>
      </svg>

      <div
        v-for="item in callouts"
        :key="item.id"
        :ref="(el) => setCardRef(item.id, el)"
        class="callout-card"
        :style="{ '--pin-color': item.swatch ?? 'var(--accent)' }"
      >
        <span class="callout-title">
          <i class="callout-dot" />
          <span>{{ item.label }}</span>
        </span>
        <span v-if="item.detail" class="callout-detail">{{ item.detail }}</span>
      </div>
    </div>

    <Transition name="fade-fast">
      <p v-if="!isAmbient && hudVisible && !hasInteracted" class="orbit-hint">
        {{ isMobile ? 'Arraste · Pinça para zoom' : 'Arraste para girar · Scroll para zoom' }}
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

.stage-wrapper.is-ambient {
  pointer-events: none;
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

.stage-atmosphere {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(
      circle at var(--stage-center-x) var(--stage-center-y),
      var(--accent-glow) 0%,
      transparent 44%
    ),
    radial-gradient(
      ellipse at var(--stage-center-x) var(--stage-center-y),
      transparent 52%,
      var(--vignette-edge) 100%
    );
}

.annotations-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 4;
}

.annotations-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.leader-line {
  fill: none;
  stroke: var(--callout-line);
  stroke-width: 1;
  opacity: 0.68;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.anchor-ring {
  fill: none;
  stroke-width: 1.1;
  opacity: 0.55;
}

.anchor-dot {
  stroke: var(--stage-bg);
  stroke-width: 1;
}

.callout-card {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  padding: 0.28rem 0.52rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  border-left: 2px solid var(--pin-color);
  background: var(--callout-bg);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  white-space: nowrap;
  opacity: 0;
  will-change: transform;
  transition: opacity 0.14s ease;
}

.callout-card[data-align='right'] {
  border-left: 1px solid var(--border-strong);
  border-right: 2px solid var(--pin-color);
  text-align: right;
}

.callout-title {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.18;
  color: var(--text-primary);
}

.callout-card[data-align='right'] .callout-title {
  flex-direction: row-reverse;
}

.callout-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--pin-color);
  flex-shrink: 0;
}

.callout-detail {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  line-height: 1.18;
  color: var(--text-muted);
}

.orbit-hint {
  position: fixed;
  bottom: 20px;
  right: 24px;
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.63rem;
  letter-spacing: 0.03em;
  color: var(--text-muted);
  opacity: 0.68;
  pointer-events: none;
  white-space: nowrap;
  text-shadow: 0 1px 8px var(--stage-bg);
  z-index: 5;
}

@media (max-width: 768px) {
  .callout-card {
    max-width: min(132px, calc(44vw - 16px));
    padding: 0.22rem 0.4rem;
    white-space: normal;
  }

  .callout-title {
    font-size: 0.64rem;
  }

  .callout-detail {
    font-size: 0.56rem;
  }

  .orbit-hint {
    top: calc(54px + env(safe-area-inset-top) + 8px);
    bottom: auto;
    left: 50%;
    right: auto;
    transform: translateX(-50%);
    font-size: 0.58rem;
    opacity: 0.68;
  }
}
</style>
