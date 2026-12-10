<script setup lang="ts">
import { onUnmounted } from 'vue'
import ModelGlyph from '@/components/ModelGlyph.vue'
import { useAtomStage } from '@/composables/useAtomStage'
import { ATOMIC_MODELS } from '@/data/models'
import type { ModelId } from '@/engine/types'

const {
  theme,
  activeModelId,
  toggleTheme,
  setHomePreviewModel,
} = useAtomStage()

let hoverTimer: number | null = null

function schedulePreview(id: ModelId): void {
  if (hoverTimer !== null) {
    window.clearTimeout(hoverTimer)
  }
  hoverTimer = window.setTimeout(() => {
    setHomePreviewModel(id)
    hoverTimer = null
  }, 150)
}

function cancelPreview(): void {
  if (hoverTimer !== null) {
    window.clearTimeout(hoverTimer)
    hoverTimer = null
  }
}

onUnmounted(() => {
  cancelPreview()
})
</script>

<template>
  <div class="home-overlay thin-scroll">
    <div class="home-scrim" aria-hidden="true" />

    <div class="home-inner">
      <div class="home-top">
        <span class="home-brand">
          <ModelGlyph model-id="quantum" :size="15" />
          <span>Modelos Atômicos 3D</span>
        </span>

        <button
          type="button"
          class="theme-btn"
          :title="theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'"
          :aria-label="theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'dark'" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
          </svg>
          <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        </button>
      </div>

      <header class="home-hero">
        <p class="hero-eyebrow">1803 — 1926+ · Química interativa</p>
        <h1 class="hero-title">A evolução dos modelos atômicos</h1>
        <p class="hero-subtitle">
          Do núcleo maciço envolto por calórico de Dalton às nuvens tridimensionais de probabilidade
          da mecânica quântica. Escolha um modelo para explorar em 3D e consultar sua ficha detalhada.
        </p>

        <div class="hero-actions">
          <RouterLink to="/dalton" class="cta-primary" @click="cancelPreview">
            <span>Explorar a partir de Dalton</span>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </RouterLink>
        </div>
      </header>

      <section class="timeline-section" aria-label="Escolha um modelo atômico">
        <div class="timeline-axis" aria-hidden="true" />
        <div class="model-grid">
          <RouterLink
            v-for="model in ATOMIC_MODELS"
            :key="model.id"
            :to="model.path"
            class="model-card"
            :class="{ 'is-previewing': activeModelId === model.id }"
            :style="{
              '--card-accent': theme === 'dark' ? model.accentDark : model.accentLight,
            }"
            @mouseenter="schedulePreview(model.id)"
            @focus="schedulePreview(model.id)"
            @click="cancelPreview"
          >
            <div class="card-head">
              <span class="card-glyph">
                <ModelGlyph :model-id="model.id" :size="15" />
              </span>
              <span class="card-year">{{ model.year }}</span>
            </div>

            <div class="card-body">
              <h2 class="card-title">{{ model.label }}</h2>
              <p class="card-desc">{{ model.subtitle }}</p>
            </div>

            <div class="card-foot">
              <span class="card-tag">{{ model.physicsTag }}</span>
              <svg class="card-arrow" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </div>
          </RouterLink>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home-overlay {
  position: fixed;
  inset: 0;
  z-index: 15;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.home-scrim {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(circle at 50% 42%, transparent 8%, var(--stage-bg) 82%),
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--stage-bg) 72%, transparent) 0%,
      color-mix(in srgb, var(--stage-bg) 42%, transparent) 42%,
      color-mix(in srgb, var(--stage-bg) 86%, transparent) 100%
    );
}

.home-inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 100%;
  width: min(1120px, 100%);
  margin: 0 auto;
  padding:
    max(1rem, env(safe-area-inset-top))
    max(1.25rem, env(safe-area-inset-right))
    max(1.6rem, env(safe-area-inset-bottom))
    max(1.25rem, env(safe-area-inset-left));
  gap: 2rem;
}

.home-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.home-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  color: var(--text-secondary);
}

.theme-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.theme-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.home-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: 640px;
  margin: auto;
  padding: 0.5rem 0;
}

.hero-eyebrow {
  margin: 0 0 0.65rem;
  padding: 0.22rem 0.72rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 78%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--accent-text);
}

.hero-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(2.05rem, 4.8vw, 3.35rem);
  font-weight: 700;
  line-height: 1.07;
  letter-spacing: -0.02em;
  color: var(--text-primary);
  text-shadow: 0 4px 24px var(--stage-bg);
}

