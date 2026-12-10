import type * as THREE from 'three'

export type ModelId = 'dalton' | 'thomson' | 'rutherford' | 'bohr' | 'quantum'

export type ThemeMode = 'dark' | 'light'

export interface CameraPreset {
  readonly position: readonly [number, number, number]
  readonly target: readonly [number, number, number]
}

export interface SceneAnnotation {
  readonly id: string
  readonly worldPos: readonly [number, number, number]
  readonly label: string
  readonly detail?: string
  readonly swatch?: string
  /** Optional stabilized 3D position anchoring the floating card separately from the leader tip. */
  readonly cardWorldPos?: readonly [number, number, number]
  /** Optional fixed screen-space pixel offset relative to the projected world origin for orbit-immune cards. */
  readonly originOffset?: readonly [number, number]
  /** Preferred side of the anchor/origin where the card sits (flipped only near viewport edges with hysteresis). */
  readonly side?: 'left' | 'right'
  /** Fixed pixel offset relative to anchor or cardWorldPos (used when originOffset is omitted). */
  readonly offsetX?: number
  readonly offsetY?: number
}

export interface ProjectedAnnotation {
  readonly id: string
  readonly label: string
  readonly detail?: string
  readonly swatch?: string
  readonly anchorX: number
  readonly anchorY: number
  readonly kneeX: number
  readonly kneeY: number
  readonly labelX: number
  readonly labelY: number
  readonly align: 'left' | 'right'
  readonly visible: boolean
}

export type DaltonPhase = 'isolated' | 'reactants' | 'products'

export interface DaltonState {
  readonly phase: DaltonPhase
  readonly showCaloric: boolean
}

export type ThomsonElectronCount = 5 | 6 | 17

export type ThomsonLayout = 'static' | 'rings'

export interface ThomsonState {
  readonly electronCount: ThomsonElectronCount
  readonly layout: ThomsonLayout
  readonly paused: boolean
}

export type RutherfordCollapsePhase = 'orbiting' | 'collapsing' | 'collapsed'

export interface RutherfordState {
  /** Base-10 exponent from 0 (1x) to 5 (100,000x). */
  readonly logScale: number
  readonly magnification: number
  readonly sweeping: boolean
  readonly sweepTarget: 'atom' | 'nucleus'
  readonly collapsePhase: RutherfordCollapsePhase
}

export type BohrLevel = 1 | 2 | 3 | 4

export type SpectralRegion = 'UV' | 'Visível' | 'IV'

export type SpectralSeries = 'Lyman' | 'Balmer' | 'Paschen'

export interface BohrSpectralLine {
  readonly key: string
  readonly low: BohrLevel
  readonly high: BohrLevel
  readonly wavelengthNm: number
  readonly deltaEv: number
  readonly series: SpectralSeries
  readonly region: SpectralRegion
  readonly darkHex: string
  readonly lightHex: string
}

export interface BohrTransition {
  readonly key: string
  readonly kind: 'absorption' | 'emission'
  readonly pending: boolean
  readonly from: BohrLevel
  readonly to: BohrLevel
  readonly wavelengthNm: number
  readonly deltaEv: number
  readonly region: SpectralRegion
  readonly series: SpectralSeries
  readonly colorHex: string
}

export interface BohrState {
  readonly level: BohrLevel
  readonly energyEv: number
  readonly pendingLevel: BohrLevel | null
  readonly lastTransition: BohrTransition | null
}

export type QuantumOrbital = '1s' | '2s' | '2p' | '3d'

export interface QuantumState {
  readonly orbital: QuantumOrbital
  readonly sliced: boolean
}

export interface ModelStateMap {
  dalton: DaltonState
  thomson: ThomsonState
  rutherford: RutherfordState
  bohr: BohrState
  quantum: QuantumState
}

