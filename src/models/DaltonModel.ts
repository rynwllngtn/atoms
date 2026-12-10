import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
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

interface CaloricUniforms {
  [uniform: string]: THREE.IUniform<unknown>
  readonly uTime: THREE.IUniform<number>
  readonly uPhase: THREE.IUniform<number>
  readonly uDisplace: THREE.IUniform<number>
  readonly uOpacity: THREE.IUniform<number>
  readonly uColorCore: THREE.IUniform<THREE.Color>
  readonly uColorMid: THREE.IUniform<THREE.Color>
  readonly uColorRim: THREE.IUniform<THREE.Color>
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

const FLUID_RADIUS_MULTIPLIER = 1.94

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
    fluidCore: 0xc2410c,
    fluidMid: 0xf59e0b,
    fluidRim: 0xfde68a,
    fluidFrontOpacity: 0.48,
    fluidBackOpacity: 0.34,
  },
  light: {
    atoms: {
      C: { color: 0x1e293b, emissive: 0x090d16, roughness: 0.42 },
      O: { color: 0xdc2626, emissive: 0x2a0808, roughness: 0.34 },
      H: { color: 0x0284c7, emissive: 0x082f49, roughness: 0.32 },
    },
    fluidCore: 0x9a3412,
    fluidMid: 0xd97706,
    fluidRim: 0xf59e0b,
    fluidFrontOpacity: 0.34,
    fluidBackOpacity: 0.24,
  },
}

const CALORIC_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uDisplace;

  varying vec3 vObjDir;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vWave;

  float gyroid(vec3 p) {
    return dot(sin(p), cos(p.yzx));
  }

  void main() {
    vec3 dir = normalize(position);
    vec3 flowA = dir * 2.35 + vec3(uTime * 0.42, -uTime * 0.32, uTime * 0.26) + uPhase;
    vec3 flowB = dir * 4.15 - vec3(uTime * 0.54, uTime * 0.37, -uTime * 0.22) + uPhase * 1.73;
    float wave = gyroid(flowA) * 0.64 + gyroid(flowB) * 0.36;

    vec3 displaced = position + normal * (wave * uDisplace);
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);

    vObjDir = dir;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    vWave = wave;

    gl_Position = projectionMatrix * mvPos;
  }
`

const CALORIC_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec3 uColorCore;
  uniform vec3 uColorMid;
  uniform vec3 uColorRim;

  varying vec3 vObjDir;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vWave;

  float gyroid(vec3 p) {
    return dot(sin(p), cos(p.yzx));
  }

  void main() {
    vec3 dir = normalize(vObjDir);
    float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);

    // Domain-warped 3D convection eddies evoking Dalton's continuous elastic caloric fluid
    vec3 p = dir * 2.85 + vec3(uTime * 0.34, -uTime * 0.48, uTime * 0.22) + uPhase;
    vec3 warp = vec3(
      gyroid(p + vec3(1.3, 0.0, 0.7)),
      gyroid(p + vec3(-0.6, 2.1, -0.9)),
      gyroid(p + vec3(0.4, -1.5, 1.8))
    );
    float f1 = gyroid(p + warp * 0.5) * 0.5 + 0.5;
    float f2 = gyroid(dir * 5.6 - warp * 0.6 - vec3(0.0, uTime * 0.64, uTime * 0.28) + uPhase) * 0.5 + 0.5;
    float swirl = clamp(f1 * 0.64 + f2 * 0.36, 0.0, 1.0);
    float current = smoothstep(0.24, 0.84, swirl);

    // Denser hugging the solid core (high ndotv), tapering softly with an organic liquid edge
    float thickness = pow(ndotv, 1.28);
    float edgeBand = smoothstep(0.03, 0.3, ndotv) * (1.0 - smoothstep(0.3, 0.72, ndotv));
    float meniscus = edgeBand * (0.34 + 0.66 * current);
    float crest = smoothstep(-0.65, 0.95, vWave) * 0.38 + current * 0.62;

    vec3 color = mix(uColorCore, uColorMid, clamp(thickness * 0.48 + current * 0.58, 0.0, 1.0));
    color = mix(color, uColorRim, clamp(edgeBand * 0.58 + crest * 0.3, 0.0, 1.0));

    float silhouette = smoothstep(0.0, 0.2, ndotv + vWave * 0.065);
    float density = (thickness * (0.36 + 0.64 * current) + meniscus * 0.52) * silhouette;
    float alpha = clamp(density * uOpacity, 0.0, 0.78);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
  }
`

