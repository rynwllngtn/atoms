<script setup lang="ts">
import { computed } from 'vue'
import { useAtomStage } from '@/composables/useAtomStage'
import {
  BOHR_SPECTRAL_LINES,
  type BohrLevel,
  type DaltonPhase,
  type ModelId,
  type QuantumOrbital,
  type ThomsonElectronCount,
  type ThomsonLayout,
} from '@/engine/types'

const props = defineProps<{
  modelId: ModelId
}>()

const { modelStates, dispatch } = useAtomStage()

const daltonPhases: readonly {
  readonly id: DaltonPhase
  readonly label: string
}[] = [
  { id: 'isolated', label: 'Isolados' },
  { id: 'reactants', label: 'CH₄ + 2 O₂' },
  { id: 'products', label: 'CO₂ + 2 H₂O' },
]

const thomsonCounts: readonly ThomsonElectronCount[] = [5, 6, 17]

const thomsonLayouts: readonly {
  readonly id: ThomsonLayout
  readonly label: string
  readonly title: string
}[] = [
  { id: 'volumetric', label: 'Anéis 3D', title: 'Anéis concêntricos girantes em camadas 3D (Thomson, 1904)' },
  { id: 'coplanar', label: 'Plano 1904', title: 'Anéis concêntricos no plano original do artigo de 1904' },
  { id: 'static', label: 'Estático', title: 'Visão popular didática: esferas encrustadas no volume' },
]

const bohrLevels: readonly BohrLevel[] = [1, 2, 3, 4]

const quantumOrbitals: readonly QuantumOrbital[] = ['1s', '2s', '2p', '3d']

const quantumNumbers: Readonly<Record<QuantumOrbital, string>> = {
  '1s': 'n=1 · l=0 · 0 nós',
  '2s': 'n=2 · l=0 · 1 nó radial',
  '2p': 'n=2 · l=1 · 1 nó planar',
  '3d': 'n=3 · l=2 · 2 nós planares',
}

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
  return `~${mantissaStr}×10${toSuperscript(expInt)} m`
})

const rutherfordSweepLabel = computed(() => {
  const state = modelStates.rutherford
  if (state.sweeping) return 'Pausar'
  return state.sweepTarget === 'nucleus' ? 'Ampliar' : 'Afastar'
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
    detail: `ΔE = ${delta} eV · ${tr.wavelengthNm} nm (${tr.region})`,
  }
})

function isLineEmitted(key: string): boolean {
  return modelStates.bohr.emittedKeys.includes(key)
}

