<script setup lang="ts">
import { computed } from 'vue'
import { useAtomStage } from '@/composables/useAtomStage'
import {
  BOHR_LEVEL_ENERGY_EV,
  BOHR_SPECTRAL_LINES,
  type BohrLevel,
  type DaltonPhase,
  type ModelId,
  type QuantumOrbital,
  type ThomsonElectronCount,
} from '@/engine/types'

const props = defineProps<{
  modelId: ModelId
}>()

const { modelStates, dispatch } = useAtomStage()

const daltonPhases: readonly {
  readonly id: DaltonPhase
  readonly label: string
  readonly hint: string
}[] = [
  { id: 'isolated', label: 'Isolados', hint: 'Comparação por elemento' },
  { id: 'reactants', label: 'CH₄ + 2 O₂', hint: 'Reagentes' },
  { id: 'products', label: 'CO₂ + 2 H₂O', hint: 'Produtos' },
]

const thomsonPresets: readonly {
  readonly count: ThomsonElectronCount
  readonly rings: string
  readonly note: string
}[] = [
  {
    count: 5,
    rings: '(5)',
    note: 'Máximo estável em um único anel sem corpúsculo central.',
  },
  {
    count: 6,
    rings: '(1 + 5)',
    note: 'O 6º corpúsculo empurra 1 para o centro da esfera fluida.',
  },
  {
    count: 17,
    rings: '(1 + 5 + 11)',
    note: 'O motivo interno (1 + 5) reaparece — analogia à periodicidade.',
  },
]

const bohrLevels: readonly BohrLevel[] = [1, 2, 3, 4]

const quantumMeta: Readonly<
  Record<
    QuantumOrbital,
    {
      readonly label: string
      readonly numbers: string
      readonly nodes: string
    }
  >
> = {
  '1s': { label: '1s', numbers: 'n=1 · l=0 · mₗ=0', nodes: '0 nós' },
  '2s': { label: '2s', numbers: 'n=2 · l=0 · mₗ=0', nodes: '1 nó radial' },
  '2p': { label: '2p', numbers: 'n=2 · l=1 · mₗ=0', nodes: '1 nó planar' },
  '3d': { label: '3d', numbers: 'n=3 · l=2 · 3dₓᵧ', nodes: '2 nós planares' },
}

const quantumOrbitals: readonly QuantumOrbital[] = ['1s', '2s', '2p', '3d']

const activeThomsonPreset = computed(
  () =>
    thomsonPresets.find((preset) => preset.count === modelStates.thomson.electronCount) ??
    thomsonPresets[2]!,
)

const activeQuantumMeta = computed(() => quantumMeta[modelStates.quantum.orbital])

const SUPERSCRIPTS: Readonly<Record<string, string>> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
}

function toSuperscript(value: number): string {
  return String(value)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] ?? ch)
    .join('')
}

const formattedMagnification = computed(
  () => `${modelStates.rutherford.magnification.toLocaleString('pt-BR')}×`,
)

const formattedPhysicalScale = computed(() => {
  const log = modelStates.rutherford.logScale
  const rawExp = -10 - log
  let expInt = Math.floor(rawExp)
  let mantissa = Math.pow(10, rawExp - expInt)
  if (mantissa >= 9.95) {
    mantissa = 1
    expInt += 1
  }
  const mantissaStr = mantissa.toFixed(1).replace('.', ',')
  const unitHint = log < 0.03 ? ' (1 Å)' : log > 4.97 ? ' (1 fm)' : ''
  return `~${mantissaStr} × 10${toSuperscript(expInt)} m${unitHint}`
})

