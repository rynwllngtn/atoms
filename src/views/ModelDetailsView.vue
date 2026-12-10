<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import ModelGlyph from '@/components/ModelGlyph.vue'
import { MODEL_META_BY_ID, type AtomicModelMeta } from '@/data/models'
import type { ModelId } from '@/engine/types'

interface DossierSection {
  readonly number: string
  readonly heading: string
  readonly text: string
  readonly wide?: boolean
}

const props = defineProps<{
  modelId: ModelId
}>()

const router = useRouter()
const scrollEl = ref<HTMLElement | null>(null)

const meta = computed<AtomicModelMeta>(() => MODEL_META_BY_ID[props.modelId])

const sections = computed<readonly DossierSection[]>(() => {
  const { dossier } = meta.value
  return [
    { number: '01', heading: 'O que distingue os elementos', text: dossier.distinguishes },
    { number: '02', heading: 'Forma e estrutura', text: dossier.shape },
    { number: '03', heading: 'Física e solidez', text: dossier.physics },
    { number: '04', heading: 'Ligações químicas', text: dossier.bonding },
    { number: '05', heading: 'Criação de novos átomos', text: dossier.newAtoms, wide: true },
  ]
})

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey) return
  event.preventDefault()
  void router.push(meta.value.path)
}

watch(
  () => props.modelId,
  () => {
    scrollEl.value?.scrollTo({ top: 0, behavior: 'instant' })
  },
)

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
})
</script>

<template>
  <article ref="scrollEl" class="details-overlay thin-scroll" :aria-label="`Detalhes do ${meta.title}`">
    <div class="details-scrim" aria-hidden="true" />

    <div class="details-inner">
      <div class="details-topbar">
        <RouterLink :to="meta.path" class="back-btn">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          <span>Voltar ao modelo 3D</span>
        </RouterLink>

        <span class="model-counter">{{ meta.indexLabel }} / 05</span>
      </div>

      <Transition name="plate-swap" mode="out-in">
        <div :key="meta.id" class="details-sheet">
          <header class="details-hero">
            <div class="hero-badge">
              <span class="hero-glyph">
                <ModelGlyph :model-id="meta.id" :size="18" />
              </span>
              <span class="hero-year">{{ meta.year }}</span>
            </div>
            <h1 class="details-title">{{ meta.title }}</h1>
            <p class="details-subtitle">{{ meta.subtitle }}</p>

            <dl class="facts-strip">
              <div class="fact-item">
                <dt>Período</dt>
                <dd>{{ meta.year }}</dd>
              </div>
              <div class="fact-item">
                <dt>Base física</dt>
                <dd>{{ meta.physicsTag }}</dd>
              </div>
              <div class="fact-item">
                <dt>Natureza / solidez</dt>
                <dd>{{ meta.solidityStage }}</dd>
              </div>
            </dl>
          </header>

          <section class="dossier-grid" aria-label="Características principais">
            <div
              v-for="section in sections"
              :key="section.number"
              class="dossier-card"
              :class="{ 'is-wide': section.wide }"
            >
              <h2 class="card-heading">
                <span class="card-index">{{ section.number }}</span>
                <span>{{ section.heading }}</span>
              </h2>
              <p class="card-text">{{ section.text }}</p>
            </div>
          </section>

          <aside class="caveat-box" :aria-label="meta.dossier.caveatLabel">
            <p class="caveat-label">{{ meta.dossier.caveatLabel }}</p>
            <p class="caveat-text">{{ meta.dossier.caveatText }}</p>
          </aside>
        </div>
      </Transition>
    </div>
  </article>
</template>

<style scoped>
.details-overlay {
  position: fixed;
  inset: 0;
  z-index: 16;
  overflow-y: auto;
  user-select: text;
}

.details-scrim {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: color-mix(in srgb, var(--stage-bg) 82%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.details-inner {
  position: relative;
  z-index: 1;
  width: min(860px, 100%);
  margin: 0 auto;
  padding:
    calc(var(--header-height) + 1.15rem)
    max(1.25rem, env(safe-area-inset-right))
    max(2.2rem, env(safe-area-inset-bottom))
    max(1.25rem, env(safe-area-inset-left));
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.details-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  height: 34px;
  padding: 0 0.78rem;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-primary);
  font-size: 0.78rem;
  font-weight: 600;
  text-decoration: none;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.back-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.model-counter {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  color: var(--accent-text);
  font-weight: 700;
}

.details-sheet {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.details-hero {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1.35rem 1.45rem;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--rail-bg) 90%, transparent);
  box-shadow: var(--shadow-float);
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.hero-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid var(--accent);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.hero-year {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  letter-spacing: 0.05em;
  color: var(--accent-text);
  font-weight: 700;
}

.details-title {
  margin: 0.15rem 0 0;
  font-family: var(--font-serif);
  font-size: clamp(1.75rem, 3.6vw, 2.35rem);
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.details-subtitle {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.5;
  color: var(--text-secondary);
}

.facts-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0.75rem 0 0;
  padding-top: 0.9rem;
  border-top: 1px solid var(--rule);
}

.fact-item {
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
  min-width: 0;
}

.fact-item dt {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.fact-item dd {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-primary);
}

.dossier-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.dossier-card {
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  padding: 1.1rem 1.2rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
}

.dossier-card.is-wide {
  grid-column: 1 / -1;
}

.card-heading {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 0.48rem;
  font-family: var(--font-serif);
  font-size: 1rem;
  font-weight: 700;
  color: var(--text-primary);
}

.card-index {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--accent-text);
  font-variant-numeric: tabular-nums;
}

.card-text {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.6;
  color: var(--text-secondary);
}

.caveat-box {
  padding: 1rem 1.2rem;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-left: 3px solid var(--accent);
  background: var(--accent-glow);
}

.caveat-label {
  margin: 0 0 0.28rem;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--accent-text);
}

.caveat-text {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.56;
  color: var(--text-primary);
}

@media (max-width: 768px) {
  .details-inner {
    padding:
      calc(54px + env(safe-area-inset-top) + 0.95rem)
      max(0.85rem, env(safe-area-inset-right))
      calc(1.5rem + env(safe-area-inset-bottom))
      max(0.85rem, env(safe-area-inset-left));
    gap: 0.9rem;
  }

  .back-btn {
    height: 38px;
  }

  .details-hero {
    padding: 1.05rem 1.05rem;
  }

  .facts-strip {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.55rem;
  }

  .dossier-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.68rem;
  }

  .dossier-card {
    padding: 0.92rem 1rem;
  }

  .card-text,
  .caveat-text {
    font-size: 0.83rem;
  }
}
</style>