function isLineCurrent(key: string): boolean {
  return modelStates.bohr.lastTransition?.key === key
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
  <div class="dock-controls">
    <!-- DALTON -->
    <template v-if="props.modelId === 'dalton'">
      <div class="seg-group" role="group" aria-label="Etapa do rearranjo">
        <button
          v-for="phase in daltonPhases"
          :key="phase.id"
          type="button"
          class="seg-btn"
          :class="{ 'is-active': modelStates.dalton.phase === phase.id }"
          @click="dispatch({ type: 'dalton:setPhase', phase: phase.id })"
        >
          {{ phase.label }}
        </button>
      </div>

      <span class="ctrl-sep" aria-hidden="true" />

      <button
        type="button"
        class="toggle-chip"
        :class="{ 'is-on': modelStates.dalton.showCaloric }"
        :aria-pressed="modelStates.dalton.showCaloric"
        @click="dispatch({ type: 'dalton:toggleCaloric' })"
      >
        <span>Calórico (1808)</span>
        <span class="state-dot" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="primary-chip"
        @click="dispatch({ type: 'primary' })"
      >
        <span>Avançar</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>
    </template>

    <!-- THOMSON -->
    <template v-else-if="props.modelId === 'thomson'">
      <div class="seg-group" role="group" aria-label="Quantidade de elétrons">
        <button
          v-for="count in thomsonCounts"
          :key="count"
          type="button"
          class="seg-btn mono-num"
          :class="{ 'is-active': modelStates.thomson.electronCount === count }"
          @click="dispatch({ type: 'thomson:setElectronCount', count })"
        >
          {{ count }} e⁻
        </button>
      </div>

      <span class="ctrl-sep" aria-hidden="true" />

      <div class="seg-group" role="group" aria-label="Disposição dos elétrons">
        <button
          v-for="option in thomsonLayouts"
          :key="option.id"
          type="button"
          class="seg-btn"
          :class="{ 'is-active': modelStates.thomson.layout === option.id }"
          :title="option.title"
          @click="dispatch({ type: 'thomson:setLayout', layout: option.id })"
        >
          {{ option.label }}
        </button>
      </div>

      <button
        type="button"
        class="primary-chip"
        @click="dispatch({ type: 'thomson:togglePause' })"
      >
        <span>{{ modelStates.thomson.paused ? 'Retomar' : 'Pausar' }}</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>
    </template>

    <!-- RUTHERFORD -->
    <template v-else-if="props.modelId === 'rutherford'">
      <div class="scale-cluster">
        <div class="scale-readout" aria-live="polite">
          <strong class="scale-big">{{ formattedMagnification }}</strong>
          <span class="scale-meters">{{ formattedPhysicalScale }}</span>
        </div>
        <div class="slider-wrap">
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
            <span>10²</span>
            <span>10⁴</span>
            <span>10⁵×</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        class="primary-chip"
        @click="dispatch({ type: 'rutherford:toggleSweep' })"
      >
        <span>{{ rutherfordSweepLabel }}</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>

      <button
        v-if="modelStates.rutherford.collapsePhase === 'orbiting'"
        type="button"
        class="hazard-chip"
        title="Simular colapso radiativo previsto por Maxwell"
        @click="dispatch({ type: 'rutherford:triggerCollapse' })"
      >
        Colapso (Maxwell)
      </button>
      <button
        v-else
        type="button"
        class="hazard-chip is-active"
        @click="dispatch({ type: 'rutherford:resetOrbits' })"
      >
        Restaurar
      </button>
    </template>

    <!-- BOHR -->
    <template v-else-if="props.modelId === 'bohr'">
      <Transition name="fade-fast">
        <div v-if="bohrTransitionSummary" class="transition-pill" aria-live="polite">
          <i class="tr-dot" :style="{ background: bohrTransitionSummary.colorHex }" />
          <strong>{{ bohrTransitionSummary.label }}</strong>
          <span class="tr-jump">{{ bohrTransitionSummary.jump }}</span>
          <span class="tr-detail">{{ bohrTransitionSummary.detail }}</span>
        </div>
      </Transition>

      <div class="seg-group" role="group" aria-label="Selecionar camada n">
        <button
          v-for="n in bohrLevels"
          :key="n"
          type="button"
          class="seg-btn mono-num"
          :class="{
            'is-active': modelStates.bohr.level === n,
            'is-pending': modelStates.bohr.pendingLevel === n,
          }"
          @click="dispatch({ type: 'bohr:setLevel', level: n })"
        >
          n={{ n }}
        </button>
      </div>

      <span class="mono-badge">{{ bohrEnergyText }}</span>

      <span class="ctrl-sep" aria-hidden="true" />

      <div class="spectrum-wrap">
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
            :aria-label="`Emitir transição de n=${line.high} para n=${line.low}, ${line.wavelengthNm} nanômetros`"
            @click="dispatch({ type: 'bohr:emitPair', high: line.high, low: line.low })"
          />
        </div>
        <button
          v-if="modelStates.bohr.emittedKeys.length > 0"
          type="button"
          class="clear-spec-btn"
          title="Limpar espectro registrado"
          aria-label="Limpar espectro registrado"
          @click="dispatch({ type: 'bohr:clearSpectrum' })"
        >
          ×
        </button>
      </div>

      <button
        type="button"
        class="primary-chip"
        @click="dispatch({ type: 'primary' })"
      >
        <span>Saltar</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>
    </template>

    <!-- QUANTUM -->
    <template v-else>
      <div class="seg-group" role="group" aria-label="Selecionar orbital">
        <button
          v-for="orb in quantumOrbitals"
          :key="orb"
          type="button"
          class="seg-btn mono-num orb-btn"
          :class="{ 'is-active': modelStates.quantum.orbital === orb }"
          @click="dispatch({ type: 'quantum:setOrbital', orbital: orb })"
        >
          {{ orb }}
        </button>
      </div>

      <span class="mono-meta">{{ quantumNumbers[modelStates.quantum.orbital] }}</span>

      <span class="ctrl-sep" aria-hidden="true" />

      <button
        type="button"
        class="toggle-chip"
        :class="{ 'is-on': modelStates.quantum.sliced }"
        :aria-pressed="modelStates.quantum.sliced"
        @click="dispatch({ type: 'quantum:toggleSlice' })"
      >
        <span>Corte z ≤ 0</span>
        <span class="state-dot" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="primary-chip"
        @click="dispatch({ type: 'primary' })"
      >
        <span>Próximo</span>
        <kbd class="kbd-key btn-kbd">Espaço</kbd>
      </button>
    </template>
  </div>
</template>

<style scoped>
.dock-controls {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  white-space: nowrap;
}

.ctrl-sep {
  width: 1px;
  height: 20px;
  background: var(--rule);
  flex-shrink: 0;
}

.seg-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
}

.seg-btn {
  height: 28px;
  padding: 0 0.56rem;
  border-radius: 4px;
  border: 1px solid transparent;
  background: transparent;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--text-secondary);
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

.seg-btn.is-pending {
  border-color: var(--accent);
  border-style: dashed;
}

