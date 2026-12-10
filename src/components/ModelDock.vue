<script setup lang="ts">
import { computed } from 'vue'
import ModelGlyph from '@/components/ModelGlyph.vue'
import { useAtomStage } from '@/composables/useAtomStage'
import { ATOMIC_MODELS, MODEL_META_BY_ID } from '@/data/models'

const {
  activeModelId,
  isDetails,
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

const activeMeta = computed(() => MODEL_META_BY_ID[activeModelId.value])

const progressRatio = computed(() => activeIndex.value / (ATOMIC_MODELS.length - 1))
</script>

<template>
  <nav class="timeline-header" aria-label="Linha do tempo dos modelos atômicos">
    <!-- Left: Home pill + integrated active model title (desktop) -->
    <div class="header-identity">
      <RouterLink
        to="/"
        class="home-link"
        title="Voltar à página inicial"
        aria-label="Voltar à página inicial"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        </svg>
      </RouterLink>

      <Transition name="plate-swap" mode="out-in">
        <div :key="activeMeta.id" class="header-model">
          <span class="header-eyebrow">
            <span class="header-index">{{ activeMeta.indexLabel }} / 05</span>
            <span aria-hidden="true">·</span>
            <span>{{ activeMeta.year }}</span>
          </span>
          <h1 class="header-title">{{ activeMeta.title }}</h1>
          <p class="header-subtitle">{{ activeMeta.subtitle }}</p>
        </div>
      </Transition>
    </div>

    <!-- Center: Spacious floating chronological timeline capsule -->
    <div class="timeline-capsule">
      <div
        class="timeline-rail"
        :style="{ '--progress': String(progressRatio) }"
      >
        <span class="timeline-track" aria-hidden="true">
          <span class="timeline-fill" />
        </span>

        <div
          v-for="(model, index) in ATOMIC_MODELS"
          :key="model.id"
          class="timeline-slot"
        >
          <RouterLink
            :to="isDetails && model.id !== activeModelId ? `${model.path}/detalhes` : model.path"
            class="timeline-node"
            :class="{
              'is-active': model.id === activeModelId,
              'is-visited': index <= activeIndex,
            }"
          >
            <span class="node-glyph" aria-hidden="true">
              <ModelGlyph :model-id="model.id" :size="16" />
            </span>

            <span class="node-text">
              <span class="node-label">{{ model.label }}</span>
              <span class="node-year">{{ model.yearShort }}</span>
            </span>
          </RouterLink>

          <Transition name="fade-fast">
            <RouterLink
              v-if="model.id === activeModelId"
              :to="isDetails ? model.path : `${model.path}/detalhes`"
              class="node-details-btn"
              :class="{ 'is-active': isDetails }"
              :title="isDetails ? 'Voltar ao modelo 3D' : `Ver detalhes · ${model.label}`"
              :aria-label="isDetails ? `Voltar ao ${model.title} em 3D` : `Ver detalhes do ${model.title}`"
            >
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="8" y1="13" x2="16" y2="13" />
                <line x1="8" y1="17" x2="13" y2="17" />
              </svg>
              <span class="details-btn-label">{{ isDetails ? '3D' : 'Detalhes' }}</span>
            </RouterLink>
          </Transition>
        </div>
      </div>
    </div>

    <!-- Right: Floating utility button group (desktop) -->
    <div class="header-utils" role="group" aria-label="Ações de visualização">
      <button
        v-if="!isDetails"
        type="button"
        class="header-util-btn"
        :class="{ 'is-active': annotationsVisible }"
        :aria-pressed="annotationsVisible"
        :title="annotationsVisible ? 'Ocultar rótulos 3D' : 'Mostrar rótulos 3D'"
        aria-label="Alternar rótulos 3D"
        @click="toggleAnnotations"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
          <circle cx="7" cy="7" r="1" fill="currentColor" />
        </svg>
      </button>

      <button
        v-if="!isDetails"
        type="button"
        class="header-util-btn"
        title="Resetar câmera"
        aria-label="Resetar posição e zoom da câmera"
        @click="resetCamera"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
          width="15"
          height="15"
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
          width="15"
          height="15"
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
  grid-template-columns: minmax(0, 1fr) minmax(0, 920px) minmax(0, 1fr);
  align-items: center;
  gap: 1.15rem;
  padding: 0.78rem 1.4rem 0.25rem;
  pointer-events: none;
}

.header-identity,
.timeline-capsule,
.header-utils {
  pointer-events: auto;
}

.header-identity {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 0.78rem;
  min-width: 0;
  max-width: 100%;
}

.home-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--rail-bg);
  color: var(--text-secondary);
  text-decoration: none;
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.home-link:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.header-model {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
  text-shadow: 0 2px 14px var(--stage-bg);
}

.header-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  white-space: nowrap;
}

.header-index {
  color: var(--accent-text);
  font-weight: 700;
}