.hero-subtitle {
  margin: 0.9rem 0 0;
  max-width: 54ch;
  font-size: clamp(0.88rem, 1.5vw, 0.99rem);
  line-height: 1.54;
  color: var(--text-secondary);
  text-shadow: 0 2px 16px var(--stage-bg);
}

.hero-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-top: 1.45rem;
}

.cta-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  height: 42px;
  padding: 0 1.2rem;
  border-radius: 10px;
  font-size: 0.84rem;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
  box-shadow: var(--shadow-float);
  transition: transform 0.14s ease, filter 0.14s ease;
}

.cta-primary:hover {
  filter: brightness(1.07);
  transform: translateY(-1px);
}

.timeline-section {
  position: relative;
  width: 100%;
}

.timeline-axis {
  position: absolute;
  top: 29px;
  left: 8%;
  right: 8%;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    var(--border-strong) 10%,
    var(--border-strong) 90%,
    transparent
  );
  pointer-events: none;
}

.model-grid {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.72rem;
}

.model-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.65rem;
  padding: 0.85rem 0.88rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--rail-bg) 82%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  text-decoration: none;
  color: inherit;
  transition:
    transform 0.18s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.18s ease,
    background-color 0.18s ease,
    box-shadow 0.18s ease;
}

.model-card:hover,
.model-card:focus-visible,
.model-card.is-previewing {
  border-color: color-mix(in srgb, var(--card-accent) 68%, var(--border));
  background: color-mix(in srgb, var(--rail-bg) 92%, transparent);
}

.model-card:hover,
.model-card:focus-visible {
  transform: translateY(-3px);
  box-shadow: var(--shadow-float);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.card-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--card-accent) 55%, var(--border));
  background: color-mix(in srgb, var(--card-accent) 14%, var(--rail-bg));
  color: var(--card-accent);
  flex-shrink: 0;
}

.card-year {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}

.card-body {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.card-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.06rem;
  font-weight: 700;
  color: var(--text-primary);
}

.card-desc {
  margin: 0;
  font-size: 0.74rem;
  line-height: 1.4;
  color: var(--text-secondary);
}

.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--rule);
}

.card-tag {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-arrow {
  flex-shrink: 0;
  color: var(--card-accent);
  opacity: 0.72;
  transition: transform 0.16s ease, opacity 0.16s ease;
}

.model-card:hover .card-arrow,
.model-card:focus-visible .card-arrow {
  opacity: 1;
  transform: translateX(2px);
}

@media (max-width: 960px) and (min-width: 769px) {
  .model-grid {
    gap: 0.52rem;
  }

  .model-card {
    padding: 0.72rem;
  }
}

@media (max-width: 768px) {
  .home-inner {
    justify-content: flex-start;
    gap: 1.5rem;
    padding:
      calc(0.85rem + env(safe-area-inset-top))
      max(0.9rem, env(safe-area-inset-right))
      calc(1.25rem + env(safe-area-inset-bottom))
      max(0.9rem, env(safe-area-inset-left));
  }

  .home-hero {
    margin: 0.75rem auto 0.25rem;
  }

  .hero-actions {
    width: 100%;
    flex-direction: column;
    gap: 0.52rem;
    margin-top: 1.15rem;
  }

  .cta-primary {
    width: 100%;
    height: 44px;
  }

  .timeline-axis {
    top: 22px;
    bottom: 22px;
    left: 22px;
    right: auto;
    width: 1px;
    height: auto;
    background: linear-gradient(
      180deg,
      transparent,
      var(--border-strong) 8%,
      var(--border-strong) 92%,
      transparent
    );
  }

  .model-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.56rem;
  }

  .model-card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.72rem;
    padding: 0.76rem 0.85rem;
  }

  .card-head {
    display: contents;
  }

  .card-glyph {
    grid-column: 1;
    grid-row: 1 / span 2;
    width: 30px;
    height: 30px;
  }

  .card-year {
    grid-column: 2;
    grid-row: 1;
    margin-bottom: -0.46rem;
    font-size: 0.62rem;
  }

  .card-body {
    grid-column: 2;
    grid-row: 2;
    gap: 0.12rem;
  }

  .card-title {
    font-size: 0.96rem;
  }

  .card-desc {
    font-size: 0.73rem;
    line-height: 1.34;
  }

  .card-foot {
    grid-column: 3;
    grid-row: 1 / span 2;
    padding: 0;
    border: 0;
  }

  .card-tag {
    display: none;
  }
}
</style>
