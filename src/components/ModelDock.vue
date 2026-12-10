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
  <nav class="timeline" aria-label="Linha do tempo dos modelos atômicos">
    <div
      class="timeline-list"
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
        <!-- Progressive glyph expressing the dematerialization of solidity -->
        <span class="node-glyph" aria-hidden="true">
          <svg v-if="model.id === 'dalton'" viewBox="0 0 16 16" width="14" height="14">
            <circle cx="8" cy="8" r="5.4" fill="currentColor" />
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

        <span class="node-year">{{ model.yearShort }}</span>
        <span class="node-label">{{ model.label }}</span>
        <span class="node-key">{{ model.shortcut }}</span>
      </RouterLink>
    </div>
  </nav>
</template>

<style scoped>
.timeline {
  padding: 0.45rem 0.65rem 0.55rem;
  border-bottom: 1px solid var(--rule);
  flex-shrink: 0;
}

.timeline-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.timeline-track {
  position: absolute;
  left: 16px;
  top: 16px;
  bottom: 16px;
  width: 1px;
  background: var(--rule);
  pointer-events: none;
}

.timeline-fill {
  display: block;
  width: 100%;
  height: calc(var(--progress) * 100%);
  background: var(--accent);
  transition: height 0.24s ease, background-color 0.24s ease;
}

.timeline-node {
  position: relative;
  display: grid;
  grid-template-columns: 20px 2.35rem 1fr auto;
  align-items: center;
  gap: 0.46rem;
  height: 31px;
  padding: 0 0.45rem 0 0.42rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  text-decoration: none;
  color: var(--text-muted);
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.timeline-node:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.timeline-node.is-visited .node-glyph {
  color: var(--accent);
}

.timeline-node.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--text-primary);
}

.node-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--rail-bg);
  color: var(--text-muted);
  z-index: 1;
  transition: color 0.18s ease;
}

.timeline-node.is-active .node-glyph {
  color: var(--accent-text);
}

.node-year {
  font-family: var(--font-mono);
  font-size: 0.67rem;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  color: var(--text-muted);
}

.timeline-node.is-active .node-year {
  color: var(--accent-text);
  font-weight: 700;
}

.node-label {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.timeline-node.is-active .node-label {
  color: var(--text-primary);
}

.node-key {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  font-weight: 600;
  color: var(--text-muted);
  opacity: 0.72;
}

.timeline-node.is-active .node-key {
  color: var(--accent-text);
  opacity: 1;
}

/* Mobile horizontal timeline bar */
@media (max-width: 768px) {
  .timeline {
    padding: 0.35rem 0.45rem max(0.4rem, env(safe-area-inset-bottom));
    border-bottom: 0;
    border-top: 1px solid var(--border);
    background: var(--rail-bg);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }

  .timeline-list {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 2px;
  }

  .timeline-track {
    left: 10%;
    right: 10%;
    top: 14px;
    bottom: auto;
    width: auto;
    height: 1px;
  }

  .timeline-fill {
    height: 100%;
    width: calc(var(--progress) * 100%);
    transition: width 0.24s ease, background-color 0.24s ease;
  }

  .timeline-node {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.16rem;
    height: auto;
    padding: 0.22rem 0.15rem 0.26rem;
    text-align: center;
  }

  .node-year,
  .node-key {
    display: none;
  }

  .node-label {
    font-size: 0.67rem;
    line-height: 1.1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
}
</style>