.header-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.24rem;
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -0.015em;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.header-subtitle {
  margin: 0.1rem 0 0;
  max-width: 360px;
  font-size: 0.72rem;
  line-height: 1.28;
  color: var(--text-secondary);
  opacity: 0.86;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.timeline-capsule {
  justify-self: center;
  width: 100%;
  padding: 0.42rem 2.35rem;
  border-radius: 16px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--rail-bg) 88%, transparent);
  box-shadow:
    var(--shadow-float),
    inset 0 1px 0 color-mix(in srgb, var(--text-primary) 7%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.timeline-rail {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  align-items: center;
  width: 100%;
}

.timeline-track {
  position: absolute;
  left: 10%;
  right: 10%;
  top: 18px;
  height: 1.5px;
  background: var(--border);
  transform: translateY(-50%);
  pointer-events: none;
}

.timeline-fill {
  display: block;
  height: 100%;
  width: calc(var(--progress) * 100%);
  background: var(--accent);
  transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.24s ease;
}

.timeline-slot {
  position: relative;
  display: flex;
  justify-content: center;
  min-width: 0;
}

.timeline-node {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  gap: 0.28rem;
  padding: 3px 0.25rem 2px;
  border-radius: 10px;
  text-decoration: none;
  color: var(--text-muted);
  transition: color 0.16s ease;
}

.timeline-node:hover {
  color: var(--text-primary);
}

.timeline-node:hover .node-glyph {
  border-color: var(--border-strong);
  transform: scale(1.06);
}

.node-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1.5px solid var(--border);
  background: var(--rail-bg);
  color: var(--text-muted);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--rail-bg) 92%, transparent);
  z-index: 1;
  transition:
    color 0.18s ease,
    border-color 0.18s ease,
    background-color 0.18s ease,
    box-shadow 0.2s ease,
    transform 0.16s ease;
}

.timeline-node.is-visited .node-glyph {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 48%, var(--border));
}

.timeline-node.is-active .node-glyph {
  color: var(--accent-text);
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 20%, var(--rail-bg));
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--rail-bg) 92%, transparent),
    0 0 16px var(--accent-soft);
  transform: scale(1.06);
}

.node-text {
  display: inline-flex;
  align-items: baseline;
  gap: 0.34rem;
  white-space: nowrap;
}

.node-label {
  font-size: 0.84rem;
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
  font-size: 0.66rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}

.timeline-node.is-active .node-year {
  color: var(--accent-text);
}

.node-details-btn {
  position: absolute;
  top: 5px;
  left: calc(50% + 22px);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  height: 26px;
  padding: 0 0.56rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 58%, var(--border));
  background: var(--rail-bg);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--rail-bg) 92%, transparent);
  color: var(--accent-text);
  font-size: 0.67rem;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease,
    transform 0.14s ease;
}

.node-details-btn:hover {
  background: color-mix(in srgb, var(--accent) 22%, var(--rail-bg));
  border-color: var(--accent);
  transform: translateY(-0.5px);
}

.node-details-btn.is-active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
}

.header-utils {
  display: inline-flex;
  align-items: center;
  justify-self: end;
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--rail-bg);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.header-util-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 8px;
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

@media (max-width: 1480px) and (min-width: 769px) {
  .timeline-header {
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.85rem;
    padding: 0.7rem 1rem 0.25rem;
  }

  .timeline-capsule {
    max-width: 760px;
    padding: 0.38rem 1rem;
  }

  .header-title {
    font-size: 1.08rem;
  }

  .header-subtitle {
    max-width: 215px;
    font-size: 0.68rem;
    -webkit-line-clamp: 1;
  }

  .node-details-btn {
    width: 26px;
    padding: 0;
    left: calc(50% + 20px);
  }

  .details-btn-label {
    display: none;
  }
}

@media (max-width: 1080px) and (min-width: 769px) {
  .header-identity {
    gap: 0.55rem;
  }

  .header-title {
    font-size: 0.98rem;
    max-width: 155px;
  }

  .header-subtitle {
    display: none;
  }

  .node-label {
    font-size: 0.78rem;
  }

  .node-year {
    display: none;
  }
}

@media (max-width: 768px) {
  .timeline-header {
    grid-template-columns: 32px minmax(0, 1fr);
    gap: 0.15rem;
    height: calc(54px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) 0.25rem 0;
    border-bottom: 1px solid var(--rule);
    background: var(--rail-bg);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    pointer-events: auto;
  }

  .header-identity {
    justify-self: center;
    gap: 0;
  }

  .home-link {
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    box-shadow: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .header-model,
  .header-utils,
  .node-details-btn {
    display: none;
  }

  .timeline-capsule {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .timeline-node {
    gap: 0.22rem;
    padding: 0.26rem 0.04rem;
  }

  .node-glyph {
    width: 22px;
    height: 22px;
    border-width: 1px;
    box-shadow: none;
  }

  .timeline-node.is-active .node-glyph {
    box-shadow: none;
    transform: none;
  }

  .timeline-track {
    top: 14.5px;
    height: 1px;
  }

  .node-year {
    display: none;
  }

  .node-label {
    font-size: 0.59rem;
    letter-spacing: -0.02em;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
