import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createRadialGlowTexture } from '@/engine/textures'
import type {
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelMountContext,
  QuantumOrbital,
  QuantumState,
  SceneAnnotation,
  ThemeMode,
} from '@/engine/types'

interface OrbitalSample {
  readonly positions: Float32Array
  /** Normalized radial weight [0, 1] for 1s; +1 / -1 wavefunction phase sign for 2s, 2p, and 3d. */
  readonly weights: Float32Array
  /** Indices of particles in the z <= 0.08 half-space used for fast cross-section slicing. */
  readonly sliceIndices: Uint16Array
}

const PARTICLE_COUNT = 12_000
const MORPH_DURATION = 0.5
const ORBITAL_CYCLE: readonly QuantumOrbital[] = ['1s', '2s', '2p', '3d']

const cachedSamples: Partial<Record<QuantumOrbital, OrbitalSample>> = {}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildSliceIndices(positions: Float32Array): Uint16Array {
  const kept: number[] = []
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const z = positions[i * 3 + 2] ?? 0
    if (z <= 0.08) {
      kept.push(i)
    }
  }
  return new Uint16Array(kept)
}

function sampleRadial(
  rand: () => number,
  maxR: number,
  maxDensity: number,
  pdf: (r: number) => number,
): number {
  for (;;) {
    const r = rand() * maxR
    if (rand() * maxDensity <= pdf(r)) {
      return r
    }
  }
}

/** Exact spherical sampling of hydrogenic 1s: P(r) proportional to r^2 * exp(-2r). */
function sample1s(): OrbitalSample {
  const positions = new Float32Array(PARTICLE_COUNT * 3)
  const weights = new Float32Array(PARTICLE_COUNT)
  const rand = createMulberry32(192601)
  const maxPdf = Math.exp(-2)
  const scale = 0.96

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const r = sampleRadial(rand, 5.2, maxPdf, (rad) => rad * rad * Math.exp(-2 * rad))
    const cosTheta = rand() * 2 - 1
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta))
    const phi = rand() * Math.PI * 2

    const idx = i * 3
    positions[idx] = r * sinTheta * Math.cos(phi) * scale
    positions[idx + 1] = r * cosTheta * scale
    positions[idx + 2] = r * sinTheta * Math.sin(phi) * scale
    weights[i] = Math.exp(-0.72 * r)
  }

  return { positions, weights, sliceIndices: buildSliceIndices(positions) }
}

/**
 * Exact spherical sampling of hydrogenic 2s: P(r) proportional to r^2 * (2 - r)^2 * exp(-r),
 * featuring a spherical radial node at r = 2 a_0 where the wavefunction changes phase sign.
 */
function sample2s(): OrbitalSample {
  const positions = new Float32Array(PARTICLE_COUNT * 3)
  const weights = new Float32Array(PARTICLE_COUNT)
  const rand = createMulberry32(192602)
  const rPeak = 3 + Math.sqrt(5)
  const maxPdf = rPeak * rPeak * (2 - rPeak) * (2 - rPeak) * Math.exp(-rPeak)
  const scale = 0.34

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const r = sampleRadial(rand, 12.2, maxPdf, (rad) => {
      const node = 2 - rad
      return rad * rad * node * node * Math.exp(-rad)
    })
    const cosTheta = rand() * 2 - 1
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta))
    const phi = rand() * Math.PI * 2

    const idx = i * 3
    positions[idx] = r * sinTheta * Math.cos(phi) * scale
    positions[idx + 1] = r * cosTheta * scale
    positions[idx + 2] = r * sinTheta * Math.sin(phi) * scale
    weights[i] = r < 2 ? 1 : -1
  }

  return { positions, weights, sliceIndices: buildSliceIndices(positions) }
}

/**
 * Exact spherical sampling of hydrogenic 2p (aligned upright along Y for projector legibility):
 * P(r) proportional to r^4 * exp(-r), angular inverse-CDF cos(theta) = cbrt(2u - 1).
 */
