import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createCaloricHaloTexture, createCeramicBumpTexture } from '@/engine/textures'
import type {
  AtomicModel,
  CameraPreset,
  DaltonPhase,
  DaltonState,
  ModelAction,
  ModelMountContext,
  ThemeMode,
} from '@/engine/types'

type ElementKind = 'C' | 'O' | 'H'

interface AtomSpec {
  readonly kind: ElementKind
  readonly isolated: THREE.Vector3
  readonly reactants: THREE.Vector3
  readonly products: THREE.Vector3
  readonly arcOffset: THREE.Vector3
  readonly bobPhase: number
}

interface AtomEntry {
  readonly spec: AtomSpec
  readonly mesh: THREE.Mesh
  readonly halo: THREE.Sprite
  readonly baseHaloScale: number
  readonly startPos: THREE.Vector3
}

const ELEMENT_RADIUS: Readonly<Record<ElementKind, number>> = {
  C: 0.82,
  O: 0.68,
  H: 0.44,
}

const ELEMENT_STYLES: Readonly<
  Record<
    ThemeMode,
    {
      readonly atoms: Readonly<
        Record<ElementKind, { color: number; emissive: number; roughness: number }>
      >
      readonly caloricColor: number
      readonly caloricOpacity: number
    }
  >
> = {
  dark: {
    atoms: {
      C: { color: 0x3f4c61, emissive: 0x0b1120, roughness: 0.36 },
      O: { color: 0xef4444, emissive: 0x3b0a0a, roughness: 0.32 },
      H: { color: 0xf1f5f9, emissive: 0x1e293b, roughness: 0.28 },
    },
    caloricColor: 0xf59e0b,
    caloricOpacity: 0.56,
  },
  light: {
    atoms: {
      C: { color: 0x1e293b, emissive: 0x090d16, roughness: 0.42 },
      O: { color: 0xdc2626, emissive: 0x2a0808, roughness: 0.34 },
      H: { color: 0x0284c7, emissive: 0x082f49, roughness: 0.32 },
    },
    caloricColor: 0xd97706,
    caloricOpacity: 0.42,
  },
}

const TRANSITION_DURATION = 1.02
const NEXT_PHASE: Readonly<Record<DaltonPhase, DaltonPhase>> = {
  isolated: 'reactants',
  reactants: 'products',
  products: 'isolated',
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function buildAtomSpecs(): AtomSpec[] {
  const ch4Center = new THREE.Vector3(-2.25, 0.08, 0)
  const chDist = ELEMENT_RADIUS.C + ELEMENT_RADIUS.H - 0.14
  const invSqrt3 = 1 / Math.sqrt(3)
  const tetraDirs = [
    new THREE.Vector3(1, 1, 1),
    new THREE.Vector3(1, -1, -1),
    new THREE.Vector3(-1, 1, -1),
    new THREE.Vector3(-1, -1, 1),
  ]
  const ch4Hydrogens = tetraDirs.map((dir) =>
    dir.clone().multiplyScalar(invSqrt3 * chDist).add(ch4Center),
  )

  const ooHalf = (ELEMENT_RADIUS.O * 2 - 0.2) * 0.5
  const o2TopCenter = new THREE.Vector3(2.05, 1.25, 0.3)
  const o2TopAxis = new THREE.Vector3(0.92, 0.34, 0.18).normalize().multiplyScalar(ooHalf)
  const o2BottomCenter = new THREE.Vector3(2.42, -1.12, -0.3)
  const o2BottomAxis = new THREE.Vector3(0.88, -0.4, -0.25).normalize().multiplyScalar(ooHalf)

  const coDist = ELEMENT_RADIUS.C + ELEMENT_RADIUS.O - 0.18
  const co2Center = new THREE.Vector3(0, 1.15, 0)

  const ohDist = ELEMENT_RADIUS.O + ELEMENT_RADIUS.H - 0.14
  const halfAngle = THREE.MathUtils.degToRad(104.5 * 0.5)
  const hOffsetX = Math.sin(halfAngle) * ohDist
  const hOffsetY = -Math.cos(halfAngle) * ohDist
  const h2oLeftO = new THREE.Vector3(-2.15, -1.05, 0.26)
  const h2oRightO = new THREE.Vector3(2.15, -1.05, -0.26)

  return [
    {
      kind: 'C',
      isolated: new THREE.Vector3(0, 0.12, 0),
      reactants: ch4Center,
      products: co2Center,
      arcOffset: new THREE.Vector3(0, 0.65, 0.4),
      bobPhase: 0.2,
    },
    {
      kind: 'O',
      isolated: new THREE.Vector3(2.45, 0.9, 0.24),
      reactants: o2TopCenter.clone().sub(o2TopAxis),
      products: co2Center.clone().add(new THREE.Vector3(-coDist, 0, 0)),
      arcOffset: new THREE.Vector3(-0.3, 0.9, 0.68),
      bobPhase: 1.1,
    },
    {
      kind: 'O',
      isolated: new THREE.Vector3(3.92, 0.9, -0.24),
      reactants: o2TopCenter.clone().add(o2TopAxis),
      products: co2Center.clone().add(new THREE.Vector3(coDist, 0, 0)),
      arcOffset: new THREE.Vector3(0.35, 0.8, -0.52),
      bobPhase: 2.0,
    },
    {
      kind: 'O',
      isolated: new THREE.Vector3(2.45, -0.68, -0.24),
      reactants: o2BottomCenter.clone().sub(o2BottomAxis),
      products: h2oLeftO,
      arcOffset: new THREE.Vector3(-0.2, -0.88, 0.9),
      bobPhase: 2.9,
    },
    {
      kind: 'O',
      isolated: new THREE.Vector3(3.92, -0.68, 0.24),
      reactants: o2BottomCenter.clone().add(o2BottomAxis),
      products: h2oRightO,
      arcOffset: new THREE.Vector3(0.38, -0.62, -0.58),
      bobPhase: 3.7,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-3.65, 0.7, 0.18),
      reactants: ch4Hydrogens[0]!,
      products: h2oLeftO.clone().add(new THREE.Vector3(-hOffsetX, hOffsetY, 0.14)),
      arcOffset: new THREE.Vector3(-0.5, 0.58, 0.82),
      bobPhase: 4.3,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-2.5, 0.7, -0.18),
      reactants: ch4Hydrogens[1]!,
      products: h2oLeftO.clone().add(new THREE.Vector3(hOffsetX, hOffsetY, -0.14)),
      arcOffset: new THREE.Vector3(-0.2, -0.76, -0.62),
      bobPhase: 5.0,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-3.65, -0.46, -0.18),
      reactants: ch4Hydrogens[2]!,
      products: h2oRightO.clone().add(new THREE.Vector3(-hOffsetX, hOffsetY, -0.14)),
      arcOffset: new THREE.Vector3(0.15, -1.0, 0.85),
      bobPhase: 0.7,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-2.5, -0.46, 0.18),
      reactants: ch4Hydrogens[3]!,
      products: h2oRightO.clone().add(new THREE.Vector3(hOffsetX, hOffsetY, 0.14)),
      arcOffset: new THREE.Vector3(0.38, 0.72, -0.9),
      bobPhase: 1.6,
    },
  ]
}

