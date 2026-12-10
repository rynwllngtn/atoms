<script setup lang="ts">
import { computed } from 'vue'
import { useAtomStage } from '@/composables/useAtomStage'
import { ATOMIC_MODELS } from '@/data/models'

const { activeModelId } = useAtomStage()

const activeIndex = computed(() => {
  const idx = ATOMIC_MODELS.findIndex((model) => model.id === activeModelId.value)
  return idx >= 0 ? idx : 0
})

const progressRatio = computed(() => activeIndex.value / (ATOMIC_MODELS.length - 1))
</script>

<template>
  <nav class="timeline-header" aria-label="Linha do tempo dos modelos atômicos">
    <div
      class="timeline-rail"
      :style="{ '--progress': String(progressRatio) }"
    >
      <span class="timeline-track" aria-hidden="true">
        <span class="timeline-fill" />
      </span>

      <RouterLink
        v-for="(model, index) in ATOMIC_MODELS"
        :key="model.id"
        :to="model.path"
        class="timeline-node"
        :class="{
          'is-active': model.id === activeModelId,
          'is-visited': index <= activeIndex,
        }"
      >
        <span class="node-glyph" aria-hidden="true">
          <svg v-if="model.id === 'dalton'" viewBox="0 0 16 16" width="14" height="14">
            <circle cx="8" cy="8" r="5.3" fill="currentColor" />
          </svg>
          <svg v-else-if="model.id === 'thomson'" viewBox="0 0 16 16" width="14" height="14">
            <circle cx="8" cy="8" r="5.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.2 1.6" />
            <circle cx="8" cy="8" r="1.2" fill="currentColor" />
            <circle cx="5.2" cy="6.6" r="1" fill="currentColor" />
            <circle cx="10.8" cy="6.6" r="1" fill="currentColor" />
            <circle cx="8" cy="11.1" r="1" fill="currentColor" />
          </svg>
          <svg v-else-if="model.id === 'rutherford'" viewBox="0 0 16 16" width="14" height="14">
            <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1" stroke-opacity="0.55" />
            <circle cx="8" cy="8" r="1.75" fill="currentColor" />
          </svg>
          <svg v-else-if="model.id === 'bohr'" viewBox="0 0 16 16" width="14" height="14">
            <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1" stroke-opacity="0.5" />
            <circle cx="8" cy="8" r="3.9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity="0.82" />
            <circle cx="8" cy="8" r="1.35" fill="currentColor" />
            <circle cx="11.9" cy="8" r="1.15" fill="currentColor" />
          </svg>
          <svg v-else viewBox="0 0 16 16" width="14" height="14">
            <circle cx="8" cy="8" r="1.25" fill="currentColor" />
            <circle cx="8" cy="3.1" r="1.05" fill="currentColor" fill-opacity="0.85" />
            <circle cx="8" cy="12.9" r="1.05" fill="currentColor" fill-opacity="0.85" />
            <circle cx="3.6" cy="6.1" r="0.9" fill="currentColor" fill-opacity="0.65" />
            <circle cx="12.4" cy="9.9" r="0.9" fill="currentColor" fill-opacity="0.65" />
            <circle cx="12.1" cy="5.2" r="0.75" fill="currentColor" fill-opacity="0.5" />
            <circle cx="3.9" cy="10.8" r="0.75" fill="currentColor" fill-opacity="0.5" />
          </svg>
        </span>

        <span class="node-text">
          <span class="node-label">{{ model.label }}</span>
          <span class="node-year">{{ model.yearShort }}</span>
        </span>
      </RouterLink>
    </div>
  </nav>
</template>

<style scoped>
.timeline-header {
  display: flex;
  align-items: center;
  justify-content: center;
  height: var(--header-height);
  padding: 0 1.4rem;
  border-bottom: 1px solid var(--rule);
  background: var(--rail-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.timeline-rail {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  align-items: center;
  width: min(760px, 100%);
}

.timeline-track {
  position: absolute;
  left: 10%;
  right: 10%;
  top: 13px;
  height: 1px;
  background: var(--rule);
  pointer-events: none;
}

.timeline-fill {
  display: block;
  height: 100%;
  width: calc(var(--progress) * 100%);
  background: var(--accent);
  transition: width 0.24s ease, background-color 0.24s ease;
}

.timeline-node {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  padding: 0.16rem 0.25rem;
  border-radius: var(--radius-sm);
  text-decoration: none;
  color: var(--text-muted);
  transition: color 0.15s ease;
}

.timeline-node:hover {
  color: var(--text-primary);
}

.timeline-node:hover .node-glyph {
  border-color: var(--border-strong);
}

.node-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid var(--rule);
  background: var(--rail-bg);
  color: var(--text-muted);
  z-index: 1;
  transition: color 0.18s ease, border-color 0.18s ease, background-color 0.18s ease;
}

.timeline-node.is-visited .node-glyph {
  color: var(--accent);
  border-color: var(--border-strong);
}

.timeline-node.is-active .node-glyph {
  color: var(--accent-text);
  border-color: var(--accent);
  background: var(--accent-soft);
}

.node-text {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
  white-space: nowrap;
}

.node-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-secondary);
  transition: color 0.15s ease;
}

.timeline-node.is-active .node-label {
  color: var(--text-primary);
  font-weight: 700;
}

.node-year {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}

.timeline-node.is-active .node-year {
  color: var(--accent-text);
}

@media (max-width: 900px) {
  .timeline-header {
    padding: 0 0.6rem;
  }

  .node-year {
    display: none;
  }
}

@media (max-width: 768px) {
  .timeline-header {
    height: calc(50px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) 0.35rem 0;
  }

  .node-glyph {
    width: 22px;
    height: 22px;
  }

  .timeline-track {
    top: 12px;
  }

  .node-label {
    font-size: 0.66rem;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