const rutherfordCaption = computed(() => {
  const { collapsePhase, magnification } = modelStates.rutherford
  if (collapsePhase === 'collapsing') {
    return 'Câmera lenta (~10⁻¹¹ s reais): elétron acelerado perde energia continuamente.'
  }
  if (collapsePhase === 'collapsed') {
    return 'Colapso clássico previsto por Maxwell — motivação direta para Bohr (1913).'
  }
  if (magnification < 3) {
    return 'Eletrosfera visível. O núcleo real mede menos de 0,01 px nesta escala.'
  }
  if (magnification < 150) {
    return 'Atravessando espaço vazio — as órbitas periféricas já saíram do quadro.'
  }
  if (magnification < 2_500) {
    return 'Espaço vazio dominante; a carga nuclear (+Z) segue submicroscópica.'
  }
  if (magnification < 20_000) {
    return 'Núcleo emergindo ao centro na proporção real 1 : 100.000.'
  }
  return 'Núcleo positivo (+Z) em destaque — sem nêutrons na proposta de 1911.'
})

const rutherfordSweepLabel = computed(() => {
  const state = modelStates.rutherford
  if (state.sweeping) return 'Pausar ampliação'
  return state.sweepTarget === 'nucleus' ? 'Ampliar até o núcleo' : 'Voltar à eletrosfera'
})

const bohrEnergyText = computed(
  () => `${modelStates.bohr.energyEv.toFixed(2).replace('.', ',')} eV`,
)

const bohrTransitionSummary = computed(() => {
  const tr = modelStates.bohr.lastTransition
  if (!tr) return null
  const label = tr.pending ? 'Absorvendo' : tr.kind === 'absorption' ? 'Absorção' : 'Emissão'
  const delta = tr.deltaEv.toFixed(2).replace('.', ',')
  return {
    label,
    colorHex: tr.colorHex,
    jump: `n=${tr.from} → n=${tr.to}`,
    detail: `ΔE = ${delta} eV · ${tr.wavelengthNm} nm · ${tr.series} (${tr.region})`,
  }
})

function isLineEmitted(key: string): boolean {
  return modelStates.bohr.emittedKeys.includes(key)
}

function isLineCurrent(key: string): boolean {
  return modelStates.bohr.lastTransition?.key === key
}

function formatShortEnergy(n: BohrLevel): string {
  return `${BOHR_LEVEL_ENERGY_EV[n].toFixed(n === 1 ? 1 : 2).replace('.', ',')}`
}

function onRutherfordInput(event: Event): void {
  const target = event.target as HTMLInputElement
  const parsed = Number.parseFloat(target.value)
  if (!Number.isNaN(parsed)) {
    dispatch({ type: 'rutherford:setLogScale', value: parsed })
  }
}
</script>