function sample2p(): OrbitalSample {
  const positions = new Float32Array(PARTICLE_COUNT * 3)
  const weights = new Float32Array(PARTICLE_COUNT)
  const rand = createMulberry32(192603)
  const maxPdf = 256 * Math.exp(-4)
  const scale = 0.39

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const r = sampleRadial(rand, 11.8, maxPdf, (rad) => {
      const r2 = rad * rad
      return r2 * r2 * Math.exp(-rad)
    })
    const cosTheta = Math.cbrt(rand() * 2 - 1)
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta))
    const phi = rand() * Math.PI * 2

    const x = r * sinTheta * Math.cos(phi)
    const y = r * cosTheta
    const z = r * sinTheta * Math.sin(phi)
    const idx = i * 3
    positions[idx] = x * scale
    positions[idx + 1] = y * scale
    positions[idx + 2] = z * scale
    weights[i] = y >= 0 ? 1 : -1
  }

  return { positions, weights, sliceIndices: buildSliceIndices(positions) }
}

/**
 * Exact spherical sampling of hydrogenic 3d_xy cloverleaf facing the XY plane:
 * P(r) proportional to r^6 * exp(-2r/3) and angular density sin^4(theta) * sin^2(2*phi).
 */
function sample3d(): OrbitalSample {
  const positions = new Float32Array(PARTICLE_COUNT * 3)
  const weights = new Float32Array(PARTICLE_COUNT)
  const rand = createMulberry32(192604)
  const maxPdf = Math.pow(9, 6) * Math.exp(-6)
  const scale = 0.215

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const r = sampleRadial(rand, 19.6, maxPdf, (rad) => {
      const r2 = rad * rad
      return r2 * r2 * r2 * Math.exp((-2 * rad) / 3)
    })

    let sinTheta = 0
    let cosTheta = 0
    let phi = 0
    for (;;) {
      cosTheta = rand() * 2 - 1
      sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta))
      phi = rand() * Math.PI * 2
      const sin2 = sinTheta * sinTheta
      const s2p = Math.sin(2 * phi)
      if (rand() <= sin2 * sin2 * s2p * s2p) {
        break
      }
    }

    const x = r * sinTheta * Math.cos(phi)
    const y = r * sinTheta * Math.sin(phi)
    const z = r * cosTheta
    const idx = i * 3
    positions[idx] = x * scale
    positions[idx + 1] = y * scale
    positions[idx + 2] = z * scale
    weights[i] = x * y >= 0 ? 1 : -1
  }

  return { positions, weights, sliceIndices: buildSliceIndices(positions) }
}

function getOrbitalSample(orbital: QuantumOrbital): OrbitalSample {
  const existing = cachedSamples[orbital]
  if (existing) return existing
  const generated =
    orbital === '1s'
      ? sample1s()
      : orbital === '2s'
        ? sample2s()
        : orbital === '2p'
          ? sample2p()
          : sample3d()
  cachedSamples[orbital] = generated
  return generated
}

function fillOrbitalColors(
  orbital: QuantumOrbital,
  theme: ThemeMode,
  weights: Float32Array,
  target: Float32Array,
): void {
  const cA = new THREE.Color()
  const cB = new THREE.Color()
  const mixed = new THREE.Color()

  if (orbital === '1s') {
    if (theme === 'dark') {
      cA.setHex(0x6366f1)
      cB.setHex(0x38bdf8)
    } else {
      cA.setHex(0x4338ca)
      cB.setHex(0x0284c7)
    }
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      mixed.lerpColors(cA, cB, weights[i] ?? 0)
      const idx = i * 3
      target[idx] = mixed.r
      target[idx + 1] = mixed.g
      target[idx + 2] = mixed.b
    }
    return
  }

  // Wavefunction phase sign (+ / -) for 2s, 2p, and 3d
  if (theme === 'dark') {
    cA.setHex(0x22d3ee)
    cB.setHex(0xfb7185)
  } else {
    cA.setHex(0x0369a1)
    cB.setHex(0xbe123c)
  }
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const chosen = (weights[i] ?? 1) >= 0 ? cA : cB
    const idx = i * 3
    target[idx] = chosen.r
    target[idx + 1] = chosen.g
    target[idx + 2] = chosen.b
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/**
 * Quantum probability-density model (1926+): exact spherical sampling of hydrogenic
 * 1s, 2s (radial node), 2p (planar node), and 3d_xy (cloverleaf) densities with fast
 * index-buffer cross-section slicing and theme-aware particle blending.
 */