export type ModelAction =
  | { readonly type: 'primary' }
  | { readonly type: 'dalton:setPhase'; readonly phase: DaltonPhase }
  | { readonly type: 'dalton:toggleCaloric' }
  | { readonly type: 'thomson:setElectronCount'; readonly count: ThomsonElectronCount }
  | { readonly type: 'thomson:setLayout'; readonly layout: ThomsonLayout }
  | { readonly type: 'thomson:togglePause' }
  | { readonly type: 'rutherford:setLogScale'; readonly value: number }
  | { readonly type: 'rutherford:toggleSweep' }
  | { readonly type: 'rutherford:triggerCollapse' }
  | { readonly type: 'rutherford:resetOrbits' }
  | { readonly type: 'bohr:setLevel'; readonly level: BohrLevel }
  | { readonly type: 'quantum:setOrbital'; readonly orbital: QuantumOrbital }
  | { readonly type: 'quantum:toggleSlice' }

export interface ModelMountContext<TId extends ModelId = ModelId> {
  readonly theme: ThemeMode
  emitState: (state: ModelStateMap[TId]) => void
}

export interface AtomicModel<TId extends ModelId = ModelId> {
  readonly id: TId
  readonly defaultCamera: CameraPreset
  readonly minDistance?: number
  readonly maxDistance?: number
  mount(root: THREE.Group, context: ModelMountContext<TId>): void
  update(delta: number, elapsed: number): void
  handleAction?(action: ModelAction): void
  setTheme?(theme: ThemeMode): void
  getAnnotations?(): readonly SceneAnnotation[]
  dispose(): void
}

export type AnyAtomicModel = {
  [K in ModelId]: AtomicModel<K>
}[ModelId]

export const BOHR_LEVEL_ENERGY_EV: Readonly<Record<BohrLevel, number>> = {
  1: -13.6,
  2: -3.4,
  3: -1.51,
  4: -0.85,
}

export const BOHR_SPECTRAL_LINES: readonly BohrSpectralLine[] = [
  {
    key: '1-4',
    low: 1,
    high: 4,
    wavelengthNm: 97,
    deltaEv: 12.75,
    series: 'Lyman',
    region: 'UV',
    darkHex: '#818cf8',
    lightHex: '#4338ca',
  },
  {
    key: '1-3',
    low: 1,
    high: 3,
    wavelengthNm: 103,
    deltaEv: 12.09,
    series: 'Lyman',
    region: 'UV',
    darkHex: '#9333ea',
    lightHex: '#6d28d9',
  },
  {
    key: '1-2',
    low: 1,
    high: 2,
    wavelengthNm: 122,
    deltaEv: 10.2,
    series: 'Lyman',
    region: 'UV',
    darkHex: '#c084fc',
    lightHex: '#7e22ce',
  },
  {
    key: '2-4',
    low: 2,
    high: 4,
    wavelengthNm: 486,
    deltaEv: 2.55,
    series: 'Balmer',
    region: 'Visível',
    darkHex: '#22d3ee',
    lightHex: '#0891b2',
  },
  {
    key: '2-3',
    low: 2,
    high: 3,
    wavelengthNm: 656,
    deltaEv: 1.89,
    series: 'Balmer',
    region: 'Visível',
    darkHex: '#ef4444',
    lightHex: '#dc2626',
  },
  {
    key: '3-4',
    low: 3,
    high: 4,
    wavelengthNm: 1875,
    deltaEv: 0.66,
    series: 'Paschen',
    region: 'IV',
    darkHex: '#fb7185',
    lightHex: '#9f1239',
  },
] as const

export function createInitialModelStates(): ModelStateMap {
  return {
    dalton: {
      phase: 'isolated',
      showCaloric: false,
    },
    thomson: {
      electronCount: 17,
      layout: 'static',
      paused: false,
    },
    rutherford: {
      logScale: 0,
      magnification: 1,
      sweeping: false,
      sweepTarget: 'nucleus',
      collapsePhase: 'orbiting',
    },
    bohr: {
      level: 1,
      energyEv: BOHR_LEVEL_ENERGY_EV[1],
      pendingLevel: null,
      lastTransition: null,
    },
    quantum: {
      orbital: '1s',
      sliced: false,
    },
  }
}
