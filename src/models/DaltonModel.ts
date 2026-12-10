import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import {
  createVolumetricFluidMaterial,
  setVolumetricFluidColors,
  type VolumetricFluidUniforms,
} from '@/engine/fluidShader'
import { createCeramicBumpTexture } from '@/engine/textures'
import type {
  AtomicModel,
  CameraPreset,
  DaltonPhase,
  DaltonState,
  ModelAction,
  ModelMountContext,
  SceneAnnotation,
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
  readonly fluidBack: THREE.Mesh
  readonly fluidFront: THREE.Mesh
  readonly fluidBackMat: THREE.ShaderMaterial
  readonly fluidFrontMat: THREE.ShaderMaterial
  readonly startPos: THREE.Vector3
}

const ELEMENT_RADIUS: Readonly<Record<ElementKind, number>> = {
  C: 0.82,
  O: 0.68,
  H: 0.44,
}

/**
 * Visually legible caloric-envelope proportions inspired by Dalton (1808/1810):
 * Dalton defined a gas particle's effective size as nucleus + repulsive atmosphere
 * of heat (varying by heat affinity and state, not scaling strictly with core mass):
 * solid carbon keeps a tight rim, oxygen a moderate envelope (d ≈ 0.794 vs. H),
 * and lighter hydrogen the broadest envelope relative to its core (d = 1.000).
 */
const FLUID_RADIUS_MULTIPLIER: Readonly<Record<ElementKind, number>> = {
  C: 1.22,
  O: 1.42,
  H: 1.8,
}

/**
 * Dalton assigned no intrinsic color to caloric ("an elastic fluid of great subtilty"),
 * so the envelope uses a muted, translucent warm mist tint rather than fiery orange.
 */
const ELEMENT_STYLES: Readonly<
  Record<
    ThemeMode,
    {
      readonly atoms: Readonly<
        Record<ElementKind, { color: number; emissive: number; roughness: number }>
      >
      readonly fluidCore: number
      readonly fluidMid: number
      readonly fluidRim: number
      readonly fluidFrontOpacity: number
      readonly fluidBackOpacity: number
    }
  >