<template>
  <section class="panel-controls" aria-label="Controles do modelo ativo">
    <!-- DALTON -->
    <template v-if="props.modelId === 'dalton'">
      <div class="ctrl-group">
        <div class="group-head">
          <span class="group-label">Rearranjo atômico</span>
          <kbd class="kbd-key">Espaço</kbd>
        </div>
        <div class="stack-list" role="group" aria-label="Etapa do rearranjo">
          <button
            v-for="phase in daltonPhases"
            :key="phase.id"
            type="button"
            class="choice-row"
            :class="{ 'is-active': modelStates.dalton.phase === phase.id }"
            @click="dispatch({ type: 'dalton:setPhase', phase: phase.id })"
          >
            <span class="choice-title">{{ phase.label }}</span>
            <span class="choice-sub">{{ phase.hint }}</span>
          </button>
        </div>
      </div>

      <div class="ctrl-group">
        <span class="group-label">Camada histórica (1808)</span>
        <button
          type="button"
          class="toggle-row"
          :class="{ 'is-on': modelStates.dalton.showCaloric }"
          :aria-pressed="modelStates.dalton.showCaloric"
          @click="dispatch({ type: 'dalton:toggleCaloric' })"
        >
          <span>Atmosfera de calórico</span>
          <span class="state-pill">
            {{ modelStates.dalton.showCaloric ? 'Ativa' : 'Oculta' }}
          </span>
        </button>
      </div>

      <div class="ledger" aria-label="Contagem e massa relativa conservadas">
        <span class="ledger-title">Conservação · 9 átomos</span>
        <div class="ledger-grid">
          <span class="ledger-item">
            <i class="swatch" style="background: var(--swatch-carbon)" />
            <span>1 C</span>
            <em>12 u</em>
          </span>
          <span class="ledger-item">
            <i class="swatch" style="background: var(--swatch-hydrogen)" />
            <span>4 H</span>
            <em>1 u</em>
          </span>
          <span class="ledger-item">
            <i class="swatch" style="background: var(--swatch-oxygen)" />
            <span>4 O</span>
            <em>16 u</em>
          </span>
        </div>
      </div>
    </template>

    <!-- THOMSON -->
    <template v-else-if="props.modelId === 'thomson'">
      <div class="ctrl-group">
        <span class="group-label">Corpúsculos (anéis de 1904)</span>
        <div class="grid-3" role="group" aria-label="Quantidade de elétrons">
          <button
            v-for="preset in thomsonPresets"
            :key="preset.count"
            type="button"
            class="seg-btn"
            :class="{ 'is-active': modelStates.thomson.electronCount === preset.count }"
            @click="dispatch({ type: 'thomson:setElectronCount', count: preset.count })"
          >
            {{ preset.count }} e⁻
          </button>
        </div>
        <div class="readout-box">
          <span class="readout-mono">Anéis {{ activeThomsonPreset.rings }}</span>
          <p class="micro-copy">{{ activeThomsonPreset.note }}</p>
        </div>
      </div>

      <div class="ctrl-group">
        <span class="group-label">Disposição espacial</span>
        <div class="grid-2" role="group" aria-label="Orientação dos anéis">
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': modelStates.thomson.layout === 'volumetric' }"
            @click="
              modelStates.thomson.layout !== 'volumetric' &&
                dispatch({ type: 'thomson:toggleLayout' })
            "
          >
            Camadas 3D
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': modelStates.thomson.layout === 'coplanar' }"
            @click="
              modelStates.thomson.layout !== 'coplanar' &&
                dispatch({ type: 'thomson:toggleLayout' })
            "
          >
            Plano 1904
          </button>
        </div>
      </div>

      <button
        type="button"
        class="primary-btn"
        @click="dispatch({ type: 'thomson:togglePause' })"
      >
        <span>{{ modelStates.thomson.paused ? 'Retomar rotação' : 'Pausar rotação' }}</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>

      <div class="inline-legend">
        <span><i class="swatch" style="background: var(--swatch-positive)" />Fluido positivo</span>
        <span><i class="swatch" style="background: var(--swatch-electron)" />Elétrons (−)</span>
      </div>
    </template>

    <!-- RUTHERFORD -->
    <template v-else-if="props.modelId === 'rutherford'">
      <div class="ctrl-group">
        <span class="group-label">Escala logarítmica</span>
        <div class="scale-metrics" aria-live="polite">
          <strong class="scale-big">{{ formattedMagnification }}</strong>
          <span class="scale-meters">{{ formattedPhysicalScale }}</span>
        </div>
        <input
          type="range"
          class="scale-slider"
          aria-label="Ampliação logarítmica de 1 vez até 100.000 vezes"
          min="0"
          max="5"
          step="0.005"
          :value="modelStates.rutherford.logScale"
          @input="onRutherfordInput"
        />
        <div class="slider-ticks" aria-hidden="true">
          <span>1×</span>
          <span>10</span>
          <span>10²</span>
          <span>10³</span>
          <span>10⁴</span>
          <span>10⁵×</span>
        </div>
        <p class="micro-copy" aria-live="polite">{{ rutherfordCaption }}</p>
      </div>

      <div class="action-stack">
        <button
          type="button"
          class="primary-btn"
          @click="dispatch({ type: 'rutherford:toggleSweep' })"
        >
          <span>{{ rutherfordSweepLabel }}</span>
          <kbd class="kbd-key btn-kbd">Espaço</kbd>
        </button>

        <button
          v-if="modelStates.rutherford.collapsePhase === 'orbiting'"
          type="button"
          class="hazard-btn"
          @click="dispatch({ type: 'rutherford:triggerCollapse' })"
        >
          Simular colapso (Maxwell)
        </button>
        <button
          v-else
          type="button"
          class="hazard-btn is-active"
          @click="dispatch({ type: 'rutherford:resetOrbits' })"
        >
          {{
            modelStates.rutherford.collapsePhase === 'collapsing'
              ? 'Interromper e restaurar'
              : 'Restaurar órbitas'
          }}
        </button>
      </div>
    </template>

    <!-- BOHR -->
    <template v-else-if="props.modelId === 'bohr'">
      <div class="ctrl-group">
        <div class="group-head">
          <span class="group-label">Camada estacionária</span>
          <span class="mono-accent">E = {{ bohrEnergyText }}</span>
        </div>
        <div class="grid-4" role="group" aria-label="Selecionar camada n">
          <button
            v-for="n in bohrLevels"
            :key="n"
            type="button"
            class="level-tile"
            :class="{
              'is-active': modelStates.bohr.level === n,
              'is-pending': modelStates.bohr.pendingLevel === n,
            }"
            @click="dispatch({ type: 'bohr:setLevel', level: n })"
          >
            <strong>n={{ n }}</strong>
            <span>{{ formatShortEnergy(n) }}</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        class="primary-btn"
        @click="dispatch({ type: 'primary' })"
      >
        <span>Excitar / Relaxar</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>

      <div class="ctrl-group">
        <div class="group-head">
          <span class="group-label">Espectro de emissão (clique)</span>
          <button
            v-if="modelStates.bohr.emittedKeys.length > 0"
            type="button"
            class="text-action"
            @click="dispatch({ type: 'bohr:clearSpectrum' })"
          >
            Limpar
          </button>
        </div>

        <div class="spectrum-bar" role="group" aria-label="Linhas espectrais do hidrogênio">
          <span class="spec-divider" style="left: 38%" aria-hidden="true" />
          <span class="spec-divider" style="left: 82%" aria-hidden="true" />
          <button
            v-for="line in BOHR_SPECTRAL_LINES"
            :key="line.key"
            type="button"
            class="spec-hit"
            :class="{
              'is-lit': isLineEmitted(line.key),
              'is-current': isLineCurrent(line.key),
            }"
            :style="{
              left: `${line.stripPosition * 100}%`,
              '--line-color': line.darkHex,
            }"
            :title="`Emitir ${line.high} → ${line.low} (${line.wavelengthNm} nm · ${line.series})`"
            :aria-label="`Emitir transição de n=${line.high} para n=${line.low}, ${line.wavelengthNm} nanômetros, série de ${line.series}`"
            @click="dispatch({ type: 'bohr:emitPair', high: line.high, low: line.low })"
          />
        </div>
        <div class="spectrum-regions" aria-hidden="true">
          <span>UV · Lyman</span>
          <span>Visível · Balmer</span>
          <span>IV</span>
        </div>
      </div>

      <div class="readout-box" aria-live="polite">
        <template v-if="bohrTransitionSummary">
          <div class="tr-head">
            <i class="swatch" :style="{ background: bohrTransitionSummary.colorHex }" />
            <strong>{{ bohrTransitionSummary.label }}</strong>
            <span class="tr-jump">{{ bohrTransitionSummary.jump }}</span>
          </div>
          <p class="micro-copy mono-copy">{{ bohrTransitionSummary.detail }}</p>
        </template>
        <p v-else class="micro-copy">
          Escolha outra camada ou clique em uma risca do espectro para ver o salto instantâneo.
        </p>
      </div>
    </template>

    <!-- QUANTUM -->
    <template v-else>
      <div class="ctrl-group">
        <span class="group-label">Orbital hidrogenoide</span>
        <div class="grid-4" role="group" aria-label="Selecionar orbital">
          <button
            v-for="orb in quantumOrbitals"
            :key="orb"
            type="button"
            class="seg-btn orb-btn"
            :class="{ 'is-active': modelStates.quantum.orbital === orb }"
            @click="dispatch({ type: 'quantum:setOrbital', orbital: orb })"
          >
            {{ quantumMeta[orb].label }}
          </button>
        </div>
        <div class="readout-box">
          <span class="readout-mono">{{ activeQuantumMeta.numbers }}</span>
          <span class="node-badge">{{ activeQuantumMeta.nodes }}</span>
        </div>
      </div>

      <div class="ctrl-group">
        <button
          type="button"
          class="toggle-row"
          :class="{ 'is-on': modelStates.quantum.sliced }"
          :aria-pressed="modelStates.quantum.sliced"
          @click="dispatch({ type: 'quantum:toggleSlice' })"
        >
          <span>Corte interno (z ≤ 0)</span>
          <span class="state-pill">
            {{ modelStates.quantum.sliced ? 'Ativo' : 'Inteiro' }}
          </span>
        </button>
        <p
          v-if="modelStates.quantum.orbital === '2s' && !modelStates.quantum.sliced"
          class="micro-copy tip-accent"
        >
          Ative o corte interno para enxergar o nó radial esférico entre as fases.
        </p>
      </div>

      <button
        type="button"
        class="primary-btn"
        @click="dispatch({ type: 'primary' })"
      >
        <span>Próximo orbital</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>

      <div v-if="modelStates.quantum.orbital === '1s'" class="micro-copy">
        Densidade de pontos proporcional a |ψ₁₀₀|² — máxima junto ao núcleo.
      </div>
      <div v-else class="phase-note">
        <div class="inline-legend">
          <span><i class="swatch" style="background: var(--swatch-phase-pos)" />Fase +</span>
          <span><i class="swatch" style="background: var(--swatch-phase-neg)" />Fase −</span>
        </div>
        <p class="micro-copy">Sinal matemático da função de onda, não carga elétrica.</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.panel-controls {
  display: flex;
  flex-direction: column;
  gap: 0.78rem;
}

