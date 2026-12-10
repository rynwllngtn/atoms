<script setup lang="ts">
import { computed } from 'vue'
import { useAtomStage } from '@/composables/useAtomStage'
import { ATOMIC_MODELS } from '@/data/models'

const {
  activeModelId,
  theme,
  annotationsVisible,
  toggleAnnotations,
  resetCamera,
  toggleTheme,
} = useAtomStage()

const activeIndex = computed(() => {
  const idx = ATOMIC_MODELS.findIndex((model) => model.id === activeModelId.value)
  return idx >= 0 ? idx : 0
})

const progressRatio = computed(() => activeIndex.value / (ATOMIC_MODELS.length - 1))
</script>

<template>
  <nav class="timeline-header" aria-label="Linha do tempo dos modelos atômicos">
    <div class="header-spacer" aria-hidden="true" />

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

    <div class="header-utils" role="group" aria-label="Ações de visualização">
      <button
        type="button"
        class="header-util-btn"
        :class="{ 'is-active': annotationsVisible }"
        :aria-pressed="annotationsVisible"
        :title="annotationsVisible ? 'Ocultar rótulos 3D' : 'Mostrar rótulos 3D'"
        aria-label="Alternar rótulos 3D"
        @click="toggleAnnotations"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
          <circle cx="7" cy="7" r="1" fill="currentColor" />
        </svg>
      </button>

      <button
        type="button"
        class="header-util-btn"
        title="Resetar câmera"
        aria-label="Resetar posição e zoom da câmera"
        @click="resetCamera"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      </button>

      <button
        type="button"
        class="header-util-btn"
        :title="theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'"
        :aria-label="theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'"
        @click="toggleTheme"
      >
        <svg
          v-if="theme === 'dark'"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      </button>
    </div>
  </nav>
</template>

<style scoped>
.timeline-header {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr) 108px;
  align-items: center;
  gap: 0.75rem;
  height: var(--header-height);
  padding: 0 0.9rem;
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
  justify-self: center;
  width: min(740px, 100%);
}

.header-utils {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
}

.header-util-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.header-util-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border);
  color: var(--text-primary);
}

.header-util-btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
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

@media (max-width: 1000px) and (min-width: 769px) {
  .timeline-header {
    grid-template-columns: minmax(0, 1fr) auto;
    padding: 0 0.65rem;
  }

  .header-spacer {
    display: none;
  }

  .node-year {
    display: none;
  }
}

@media (max-width: 768px) {
  .timeline-header {
    grid-template-columns: minmax(0, 1fr);
    height: calc(50px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) 0.35rem 0;
  }

  .header-spacer,
  .header-utils {
    display: none;
  }

  .node-glyph {
    width: 22px;
    height: 22px;
  }

  .timeline-track {
    top: 12px;
  }

  .node-year {
    display: none;
  }

  .node-label {
    font-size: 0.66rem;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