> = {
  dark: {
    atoms: {
      C: { color: 0x3f4c61, emissive: 0x0b1120, roughness: 0.36 },
      O: { color: 0xef4444, emissive: 0x3b0a0a, roughness: 0.32 },
      H: { color: 0xf1f5f9, emissive: 0x1e293b, roughness: 0.28 },
    },
    fluidCore: 0xb07c4f,
    fluidMid: 0xe6c8a2,
    fluidRim: 0xfaf1e2,
    fluidFrontOpacity: 0.28,
    fluidBackOpacity: 0.2,
  },
  light: {
    atoms: {
      C: { color: 0x1e293b, emissive: 0x090d16, roughness: 0.42 },
      O: { color: 0xdc2626, emissive: 0x2a0808, roughness: 0.34 },
      H: { color: 0x0284c7, emissive: 0x082f49, roughness: 0.32 },
    },
    fluidCore: 0x7c5838,
    fluidMid: 0xb58a5e,
    fluidRim: 0xdcc09f,
    fluidFrontOpacity: 0.23,
    fluidBackOpacity: 0.15,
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
      isolated: new THREE.Vector3(-3.82, 0.8, 0.18),
      reactants: ch4Hydrogens[0]!,
      products: h2oLeftO.clone().add(new THREE.Vector3(-hOffsetX, hOffsetY, 0.14)),
      arcOffset: new THREE.Vector3(-0.5, 0.58, 0.82),
      bobPhase: 4.3,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-2.38, 0.8, -0.18),
      reactants: ch4Hydrogens[1]!,
      products: h2oLeftO.clone().add(new THREE.Vector3(hOffsetX, hOffsetY, -0.14)),
      arcOffset: new THREE.Vector3(-0.2, -0.76, -0.62),
      bobPhase: 5.0,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-3.82, -0.56, -0.18),
      reactants: ch4Hydrogens[2]!,
      products: h2oRightO.clone().add(new THREE.Vector3(-hOffsetX, hOffsetY, -0.14)),
      arcOffset: new THREE.Vector3(0.15, -1.0, 0.85),
      bobPhase: 0.7,
    },
    {
      kind: 'H',
      isolated: new THREE.Vector3(-2.38, -0.56, 0.18),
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
 * on-demand, subtly tinted 3D elastic caloric fluid envelope (off by default).
 */
export class DaltonModel implements AtomicModel<'dalton'> {
  public readonly id = 'dalton' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 0.55, 11.1],
    target: [0, 0, 0],
  }
  public readonly minDistance = 4.6
  public readonly maxDistance = 21

  private assembly: THREE.Group | null = null
  private materials: Record<ElementKind, THREE.MeshStandardMaterial> | null = null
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

    const geometries: Record<ElementKind, THREE.SphereGeometry> = {
      C: new THREE.SphereGeometry(ELEMENT_RADIUS.C, 40, 32),
      O: new THREE.SphereGeometry(ELEMENT_RADIUS.O, 36, 28),
      H: new THREE.SphereGeometry(ELEMENT_RADIUS.H, 32, 24),
    }

    const fluidGeometries: Record<ElementKind, THREE.SphereGeometry> = {
      C: new THREE.SphereGeometry(ELEMENT_RADIUS.C * FLUID_RADIUS_MULTIPLIER.C, 36, 26),
      O: new THREE.SphereGeometry(ELEMENT_RADIUS.O * FLUID_RADIUS_MULTIPLIER.O, 32, 24),
      H: new THREE.SphereGeometry(ELEMENT_RADIUS.H * FLUID_RADIUS_MULTIPLIER.H, 28, 20),
    }

    const specs = buildAtomSpecs()
    this.entries = specs.map((spec) => {
      const mesh = new THREE.Mesh(geometries[spec.kind], materials[spec.kind])
      mesh.position.copy(spec.isolated)
      mesh.renderOrder = 2

      const radius = ELEMENT_RADIUS[spec.kind]
      const shellThickness = radius * (FLUID_RADIUS_MULTIPLIER[spec.kind] - 1)
      const fluidGeo = fluidGeometries[spec.kind]
      const fluidBaseOptions = {
        phase: spec.bobPhase * 1.9,
        displace: shellThickness * 0.13,
        coreHex: style.fluidCore,
        midHex: style.fluidMid,
        rimHex: style.fluidRim,
        opacity: 0,
        freq: 3.05,
        speed: 0.85,
        edgeSoftness: 0.28,
        thicknessPower: 1.45,
        meniscusStrength: 0.44,
      }

      const fluidBackMat = createVolumetricFluidMaterial({
        ...fluidBaseOptions,
        side: THREE.BackSide,
      })
      const fluidFrontMat = createVolumetricFluidMaterial({
        ...fluidBaseOptions,
        side: THREE.FrontSide,
      })

      const fluidBack = new THREE.Mesh(fluidGeo, fluidBackMat)
      fluidBack.visible = false
      fluidBack.renderOrder = 1
      mesh.add(fluidBack)

      const fluidFront = new THREE.Mesh(fluidGeo, fluidFrontMat)
      fluidFront.visible = false
      fluidFront.renderOrder = 3
      mesh.add(fluidFront)

      assembly.add(mesh)
      return {
        spec,
        mesh,
        fluidBack,
        fluidFront,
        fluidBackMat,
        fluidFrontMat,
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
      this.caloricBlend += caloricDiff * (1 - Math.exp(-delta * 7.8))
    } else {
      this.caloricBlend = caloricTarget
    }

    const fluidVisible = this.caloricBlend > 0.01
    const style = ELEMENT_STYLES[this.theme]
    const eased = easeInOutCubic(this.transitionProgress)
    const arcStrength = Math.sin(this.transitionProgress * Math.PI)
    const bobAmplitude = this.phase === 'isolated' ? 0.08 : 0.042
    const phaseFluidFactor = this.phase === 'isolated' ? 1.0 : 0.91
    const fluidScale = phaseFluidFactor * (0.66 + 0.34 * this.caloricBlend)

    for (const entry of this.entries) {
      this.tempTarget.copy(entry.spec[this.phase])
      this.tempCurrent
        .lerpVectors(entry.startPos, this.tempTarget, eased)
        .addScaledVector(entry.spec.arcOffset, arcStrength)

      this.tempCurrent.y += Math.sin(elapsed * 1.32 + entry.spec.bobPhase) * bobAmplitude
      entry.mesh.position.copy(this.tempCurrent)

      entry.fluidBack.visible = fluidVisible
      entry.fluidFront.visible = fluidVisible
      if (fluidVisible) {
        const backUniforms = entry.fluidBackMat.uniforms as VolumetricFluidUniforms
        const frontUniforms = entry.fluidFrontMat.uniforms as VolumetricFluidUniforms
        backUniforms.uTime.value = elapsed
        frontUniforms.uTime.value = elapsed
        backUniforms.uOpacity.value = this.caloricBlend * style.fluidBackOpacity
        frontUniforms.uOpacity.value = this.caloricBlend * style.fluidFrontOpacity

        entry.fluidBack.scale.setScalar(fluidScale)
        entry.fluidFront.scale.setScalar(fluidScale)
        const spin = elapsed * 0.18 + entry.spec.bobPhase
        entry.fluidBack.rotation.y = spin
        entry.fluidFront.rotation.y = spin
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
    for (const entry of this.entries) {
      setVolumetricFluidColors(entry.fluidBackMat, style.fluidCore, style.fluidMid, style.fluidRim)
      setVolumetricFluidColors(entry.fluidFrontMat, style.fluidCore, style.fluidMid, style.fluidRim)
    }
  }

  public getAnnotations(): readonly SceneAnnotation[] {
    const items: SceneAnnotation[] = []
    const carbon = this.entries[0]
    const oxygen = this.entries[2]
    const hydrogen = this.entries[5]
    const world = this.tempCurrent
    const rest = this.tempTarget

    if (carbon) {
      carbon.mesh.getWorldPosition(world)
      rest.copy(carbon.spec[this.phase])
      const carbonSide = this.phase === 'reactants' ? 'left' : 'right'
      items.push({
        id: 'dalton-c',
        worldPos: [world.x, world.y, world.z],
        cardWorldPos: [rest.x, rest.y, rest.z],
        side: carbonSide,
        label: 'Carbono (C)',
        detail: '1× · massa 12 u',
        swatch: 'var(--swatch-carbon)',
        offsetX: carbonSide === 'left' ? -62 : 52,
        offsetY: this.phase === 'products' ? -72 : -76,
      })

      if (this.showCaloric && this.caloricBlend > 0.2) {
        const fluidRadius =
          ELEMENT_RADIUS.C * FLUID_RADIUS_MULTIPLIER.C * (this.phase === 'isolated' ? 0.94 : 0.86)
        items.push({
          id: 'dalton-caloric',
          worldPos: [world.x + fluidRadius * 0.72, world.y - fluidRadius * 0.62, world.z],
          cardWorldPos: [rest.x + fluidRadius * 0.72, rest.y - fluidRadius * 0.62, rest.z],
          side: 'right',
          label: 'Calórico',
          detail: 'Fluido sutil (1808)',
          swatch: 'var(--accent)',
          offsetX: 54,
          offsetY: 46,
        })
      }
    }

    if (oxygen) {
      oxygen.mesh.getWorldPosition(world)
      rest.copy(oxygen.spec[this.phase])
      items.push({
        id: 'dalton-o',
        worldPos: [world.x, world.y, world.z],
        cardWorldPos: [rest.x, rest.y, rest.z],
        side: 'right',
        label: 'Oxigênio (O)',
        detail: '4× · massa 16 u',
        swatch: 'var(--swatch-oxygen)',
        offsetX: 52,
        offsetY: -54,
      })
    }

    if (hydrogen) {
      hydrogen.mesh.getWorldPosition(world)
      rest.copy(hydrogen.spec[this.phase])
      items.push({
        id: 'dalton-h',
        worldPos: [world.x, world.y, world.z],
        cardWorldPos: [rest.x, rest.y, rest.z],
        side: 'left',
        label: 'Hidrogênio (H)',
        detail: '4× · massa 1 u',
        swatch: 'var(--swatch-hydrogen)',
        offsetX: -54,
        offsetY: this.phase === 'products' ? 48 : -54,
      })
    }

    return items
  }

  public dispose(): void {
    if (this.assembly) {
      disposeObjectTree(this.assembly)
      this.assembly = null
    }
    this.materials = null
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