.ctrl-group {
  display: flex;
  flex-direction: column;
  gap: 0.36rem;
}

.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.group-label {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.mono-accent {
  font-family: var(--font-mono);
  font-size: 0.73rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--accent-text);
}

.stack-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.choice-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.45rem;
  width: 100%;
  padding: 0.44rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  text-align: left;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.choice-row:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.choice-row.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
}

.choice-title {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--text-primary);
}

.choice-sub {
  font-size: 0.67rem;
  color: var(--text-muted);
}

.choice-row.is-active .choice-sub {
  color: var(--accent-text);
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  padding: 0.46rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-primary);
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.toggle-row:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.toggle-row.is-on {
  background: var(--accent-soft);
  border-color: var(--accent);
}

.state-pill {
  padding: 0.12rem 0.42rem;
  border-radius: 3px;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  color: var(--text-muted);
}

.toggle-row.is-on .state-pill {
  background: var(--accent);
  border-color: transparent;
  color: var(--accent-contrast);
}

.grid-2,
.grid-3,
.grid-4 {
  display: grid;
  gap: 4px;
}

.grid-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.grid-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.seg-btn {
  padding: 0.42rem 0.3rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.seg-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.seg-btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--text-primary);
}

.orb-btn {
  font-family: var(--font-mono);
  font-weight: 700;
}