.mono-num {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.orb-btn {
  padding: 0 0.6rem;
  font-weight: 700;
}

.toggle-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  height: 32px;
  padding: 0 0.64rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--text-secondary);
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.toggle-chip:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.toggle-chip.is-on {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--text-primary);
}

.state-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-muted);
  opacity: 0.55;
  transition: background-color 0.14s ease, opacity 0.14s ease, box-shadow 0.14s ease;
}

.toggle-chip.is-on .state-dot {
  background: var(--accent);
  opacity: 1;
  box-shadow: 0 0 6px var(--accent);
}

.primary-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.42rem;
  height: 32px;
  padding: 0 0.68rem;
  border-radius: 6px;
  border: 1px solid transparent;
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 0.76rem;
  font-weight: 700;
  transition: filter 0.14s ease;
}

.primary-chip:hover {
  filter: brightness(1.08);
}

.btn-kbd {
  height: 1rem;
  padding: 0 0.24rem;
  background: rgba(0, 0, 0, 0.18);
  border-color: rgba(255, 255, 255, 0.26);
  font-size: 0.57rem;
  color: inherit;
}

.hazard-chip {
  height: 32px;
  padding: 0 0.62rem;
  border-radius: 6px;
  border: 1px solid var(--danger-border);
  background: transparent;
  color: var(--danger-text);
  font-size: 0.74rem;
  font-weight: 600;
  transition: background-color 0.14s ease;
}

.hazard-chip:hover,
.hazard-chip.is-active {
  background: var(--danger-bg);
}

.scale-cluster {
  display: inline-flex;
  align-items: center;
  gap: 0.56rem;
  padding: 0 0.12rem;
}

.scale-readout {
  display: flex;
  flex-direction: column;
  min-width: 82px;
  line-height: 1.12;
}

.scale-big {
  font-family: var(--font-mono);
  font-size: 0.88rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--accent-text);
}

.scale-meters {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}

.slider-wrap {
  display: flex;
  flex-direction: column;
  width: 146px;
}

.scale-slider {
  width: 100%;
  margin: 0;
  height: 16px;
  accent-color: var(--accent);
  cursor: pointer;
}

.slider-ticks {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 0.55rem;
  line-height: 1;
  color: var(--text-muted);
}

.mono-badge {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--accent-text);
  min-width: 68px;
  text-align: right;
}

.mono-meta {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}

.spectrum-wrap {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.spectrum-bar {
  position: relative;
  width: 136px;
  height: 28px;
  border-radius: 5px;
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
  width: 22px;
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
  opacity: 0.3;
  transition: opacity 0.16s ease, width 0.16s ease, box-shadow 0.16s ease;
}

.spec-hit:hover::after {
  opacity: 0.88;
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
  box-shadow: 0 0 10px var(--line-color), 0 0 2px #ffffff;
}

.clear-spec-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 28px;
  padding: 0;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 0.88rem;
  line-height: 1;
  color: var(--text-muted);
}

.clear-spec-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.transition-pill {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--callout-bg);
  box-shadow: var(--shadow-float);
  font-size: 0.7rem;
  color: var(--text-primary);
  pointer-events: none;
  white-space: nowrap;
}

.tr-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.tr-jump {
  font-family: var(--font-mono);
  font-weight: 700;
  color: var(--accent-text);
}

.tr-detail {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  color: var(--text-muted);
}

@media (max-width: 960px) and (min-width: 769px) {
  .mono-meta,
  .btn-kbd {
    display: none;
  }

  .slider-wrap {
    width: 112px;
  }

  .spectrum-bar {
    width: 108px;
  }

  .seg-btn {
    padding: 0 0.42rem;
    font-size: 0.72rem;
  }
}

@media (max-width: 768px) {
  .dock-controls {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.56rem;
    width: 100%;
    white-space: normal;
  }

  .ctrl-sep,
  .btn-kbd {
    display: none;
  }

  .seg-group {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    width: 100%;
  }

  .seg-btn {
    height: 32px;
    padding: 0 0.28rem;
    font-size: 0.74rem;
  }

  .toggle-chip,
  .primary-chip,
  .hazard-chip {
    width: 100%;
    height: 34px;
    justify-content: space-between;
  }

  .primary-chip,
  .hazard-chip {
    justify-content: center;
  }

  .scale-cluster {
    flex-direction: column;
    align-items: stretch;
    gap: 0.28rem;
  }

  .scale-readout {
    flex-direction: row;
    align-items: baseline;
    justify-content: space-between;
  }

  .slider-wrap {
    width: 100%;
  }

  .mono-badge {
    text-align: left;
  }

  .spectrum-wrap {
    width: 100%;
  }

  .spectrum-bar {
    flex: 1;
    width: auto;
    height: 32px;
  }

  .transition-pill {
    position: static;
    transform: none;
    justify-content: center;
    flex-wrap: wrap;
    border-radius: var(--radius-sm);
    box-shadow: none;
    white-space: normal;
  }
}
</style>