/**
 * Dalton's model (1803-1808): 9 conserved rigid cores (1 C, 4 O, 4 H) rearranging
 * smoothly across isolated, CH4 + 2 O2, and CO2 + 2 H2O configurations, with an
 * on-demand caloric atmosphere halo (off by default) to contrast the textbook
 * billiard-ball simplification with Dalton's original heat-fluid diagrams.
 */
export class DaltonModel implements AtomicModel<'dalton'> {
  public readonly id = 'dalton' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 0.55, 11.4],
    target: [0, 0, 0],
  }
  public readonly minDistance = 4.6
  public readonly maxDistance = 21

  private assembly: THREE.Group | null = null
  private materials: Record<ElementKind, THREE.MeshStandardMaterial> | null = null
  private caloricMat: THREE.SpriteMaterial | null = null
  private entries: AtomEntry[] = []
  private emitState: ((state: DaltonState) => void) | null = null

  private theme: ThemeMode = 'dark'
  private phase: DaltonPhase = 'isolated'
  private showCaloric = false
  private caloricBlend = 0
  private transitionProgress = 1
  private readonly tempTarget = new THREE.Vector3()
  private readonly tempCurrent = new THREE.Vector3()

  public mount(root: THREE.Group, context: ModelMountContext<'dalton'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const assembly = new THREE.Group()
    this.assembly = assembly
    root.add(assembly)

    const bumpTexture = createCeramicBumpTexture(1808, 128)
    const caloricTexture = createCaloricHaloTexture(256)
    const style = ELEMENT_STYLES[context.theme]

    const materials: Record<ElementKind, THREE.MeshStandardMaterial> = {
      C: new THREE.MeshStandardMaterial({
        color: style.atoms.C.color,
        emissive: style.atoms.C.emissive,
        roughness: style.atoms.C.roughness,
        metalness: 0.12,
        bumpMap: bumpTexture,
        bumpScale: 0.02,
      }),
      O: new THREE.MeshStandardMaterial({
        color: style.atoms.O.color,
        emissive: style.atoms.O.emissive,
        roughness: style.atoms.O.roughness,
        metalness: 0.08,
        bumpMap: bumpTexture,
        bumpScale: 0.015,
      }),
      H: new THREE.MeshStandardMaterial({
        color: style.atoms.H.color,
        emissive: style.atoms.H.emissive,
        roughness: style.atoms.H.roughness,
        metalness: 0.06,
        bumpMap: bumpTexture,
        bumpScale: 0.012,
      }),
    }
    this.materials = materials

    const caloricMat = new THREE.SpriteMaterial({
      map: caloricTexture,
      color: style.caloricColor,
      transparent: true,
      opacity: 0,
      blending: context.theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    })
    this.caloricMat = caloricMat

    const geometries: Record<ElementKind, THREE.SphereGeometry> = {
      C: new THREE.SphereGeometry(ELEMENT_RADIUS.C, 40, 32),
      O: new THREE.SphereGeometry(ELEMENT_RADIUS.O, 36, 28),
      H: new THREE.SphereGeometry(ELEMENT_RADIUS.H, 32, 24),
    }

    const specs = buildAtomSpecs()
    this.entries = specs.map((spec) => {
      const mesh = new THREE.Mesh(geometries[spec.kind], materials[spec.kind])
      mesh.position.copy(spec.isolated)
      mesh.renderOrder = 2

      const baseHaloScale = ELEMENT_RADIUS[spec.kind] * 3.85
      const halo = new THREE.Sprite(caloricMat)
      halo.scale.set(baseHaloScale, baseHaloScale, 1)
      halo.visible = false
      halo.renderOrder = 1
      mesh.add(halo)

      assembly.add(mesh)
      return {
        spec,
        mesh,
        halo,
        baseHaloScale,
        startPos: spec.isolated.clone(),
      }
    })

    this.phase = 'isolated'
    this.showCaloric = false
    this.caloricBlend = 0
    this.transitionProgress = 1
    this.emitCurrentState()
  }

  public update(delta: number, elapsed: number): void {
    if (!this.assembly) return

    if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(
        this.transitionProgress + delta / TRANSITION_DURATION,
        1,
      )
    }

    const caloricTarget = this.showCaloric ? 1 : 0
    const caloricDiff = caloricTarget - this.caloricBlend
    if (Math.abs(caloricDiff) > 0.002) {
      this.caloricBlend += caloricDiff * (1 - Math.exp(-delta * 8.5))
    } else {
      this.caloricBlend = caloricTarget
    }

    const haloVisible = this.caloricBlend > 0.01
    if (this.caloricMat) {
      const maxOpacity = ELEMENT_STYLES[this.theme].caloricOpacity
      this.caloricMat.opacity = this.caloricBlend * maxOpacity
    }

    const eased = easeInOutCubic(this.transitionProgress)
    const arcStrength = Math.sin(this.transitionProgress * Math.PI)
    const bobAmplitude = this.phase === 'isolated' ? 0.08 : 0.042
    const phaseHaloFactor = this.phase === 'isolated' ? 1.05 : 0.88

    for (const entry of this.entries) {
      this.tempTarget.copy(entry.spec[this.phase])
      this.tempCurrent
        .lerpVectors(entry.startPos, this.tempTarget, eased)
        .addScaledVector(entry.spec.arcOffset, arcStrength)

      this.tempCurrent.y += Math.sin(elapsed * 1.32 + entry.spec.bobPhase) * bobAmplitude
      entry.mesh.position.copy(this.tempCurrent)

      entry.halo.visible = haloVisible
      if (haloVisible) {
        const pulse = 1 + Math.sin(elapsed * 1.9 + entry.spec.bobPhase) * 0.045
        const size = entry.baseHaloScale * phaseHaloFactor * (0.68 + 0.32 * this.caloricBlend) * pulse
        entry.halo.scale.set(size, size, 1)
      }
    }

    this.assembly.rotation.y = Math.sin(elapsed * 0.28) * 0.26
    this.assembly.rotation.x = Math.cos(elapsed * 0.2) * 0.06
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'primary') {
      this.setPhase(NEXT_PHASE[this.phase])
    } else if (action.type === 'dalton:setPhase') {
      this.setPhase(action.phase)
    } else if (action.type === 'dalton:toggleCaloric') {
      this.showCaloric = !this.showCaloric
      this.emitCurrentState()
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme
    const style = ELEMENT_STYLES[theme]
    if (this.materials) {
      for (const kind of ['C', 'O', 'H'] as const) {
        const mat = this.materials[kind]
        const atomStyle = style.atoms[kind]
        mat.color.setHex(atomStyle.color)
        mat.emissive.setHex(atomStyle.emissive)
        mat.roughness = atomStyle.roughness
      }
    }
    if (this.caloricMat) {
      this.caloricMat.color.setHex(style.caloricColor)
      this.caloricMat.blending =
        theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
      this.caloricMat.needsUpdate = true
    }
  }

  public dispose(): void {
    if (this.assembly) {
      disposeObjectTree(this.assembly)
      this.assembly = null
    }
    this.materials = null
    this.caloricMat = null
    this.entries = []
    this.emitState = null
  }

  private setPhase(next: DaltonPhase): void {
    if (next === this.phase) return
    for (const entry of this.entries) {
      entry.startPos.copy(entry.mesh.position)
    }
    this.phase = next
    this.transitionProgress = 0
    this.emitCurrentState()
  }

  private emitCurrentState(): void {
    this.emitState?.({
      phase: this.phase,
      showCaloric: this.showCaloric,
    })
  }
}