.level-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.08rem;
  padding: 0.36rem 0.2rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.level-tile strong {
  font-size: 0.78rem;
  color: var(--text-primary);
}

.level-tile span {
  font-size: 0.61rem;
  color: var(--text-muted);
}

.level-tile:hover {
  background: var(--surface-hover);
}

.level-tile.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
}

.level-tile.is-active strong,
.level-tile.is-active span {
  color: var(--accent-text);
}

.level-tile.is-pending {
  border-color: var(--accent);
  border-style: dashed;
}

.primary-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  padding: 0.5rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 0.8rem;
  font-weight: 700;
  transition: filter 0.14s ease;
}

.primary-btn:hover {
  filter: brightness(1.08);
}

.btn-kbd {
  background: rgba(0, 0, 0, 0.18);
  border-color: rgba(255, 255, 255, 0.28);
  color: inherit;
}

.hazard-btn {
  width: 100%;
  padding: 0.45rem 0.65rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--danger-border);
  background: transparent;
  color: var(--danger-text);
  font-size: 0.77rem;
  font-weight: 600;
  transition: background-color 0.14s ease;
}

.hazard-btn:hover,
.hazard-btn.is-active {
  background: var(--danger-bg);
}

.action-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.readout-box {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.45rem 0.58rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--rule);
  background: var(--surface-subtle);
}

