<script setup lang="ts">
import { computed } from 'vue'
import ModelControls from '@/components/ModelControls.vue'
import { useAtomStage } from '@/composables/useAtomStage'
import { MODEL_META_BY_ID } from '@/data/models'
import type { ModelId } from '@/engine/types'

const props = defineProps<{
  modelId: ModelId
}>()

const { sidebarTab, setSidebarTab } = useAtomStage()
const meta = computed(() => MODEL_META_BY_ID[props.modelId])
</script>

<template>
  <article class="plate">
    <header class="plate-head">
      <p class="plate-eyebrow">
        <span class="plate-index">{{ meta.indexLabel }} / 05</span>
        <span aria-hidden="true">·</span>
        <span>{{ meta.year }}</span>
      </p>
      <h1 class="plate-title">{{ meta.title }}</h1>
      <p class="plate-subtitle">{{ meta.subtitle }}</p>
      <p class="plate-solidity">
        <span class="solidity-dot" aria-hidden="true" />
        <span>{{ meta.solidityStage }}</span>
      </p>
    </header>

    <div class="tab-strip" role="tablist" aria-label="Conteúdo do painel">
      <button
        type="button"
        role="tab"
        class="tab-btn"
        :aria-selected="sidebarTab === 'controls'"
        :class="{ 'is-active': sidebarTab === 'controls' }"
        @click="setSidebarTab('controls')"
      >
        Controles
      </button>
      <button
        type="button"
        role="tab"
        class="tab-btn"
        :aria-selected="sidebarTab === 'dossier'"
        :class="{ 'is-active': sidebarTab === 'dossier' }"
        @click="setSidebarTab('dossier')"
      >
        <span>Ficha</span>
        <kbd class="kbd-key tab-kbd">I</kbd>
      </button>
    </div>

    <div class="plate-body thin-scroll">
      <ModelControls v-if="sidebarTab === 'controls'" :model-id="props.modelId" />

      <dl v-else class="dossier">
        <div class="dossier-item">
          <dt>O que diferenciava</dt>
          <dd>{{ meta.dossier.distinguishes }}</dd>
        </div>
        <div class="dossier-item">
          <dt>Formato</dt>
          <dd>{{ meta.dossier.shape }}</dd>
        </div>
        <div class="dossier-item">
          <dt>
            Sólido ou vazio?
            <span class="physics-tag">{{ meta.physicsTag }}</span>
          </dt>
          <dd>{{ meta.dossier.physics }}</dd>
        </div>
        <div class="dossier-item">
          <dt>Ligações químicas</dt>
          <dd>{{ meta.dossier.bonding }}</dd>
        </div>
        <div class="dossier-item">
          <dt>Criação de novos átomos</dt>
          <dd>{{ meta.dossier.newAtoms }}</dd>
        </div>
        <aside class="dossier-callout">
          <strong>{{ meta.dossier.caveatLabel }}</strong>
          <p>{{ meta.dossier.caveatText }}</p>
        </aside>
      </dl>
    </div>
  </article>
</template>

<style scoped>
.plate {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.plate-head {
  padding: 0.72rem 0.92rem 0.62rem;
  flex-shrink: 0;
}

.plate-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  margin: 0 0 0.2rem;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  color: var(--text-muted);
}

.plate-index {
  color: var(--accent-text);
  font-weight: 700;
}

.plate-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.38rem;
  font-weight: 700;
  line-height: 1.14;
  letter-spacing: -0.015em;
  color: var(--text-primary);
}

.plate-subtitle {
  margin: 0.28rem 0 0;
  font-size: 0.76rem;
  line-height: 1.36;
  color: var(--text-secondary);
}

.plate-solidity {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  margin: 0.44rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--accent-text);
}

.solidity-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}

.tab-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-top: 1px solid var(--rule);
  border-bottom: 1px solid var(--rule);
  flex-shrink: 0;
}

.tab-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.36rem;
  height: 33px;
  border: 0;
  background: transparent;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--text-muted);
  transition: color 0.14s ease, background-color 0.14s ease;
}

.tab-btn:hover {
  color: var(--text-primary);
  background: var(--surface-subtle);
}

.tab-btn.is-active {
  color: var(--text-primary);
}

.tab-btn.is-active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--accent);
}

.plate-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.78rem 0.92rem 0.85rem;
}

.dossier {
  display: flex;
  flex-direction: column;
  gap: 0.68rem;
  margin: 0;
}

.dossier-item dt {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  font-size: 0.67rem;
  font-weight: 700;
  letter-spacing: 0.055em;
  text-transform: uppercase;
  color: var(--accent-text);
}

.physics-tag {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  font-weight: 500;
  letter-spacing: 0.01em;
  text-transform: none;
  color: var(--text-muted);
}

.dossier-item dd {
  margin: 0.18rem 0 0;
  font-size: 0.76rem;
  line-height: 1.44;
  color: var(--text-secondary);
  user-select: text;
}

.dossier-callout {
  padding: 0.52rem 0.64rem;
  border-left: 2px solid var(--accent);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: var(--accent-soft);
}

.dossier-callout strong {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--accent-text);
}

.dossier-callout p {
  margin: 0.2rem 0 0;
  font-size: 0.73rem;
  line-height: 1.4;
  color: var(--text-primary);
}

@media (max-width: 768px) {
  .plate-head {
    display: none;
  }

  .tab-kbd {
    display: none;
  }

  .plate-body {
    padding: 0.66rem 0.8rem 0.74rem;
  }
}
</style>