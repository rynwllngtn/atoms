<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAtomStage } from '@/composables/useAtomStage'
import { ATOMIC_MODELS } from '@/data/models'
import type { ModelId } from '@/engine/types'

const router = useRouter()
const { activeModelId, compareOpen, toggleCompare } = useAtomStage()

function selectModel(path: `/${ModelId}`): void {
  void router.push(path)
  toggleCompare(false)
}
</script>

<template>
  <Transition name="fade-fast">
    <div
      v-if="compareOpen"
      class="compare-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-title"
      @click.self="toggleCompare(false)"
    >
      <div class="compare-dialog thin-scroll">
        <header class="compare-head">
          <div>
            <p class="compare-eyebrow">SÍNTESE HISTÓRICA · DESMATERIALIZAÇÃO DA SOLIDEZ</p>
            <h2 id="compare-title" class="compare-title">Quadro comparativo dos modelos</h2>
          </div>
          <button
            type="button"
            class="close-btn"
            aria-label="Fechar quadro comparativo"
            @click="toggleCompare(false)"
          >
            <span>Fechar</span>
            <kbd class="kbd-key">Esc</kbd>
          </button>
        </header>

        <div class="table-wrap thin-scroll">
          <table class="compare-table">
            <thead>
              <tr>
                <th>Modelo</th>
                <th>O que diferenciava</th>
                <th>Formato</th>
                <th>Sólido ou vazio?</th>
                <th>Ligações e novos átomos</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="model in ATOMIC_MODELS"
                :key="model.id"
                :class="{ 'is-active': model.id === activeModelId }"
                @click="selectModel(model.path)"
              >
                <td class="col-model">
                  <span class="row-year">{{ model.year }}</span>
                  <strong>{{ model.label }}</strong>
                </td>
                <td>{{ model.comparison.distinguishes }}</td>
                <td>{{ model.comparison.shape }}</td>
                <td>{{ model.comparison.solidity }}</td>
                <td>{{ model.comparison.bondingAndAtoms }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p class="compare-foot">Clique em qualquer linha para abrir o modelo correspondente em 3D.</p>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.compare-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: var(--backdrop);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  z-index: 50;
}

.compare-dialog {
  width: min(920px, 100%);
  max-height: min(86dvh, 660px);
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.2rem 1.35rem;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-strong);
  background: var(--rail-bg);
  box-shadow: var(--shadow-float);
  overflow: hidden;
}

.compare-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.compare-eyebrow {
  margin: 0 0 0.22rem;
  font-family: var(--font-mono);
  font-size: 0.67rem;
  letter-spacing: 0.08em;
  color: var(--accent-text);
}

.compare-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.48rem;
  font-weight: 700;
  line-height: 1.15;
}

.close-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.36rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-primary);
}

.close-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.table-wrap {
  overflow: auto;
  border: 1px solid var(--rule);
  border-radius: var(--radius-md);
}

.compare-table {
  width: 100%;
  min-width: 680px;
  border-collapse: collapse;
  font-size: 0.82rem;
  line-height: 1.4;
}

.compare-table th {
  position: sticky;
  top: 0;
  padding: 0.62rem 0.78rem;
  text-align: left;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-muted);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.compare-table td {
  padding: 0.7rem 0.78rem;
  border-bottom: 1px solid var(--rule);
  color: var(--text-secondary);
  vertical-align: top;
}

.compare-table tbody tr {
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.compare-table tbody tr:last-child td {
  border-bottom: 0;
}

.compare-table tbody tr:hover {
  background: var(--surface-hover);
}

.compare-table tbody tr.is-active {
  background: var(--accent-soft);
}

.col-model {
  white-space: nowrap;
}

.col-model strong {
  display: block;
  font-family: var(--font-serif);
  font-size: 0.98rem;
  color: var(--text-primary);
}

.row-year {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--accent-text);
}

.compare-foot {
  margin: 0;
  font-size: 0.73rem;
  color: var(--text-muted);
}

@media (max-width: 640px) {
  .compare-backdrop {
    padding: 10px;
  }

  .compare-dialog {
    padding: 0.9rem;
  }

  .compare-title {
    font-size: 1.18rem;
  }

  .close-btn .kbd-key {
    display: none;
  }
}
</style>