export class QuantumModel implements AtomicModel<'quantum'> {
  public readonly id = 'quantum' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 1.15, 8.9],
    target: [0, 0, 0],
  }
  public readonly minDistance = 3.8
  public readonly maxDistance = 17

  private container: THREE.Group | null = null
  private cloudPivot: THREE.Group | null = null
  private geometry: THREE.BufferGeometry | null = null
  private pointsMaterial: THREE.PointsMaterial | null = null
  private positionAttr: THREE.BufferAttribute | null = null
  private colorAttr: THREE.BufferAttribute | null = null
  private nodalHoriz: THREE.Mesh | null = null
  private nodalHorizMat: THREE.MeshBasicMaterial | null = null
  private nodalVert: THREE.Mesh | null = null
  private nodalVertMat: THREE.MeshBasicMaterial | null = null
  private axisMat: THREE.MeshBasicMaterial | null = null
  private nucleusMat: THREE.MeshBasicMaterial | null = null

  private startPositions = new Float32Array(PARTICLE_COUNT * 3)
  private targetPositions = new Float32Array(PARTICLE_COUNT * 3)
  private startColors = new Float32Array(PARTICLE_COUNT * 3)
  private targetColors = new Float32Array(PARTICLE_COUNT * 3)

  private theme: ThemeMode = 'dark'
  private orbital: QuantumOrbital = '1s'
  private sliced = false
  private morphProgress = 1
  private sliceOscTime = 0
  private emitState: ((state: QuantumState) => void) | null = null

  public mount(root: THREE.Group, context: ModelMountContext<'quantum'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const container = new THREE.Group()
    const cloudPivot = new THREE.Group()
    container.add(cloudPivot)
    this.container = container
    this.cloudPivot = cloudPivot
    root.add(container)

    const initial = getOrbitalSample('1s')
    const currentPositions = new Float32Array(initial.positions)
    const currentColors = new Float32Array(PARTICLE_COUNT * 3)
    fillOrbitalColors('1s', context.theme, initial.weights, currentColors)

    this.startPositions.set(currentPositions)
    this.targetPositions.set(currentPositions)
    this.startColors.set(currentColors)
    this.targetColors.set(currentColors)

    const geometry = new THREE.BufferGeometry()
    const positionAttr = new THREE.BufferAttribute(currentPositions, 3)
    const colorAttr = new THREE.BufferAttribute(currentColors, 3)
    geometry.setAttribute('position', positionAttr)
    geometry.setAttribute('color', colorAttr)

    const spriteTexture = createRadialGlowTexture(0.14, 0.36, 48)
    const pointsMaterial = new THREE.PointsMaterial({
      size: 0.138,
      map: spriteTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
    })

    const points = new THREE.Points(geometry, pointsMaterial)
    cloudPivot.add(points)

    // Subtle Cartesian reference axes (thin CylinderGeometry, no 1px THREE.Line)
    const axisMat = new THREE.MeshBasicMaterial({
      color: context.theme === 'dark' ? 0x94a3b8 : 0x334155,
      transparent: true,
      opacity: context.theme === 'dark' ? 0.17 : 0.2,
      depthWrite: false,
    })
    const axisGeo = new THREE.CylinderGeometry(0.011, 0.011, 6.2, 8)
    const axisY = new THREE.Mesh(axisGeo, axisMat)
    const axisX = new THREE.Mesh(axisGeo, axisMat)
    axisX.rotation.z = Math.PI * 0.5
    const axisZ = new THREE.Mesh(axisGeo, axisMat)
    axisZ.rotation.x = Math.PI * 0.5
    cloudPivot.add(axisX, axisY, axisZ)

    const nucleusMat = new THREE.MeshBasicMaterial({
      color: context.theme === 'dark' ? 0xffffff : 0x0f172a,
    })
    const nucleusMarker = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), nucleusMat)
    cloudPivot.add(nucleusMarker)

    // Faint nodal plane guides (y = 0 for 2p and 3d; x = 0 additionally for 3d_xy)
    const discGeo = new THREE.CircleGeometry(2.75, 64)
    const discColor = context.theme === 'dark' ? 0xcbd5e1 : 0x334155
    const nodalHorizMat = new THREE.MeshBasicMaterial({
      color: discColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const nodalHoriz = new THREE.Mesh(discGeo, nodalHorizMat)
    nodalHoriz.rotation.x = -Math.PI * 0.5
    nodalHoriz.visible = false

    const nodalVertMat = new THREE.MeshBasicMaterial({
      color: discColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const nodalVert = new THREE.Mesh(discGeo, nodalVertMat)
    nodalVert.rotation.y = Math.PI * 0.5
    nodalVert.visible = false

    cloudPivot.add(nodalHoriz, nodalVert)

    this.geometry = geometry
    this.pointsMaterial = pointsMaterial
    this.positionAttr = positionAttr
    this.colorAttr = colorAttr
    this.nodalHoriz = nodalHoriz
    this.nodalHorizMat = nodalHorizMat
    this.nodalVert = nodalVert
    this.nodalVertMat = nodalVertMat
    this.axisMat = axisMat
    this.nucleusMat = nucleusMat

    this.orbital = '1s'
    this.sliced = false
    this.morphProgress = 1
    this.sliceOscTime = 0
    this.applyMaterialBlending(context.theme)
    this.emitCurrentState()
  }

  public update(delta: number, elapsed: number): void {
    if (!this.container || !this.cloudPivot) return

    if (this.sliced) {
      // Gently sway around the front axis so the cut cross-section stays facing the classroom
      this.sliceOscTime += delta
      const desiredY = Math.sin(this.sliceOscTime * 0.55) * 0.42
      const wrapped = Math.atan2(
        Math.sin(this.cloudPivot.rotation.y),
        Math.cos(this.cloudPivot.rotation.y),
      )
      this.cloudPivot.rotation.y = wrapped + (desiredY - wrapped) * (1 - Math.exp(-delta * 6))
    } else {
      this.cloudPivot.rotation.y += delta * 0.24
    }
    this.container.rotation.z = Math.sin(elapsed * 0.2) * 0.04

    if (this.morphProgress < 1 && this.positionAttr && this.colorAttr) {
      this.morphProgress = Math.min(this.morphProgress + delta / MORPH_DURATION, 1)
      const eased = easeInOutCubic(this.morphProgress)
      const posArray = this.positionAttr.array as Float32Array
      const colArray = this.colorAttr.array as Float32Array

      for (let i = 0; i < posArray.length; i++) {
        const sp = this.startPositions[i] ?? 0
        const tp = this.targetPositions[i] ?? 0
        posArray[i] = sp + (tp - sp) * eased

        const sc = this.startColors[i] ?? 0
        const tc = this.targetColors[i] ?? 0
        colArray[i] = sc + (tc - sc) * eased
      }

      this.positionAttr.needsUpdate = true
      this.colorAttr.needsUpdate = true
    }

    const fadeStep = Math.min(delta * 8, 1)
    const maxDisc = this.theme === 'dark' ? 0.075 : 0.095
    if (this.nodalHorizMat && this.nodalHoriz) {
      const target = this.orbital === '2p' || this.orbital === '3d' ? maxDisc : 0
      this.nodalHorizMat.opacity += (target - this.nodalHorizMat.opacity) * fadeStep
      this.nodalHoriz.visible = this.nodalHorizMat.opacity > 0.004
    }
    if (this.nodalVertMat && this.nodalVert) {
      const target = this.orbital === '3d' ? maxDisc : 0
      this.nodalVertMat.opacity += (target - this.nodalVertMat.opacity) * fadeStep
      this.nodalVert.visible = this.nodalVertMat.opacity > 0.004
    }
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'primary') {
      const currentIdx = ORBITAL_CYCLE.indexOf(this.orbital)
      const next = ORBITAL_CYCLE[(currentIdx + 1) % ORBITAL_CYCLE.length]!
      this.setOrbital(next)
    } else if (action.type === 'quantum:setOrbital') {
      this.setOrbital(action.orbital)
    } else if (action.type === 'quantum:toggleSlice') {
      this.sliced = !this.sliced
      if (this.sliced) {
        this.sliceOscTime = 0
      }
      this.applySliceIndex()
      this.emitCurrentState()
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme
    this.applyMaterialBlending(theme)

    if (this.nucleusMat) {
      this.nucleusMat.color.setHex(theme === 'dark' ? 0xffffff : 0x0f172a)
    }
    const guideHex = theme === 'dark' ? 0xcbd5e1 : 0x334155
    if (this.nodalHorizMat) this.nodalHorizMat.color.setHex(guideHex)
    if (this.nodalVertMat) this.nodalVertMat.color.setHex(guideHex)
    if (this.axisMat) {
      this.axisMat.color.setHex(theme === 'dark' ? 0x94a3b8 : 0x334155)
      this.axisMat.opacity = theme === 'dark' ? 0.17 : 0.2
    }

    if (this.colorAttr) {
      const sample = getOrbitalSample(this.orbital)
      fillOrbitalColors(this.orbital, theme, sample.weights, this.targetColors)
      this.startColors.set(this.targetColors)
      ;(this.colorAttr.array as Float32Array).set(this.targetColors)
      this.colorAttr.needsUpdate = true
    }
  }

  public getAnnotations(): readonly SceneAnnotation[] {
    if (this.orbital === '1s') {
      return [
        {
          id: 'q-nucleus',
          worldPos: [0, 0, 0],
          label: 'Núcleo',
          detail: 'Densidade máxima',
          swatch: 'var(--text-primary)',
          offsetX: -68,
          offsetY: 60,
        },
        {
          id: 'q-1s',
          worldPos: [1.15, 1.0, 0],
          label: 'Nuvem |ψ₁₀₀|²',
          detail: 'Probabilidade · sem casca',
          swatch: 'var(--swatch-phase-pos)',
          offsetX: 56,
          offsetY: -46,
        },
      ]
    }

    if (this.orbital === '2s') {
      const items: SceneAnnotation[] = [
        {
          id: 'q-2s-in',
          worldPos: [0, 0, 0],
          label: 'Fase + (interna)',
          detail: 'Sinal da onda · não é carga',
          swatch: 'var(--swatch-phase-pos)',
          offsetX: -68,
          offsetY: -56,
        },
        {
          id: 'q-2s-out',
          worldPos: [1.55, 1.08, 0],
          label: 'Fase − (externa)',
          detail: 'r > 2a₀ · não é carga',
          swatch: 'var(--swatch-phase-neg)',
          offsetX: 56,
          offsetY: -44,
        },
      ]
      if (this.sliced) {
        items.push({
          id: 'q-2s-node',
          worldPos: [-0.68, 0.12, 0],
          label: 'Nó radial',
          detail: '|ψ₂₀₀|² = 0 (r = 2a₀)',
          swatch: 'var(--text-muted)',
          offsetX: -68,
          offsetY: 58,
        })
      }
      return items
    }

    if (this.orbital === '2p') {
      return [
        {
          id: 'q-2p-pos',
          worldPos: [0.42, 1.68, 0],
          label: 'Fase +',
          detail: 'Lóbulo · não é carga',
          swatch: 'var(--swatch-phase-pos)',
          offsetX: 62,
          offsetY: -40,
        },
        {
          id: 'q-2p-neg',
          worldPos: [0.42, -1.68, 0],
          label: 'Fase −',
          detail: 'Lóbulo · não é carga',
          swatch: 'var(--swatch-phase-neg)',
          offsetX: 62,
          offsetY: 40,
        },
        {
          id: 'q-2p-node',
          worldPos: [-1.95, 0, 0],
          label: 'Plano nodal',
          detail: 'Probabilidade nula',
          swatch: 'var(--text-muted)',
          offsetX: -54,
          offsetY: 44,
        },
      ]
    }

    const posLobe = new THREE.Vector3(1.5, 1.5, 0)
    const negLobe = new THREE.Vector3(-1.5, 1.5, 0)
    if (this.cloudPivot) {
      this.cloudPivot.localToWorld(posLobe)
      this.cloudPivot.localToWorld(negLobe)
    }

    return [
      {
        id: 'q-3d-pos',
        worldPos: [posLobe.x, posLobe.y, posLobe.z],
        label: 'Fase +',
        detail: 'Sinal da onda · não é carga',
        swatch: 'var(--swatch-phase-pos)',
        side: 'right',
        originOffset: [204, -122],
      },
      {
        id: 'q-3d-neg',
        worldPos: [negLobe.x, negLobe.y, negLobe.z],
        label: 'Fase −',
        detail: 'Sinal da onda · não é carga',
        swatch: 'var(--swatch-phase-neg)',
        side: 'left',
        originOffset: [-194, -44],
      },
      {
        id: 'q-3d-node',
        worldPos: [2.15, 0, 0],
        label: 'Planos nodais',
        detail: '2 nós planares',
        swatch: 'var(--text-muted)',
        side: 'right',
        originOffset: [198, 118],
      },
    ]
  }

  public dispose(): void {
    if (this.container) {
      disposeObjectTree(this.container)
      this.container = null
    }
    this.cloudPivot = null
    this.geometry = null
    this.pointsMaterial = null
    this.positionAttr = null
    this.colorAttr = null
    this.nodalHoriz = null
    this.nodalHorizMat = null
    this.nodalVert = null
    this.nodalVertMat = null
    this.axisMat = null
    this.nucleusMat = null
    this.emitState = null
  }

  private setOrbital(next: QuantumOrbital): void {
    if (next === this.orbital || !this.positionAttr || !this.colorAttr) return
    this.orbital = next

    this.startPositions.set(this.positionAttr.array as Float32Array)
    this.startColors.set(this.colorAttr.array as Float32Array)

    const sample = getOrbitalSample(next)
    this.targetPositions.set(sample.positions)
    fillOrbitalColors(next, this.theme, sample.weights, this.targetColors)

    this.morphProgress = 0
    if (this.sliced) {
      this.applySliceIndex()
    }
    this.emitCurrentState()
  }

  private applySliceIndex(): void {
    if (!this.geometry) return
    if (this.sliced) {
      const sample = getOrbitalSample(this.orbital)
      this.geometry.setIndex(new THREE.BufferAttribute(sample.sliceIndices, 1))
    } else {
      this.geometry.setIndex(null)
    }
  }

  private applyMaterialBlending(theme: ThemeMode): void {
    if (!this.pointsMaterial) return
    if (theme === 'dark') {
      this.pointsMaterial.blending = THREE.AdditiveBlending
      this.pointsMaterial.opacity = 0.58
      this.pointsMaterial.size = 0.14
    } else {
      this.pointsMaterial.blending = THREE.NormalBlending
      this.pointsMaterial.opacity = 0.45
      this.pointsMaterial.size = 0.126
    }
    this.pointsMaterial.needsUpdate = true
  }

  private emitCurrentState(): void {
    this.emitState?.({
      orbital: this.orbital,
      sliced: this.sliced,
    })
  }
}