function createCaloricMaterial(
  theme: ThemeMode,
  side: THREE.Side,
  phase: number,
  radius: number,
): THREE.ShaderMaterial {
  const style = ELEMENT_STYLES[theme]
  const uniforms: CaloricUniforms = {
    uTime: { value: 0 },
    uPhase: { value: phase },
    uDisplace: { value: radius * 0.1 },
    uOpacity: { value: 0 },
    uColorCore: { value: new THREE.Color(style.fluidCore) },
    uColorMid: { value: new THREE.Color(style.fluidMid) },
    uColorRim: { value: new THREE.Color(style.fluidRim) },
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CALORIC_VERTEX_SHADER,
    fragmentShader: CALORIC_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side,
  })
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
 * on-demand 3D animated shader envelope portraying Dalton's elastic caloric fluid.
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
      C: new THREE.SphereGeometry(ELEMENT_RADIUS.C * FLUID_RADIUS_MULTIPLIER, 36, 26),
      O: new THREE.SphereGeometry(ELEMENT_RADIUS.O * FLUID_RADIUS_MULTIPLIER, 32, 24),
      H: new THREE.SphereGeometry(ELEMENT_RADIUS.H * FLUID_RADIUS_MULTIPLIER, 28, 20),
    }

    const specs = buildAtomSpecs()
    this.entries = specs.map((spec) => {
      const mesh = new THREE.Mesh(geometries[spec.kind], materials[spec.kind])
      mesh.position.copy(spec.isolated)
      mesh.renderOrder = 2

      const radius = ELEMENT_RADIUS[spec.kind]
      const fluidGeo = fluidGeometries[spec.kind]
      const fluidBackMat = createCaloricMaterial(
        context.theme,
        THREE.BackSide,
        spec.bobPhase * 1.9,
        radius,
      )
      const fluidFrontMat = createCaloricMaterial(
        context.theme,
        THREE.FrontSide,
        spec.bobPhase * 1.9,
        radius,
      )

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
    const phaseFluidFactor = this.phase === 'isolated' ? 1.04 : 0.88
    const fluidScale = phaseFluidFactor * (0.56 + 0.44 * this.caloricBlend)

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
        const backUniforms = entry.fluidBackMat.uniforms as CaloricUniforms
        const frontUniforms = entry.fluidFrontMat.uniforms as CaloricUniforms
        backUniforms.uTime.value = elapsed
        frontUniforms.uTime.value = elapsed
        backUniforms.uOpacity.value = this.caloricBlend * style.fluidBackOpacity
        frontUniforms.uOpacity.value = this.caloricBlend * style.fluidFrontOpacity

        entry.fluidBack.scale.setScalar(fluidScale)
        entry.fluidFront.scale.setScalar(fluidScale)
        const spin = elapsed * 0.22 + entry.spec.bobPhase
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
      for (const mat of [entry.fluidBackMat, entry.fluidFrontMat]) {
        const uniforms = mat.uniforms as CaloricUniforms
        uniforms.uColorCore.value.setHex(style.fluidCore)
        uniforms.uColorMid.value.setHex(style.fluidMid)
        uniforms.uColorRim.value.setHex(style.fluidRim)
      }
    }
  }

  public getAnnotations(): readonly SceneAnnotation[] {
    const items: SceneAnnotation[] = []
    const carbon = this.entries[0]
    const oxygen = this.entries[2]
    const hydrogen = this.entries[5]
    const world = this.tempCurrent

    if (carbon) {
      carbon.mesh.getWorldPosition(world)
      items.push({
        id: 'dalton-c',
        worldPos: [world.x, world.y, world.z],
        label: 'Carbono (C)',
        detail: '1× · massa 12 u',
        swatch: 'var(--swatch-carbon)',
        offsetX: this.phase === 'reactants' ? -62 : 52,
        offsetY: this.phase === 'products' ? -72 : -76,
      })

      if (this.showCaloric && this.caloricBlend > 0.2) {
        const fluidRadius =
          ELEMENT_RADIUS.C * FLUID_RADIUS_MULTIPLIER * (this.phase === 'isolated' ? 0.94 : 0.8)
        items.push({
          id: 'dalton-caloric',
          worldPos: [world.x + fluidRadius * 0.7, world.y - fluidRadius * 0.62, world.z],
          label: 'Calórico',
          detail: 'Fluido elástico (1808)',
          swatch: 'var(--accent)',
          offsetX: 54,
          offsetY: 46,
        })
      }
    }

    if (oxygen) {
      oxygen.mesh.getWorldPosition(world)
      items.push({
        id: 'dalton-o',
        worldPos: [world.x, world.y, world.z],
        label: 'Oxigênio (O)',
        detail: '4× · massa 16 u',
        swatch: 'var(--swatch-oxygen)',
        offsetX: 52,
        offsetY: -54,
      })
    }

    if (hydrogen) {
      hydrogen.mesh.getWorldPosition(world)
      items.push({
        id: 'dalton-h',
        worldPos: [world.x, world.y, world.z],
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