.readout-mono {
  font-family: var(--font-mono);
  font-size: 0.73rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.node-badge {
  font-size: 0.7rem;
  color: var(--accent-text);
  font-weight: 600;
}

.micro-copy {
  margin: 0;
  font-size: 0.71rem;
  line-height: 1.36;
  color: var(--text-muted);
}

.mono-copy {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-variant-numeric: tabular-nums;
}

.tip-accent {
  color: var(--accent-text);
}

/* Dalton relative-mass ledger */
.ledger {
  display: flex;
  flex-direction: column;
  gap: 0.34rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--rule);
}

.ledger-title {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.ledger-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}

.ledger-item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  padding: 0.28rem 0.2rem;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  font-size: 0.73rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.ledger-item em {
  font-style: normal;
  font-family: var(--font-mono);
  font-size: 0.63rem;
  color: var(--text-muted);
}

/* Rutherford logarithmic readout */
.scale-metrics {
  display: flex;
  flex-direction: column;
  gap: 0.06rem;
}

.scale-big {
  font-family: var(--font-mono);
  font-size: 1.34rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--accent-text);
}

.scale-meters {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

.scale-slider {
  width: 100%;
  margin: 0.15rem 0 0;
  accent-color: var(--accent);
  cursor: pointer;
}

.slider-ticks {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  color: var(--text-muted);
}

/* Bohr optical emission line strip */
.spectrum-bar {
  position: relative;
  width: 100%;
  height: 34px;
  border-radius: var(--radius-sm);
  background: linear-gradient(90deg, #060612 0%, #050814 38%, #04070e 82%, #110609 100%);
  border: 1px solid var(--border-strong);
  overflow: hidden;
}

.spec-divider {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  border-left: 1px dashed rgba(148, 163, 184, 0.28);
  pointer-events: none;
}

.spec-hit {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 24px;
  padding: 0;
  border: 0;
  background: transparent;
  transform: translateX(-50%);
}

.spec-hit::after {
  content: '';
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  border-radius: 1px;
  background: var(--line-color);
  opacity: 0.26;
  transition: opacity 0.16s ease, width 0.16s ease, box-shadow 0.16s ease;
}

.spec-hit:hover::after {
  opacity: 0.85;
  width: 3px;
}

.spec-hit.is-lit::after {
  opacity: 0.96;
  width: 3px;
  box-shadow: 0 0 8px var(--line-color);
}

.spec-hit.is-current::after {
  opacity: 1;
  width: 4px;
  box-shadow: 0 0 11px var(--line-color), 0 0 2px #ffffff;
}

.spectrum-regions {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 0.6rem;
  color: var(--text-muted);
}

.text-action {
  padding: 0;
  border: 0;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--accent-text);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.tr-head {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  font-size: 0.77rem;
}

.tr-jump {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--accent-text);
}

.inline-legend {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
  font-size: 0.72rem;
  color: var(--text-secondary);
}

.inline-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.phase-note {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

@media (max-width: 768px) {
  .btn-kbd,
  .group-head .kbd-key {
    display: none;
  }

  .panel-controls {
    gap: 0.58rem;
  }
}
</style>