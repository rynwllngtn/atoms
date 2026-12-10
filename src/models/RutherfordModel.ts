import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createRadialGlowTexture } from '@/engine/textures'
import {
  createWavePacketGeometry,
  createWavePacketMaterial,
  type WavePacketUniforms,
} from '@/engine/wavePacket'
import type {
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelMountContext,
  RutherfordCollapsePhase,
  RutherfordState,
  SceneAnnotation,
  ThemeMode,
} from '@/engine/types'

interface SpiralTrail {
  readonly mesh: THREE.Mesh
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.ShaderMaterial
  readonly positions: Float32Array
  readonly colors: Float32Array
  readonly alphas: Float32Array
  readonly sampleX: Float32Array
  readonly sampleY: Float32Array
  readonly sampleR: Float32Array
  readonly sampleG: Float32Array
  readonly sampleB: Float32Array
  count: number
}

interface OrbitEntry {
  readonly group: THREE.Group
  readonly torus: THREE.Mesh
  readonly radius: number
  readonly electron: THREE.Mesh
  readonly trail: SpiralTrail
  readonly speed: number
  angle: number
  readonly initialAngle: number
}

interface ScaleWaveRing {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  readonly phaseOffset: number
}

interface RadiationWavelet {
  readonly mesh: THREE.Mesh
  readonly material: THREE.ShaderMaterial
  readonly origin: THREE.Vector3
  readonly direction: THREE.Vector3
  age: number
  readonly lifetime: number
  readonly speed: number
}

const MAX_LOG_SCALE = 5 // 10^5 = 100,000x
const MAX_MAGNIFICATION = 100_000
const BASE_ATOM_RADIUS = 2.48
const SWEEP_RATE_PER_SECOND = 1.04
const COLLAPSE_ZOOM_RETURN_RATE = 7.5
const COLLAPSE_DURATION_SECONDS = 2.7
const COLLAPSE_TRAIL_CAPACITY = 54
const RADIATION_INTERVAL_SECONDS = 0.145
const IMPACT_FLASH_DURATION = 0.62
const WAVELET_CYCLES = 3.6
const UNIT_X = new THREE.Vector3(1, 0, 0)

const TRAIL_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const TRAIL_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.004) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`

const ORBIT_SPECS: readonly {
  readonly radius: number
  readonly rotX: number
  readonly rotY: number
  readonly rotZ: number
  readonly speed: number
  readonly initialAngle: number
}[] = [
  { radius: BASE_ATOM_RADIUS, rotX: 1.04, rotY: 0.14, rotZ: 0.28, speed: 1.95, initialAngle: 0.4 },
  { radius: BASE_ATOM_RADIUS * 0.94, rotX: -0.94, rotY: 0.72, rotZ: -0.44, speed: 2.25, initialAngle: 2.5 },
  { radius: BASE_ATOM_RADIUS * 0.89, rotX: 0.44, rotY: -1.06, rotZ: 1.14, speed: 1.74, initialAngle: 4.6 },
]

const THEME_STYLES: Readonly<
  Record<
    ThemeMode,
    {
      readonly orbitColor: number
      readonly orbitOpacity: number
      readonly electronCore: number
      readonly electronGlow: number
      readonly electronGlowOpacity: number
      readonly pinCore: number
      readonly pinInnerGlow: number
      readonly pinOuterGlow: number
      readonly pinInnerOpacity: number
      readonly pinOuterOpacity: number
      readonly nucleusPrimary: number
      readonly nucleusSecondary: number
      readonly nucleusEmissive: number
      readonly nucleusGlowOpacity: number
      readonly waveColor: number
    }
  >
> = {
  dark: {
    orbitColor: 0x38bdf8,
    orbitOpacity: 0.48,
    electronCore: 0xe0f2fe,
    electronGlow: 0x38bdf8,
    electronGlowOpacity: 0.56,
    pinCore: 0xfff7ed,
    pinInnerGlow: 0xf97316,
    pinOuterGlow: 0xfb923c,
    pinInnerOpacity: 0.62,
    pinOuterOpacity: 0.2,
    nucleusPrimary: 0xf97316,
    nucleusSecondary: 0xfb923c,
    nucleusEmissive: 0x7c2d12,
    nucleusGlowOpacity: 0.28,
    waveColor: 0x475569,
  },
  light: {
    orbitColor: 0x0284c7,
    orbitOpacity: 0.44,
    electronCore: 0x0369a1,
    electronGlow: 0x0284c7,
    electronGlowOpacity: 0.36,
    pinCore: 0xc2410c,
    pinInnerGlow: 0xea580c,
    pinOuterGlow: 0xf97316,
    pinInnerOpacity: 0.44,
    pinOuterOpacity: 0.16,
    nucleusPrimary: 0xea580c,
    nucleusSecondary: 0xc2410c,
    nucleusEmissive: 0x431407,
    nucleusGlowOpacity: 0.16,
    waveColor: 0x64748b,
  },
}

function createSpiralTrail(darkTheme: boolean): SpiralTrail {
  const vertexCount = COLLAPSE_TRAIL_CAPACITY * 2
  const positions = new Float32Array(vertexCount * 3)
  const colors = new Float32Array(vertexCount * 3)
  const alphas = new Float32Array(vertexCount)

  const indices = new Uint16Array((COLLAPSE_TRAIL_CAPACITY - 1) * 6)
  for (let i = 0; i < COLLAPSE_TRAIL_CAPACITY - 1; i++) {
    const base = i * 2
    const offset = i * 6
    indices[offset] = base
    indices[offset + 1] = base + 1
    indices[offset + 2] = base + 2
    indices[offset + 3] = base + 1
    indices[offset + 4] = base + 3
    indices[offset + 5] = base + 2
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.setDrawRange(0, 0)

  const material = new THREE.ShaderMaterial({
    vertexShader: TRAIL_VERTEX_SHADER,
    fragmentShader: TRAIL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
  })

  const mesh = new THREE.Mesh(geometry, material)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 2

  return {
    mesh,
    geometry,
    material,
    positions,
    colors,
    alphas,
    sampleX: new Float32Array(COLLAPSE_TRAIL_CAPACITY),
    sampleY: new Float32Array(COLLAPSE_TRAIL_CAPACITY),
    sampleR: new Float32Array(COLLAPSE_TRAIL_CAPACITY),
    sampleG: new Float32Array(COLLAPSE_TRAIL_CAPACITY),
    sampleB: new Float32Array(COLLAPSE_TRAIL_CAPACITY),
    count: 0,
  }
}

function pushTrailSample(
  trail: SpiralTrail,
  x: number,
  y: number,
  color: THREE.Color,
  maxAlpha: number,
): void {
  if (trail.count < COLLAPSE_TRAIL_CAPACITY) {
    const idx = trail.count
    trail.sampleX[idx] = x
    trail.sampleY[idx] = y
    trail.sampleR[idx] = color.r
    trail.sampleG[idx] = color.g
    trail.sampleB[idx] = color.b
    trail.count += 1
  } else {
    trail.sampleX.copyWithin(0, 1)
    trail.sampleY.copyWithin(0, 1)
    trail.sampleR.copyWithin(0, 1)
    trail.sampleG.copyWithin(0, 1)
    trail.sampleB.copyWithin(0, 1)
    const last = COLLAPSE_TRAIL_CAPACITY - 1
    trail.sampleX[last] = x
    trail.sampleY[last] = y
    trail.sampleR[last] = color.r
    trail.sampleG[last] = color.g
    trail.sampleB[last] = color.b
  }

  if (trail.count < 2) {
    trail.mesh.visible = false
    return
  }

  const denom = trail.count - 1
  for (let i = 0; i < trail.count; i++) {
    const prev = Math.max(0, i - 1)
    const next = Math.min(denom, i + 1)
    let tx = trail.sampleX[next]! - trail.sampleX[prev]!
    let ty = trail.sampleY[next]! - trail.sampleY[prev]!
    const len = Math.hypot(tx, ty)
    if (len > 0.0001) {
      tx /= len
      ty /= len
    } else {
      tx = 1
      ty = 0
    }
    const nx = -ty
    const ny = tx

    const frac = i / denom
    const halfWidth = 0.002 + Math.pow(frac, 1.55) * 0.02
    const alpha = Math.pow(frac, 2.2) * maxAlpha
    const sx = trail.sampleX[i]!
    const sy = trail.sampleY[i]!
    const r = trail.sampleR[i]!
    const g = trail.sampleG[i]!
    const b = trail.sampleB[i]!

    const v0 = i * 2
    const v1 = v0 + 1
    trail.positions[v0 * 3] = sx + nx * halfWidth
    trail.positions[v0 * 3 + 1] = sy + ny * halfWidth
    trail.positions[v0 * 3 + 2] = 0
    trail.positions[v1 * 3] = sx - nx * halfWidth
    trail.positions[v1 * 3 + 1] = sy - ny * halfWidth
    trail.positions[v1 * 3 + 2] = 0

    trail.colors[v0 * 3] = r
    trail.colors[v0 * 3 + 1] = g
    trail.colors[v0 * 3 + 2] = b
    trail.colors[v1 * 3] = r
    trail.colors[v1 * 3 + 1] = g
    trail.colors[v1 * 3 + 2] = b

    trail.alphas[v0] = alpha
    trail.alphas[v1] = alpha
  }

  ;(trail.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
  ;(trail.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true
  ;(trail.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true
  trail.geometry.setDrawRange(0, denom * 6)
  trail.mesh.visible = true
}

function resetTrail(trail: SpiralTrail): void {
  trail.count = 0
  trail.geometry.setDrawRange(0, 0)
  trail.mesh.visible = false
}

function buildPositiveChargeCluster(): readonly {
  readonly pos: THREE.Vector3
  readonly bright: boolean
}[] {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const lobes: { pos: THREE.Vector3; bright: boolean }[] = [
    { pos: new THREE.Vector3(0, 0, 0), bright: true },
  ]
  const count = 13
  const shellRadius = 0.56
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2
    const ring = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = goldenAngle * i
    lobes.push({
      pos: new THREE.Vector3(Math.cos(theta) * ring, y, Math.sin(theta) * ring).multiplyScalar(
        shellRadius,
      ),
      bright: i % 2 === 0,
    })
  }
  return lobes
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Rutherford nuclear model (1911): true 100,000:1 logarithmic magnification from
 * delicate pinpoint electrons and a subtle central nuclear glow (~10^-10 m) down
 * to a cohesive positive charge core (+Z, pre-neutron 1911 at ~10^-15 m), plus
 * a classical Maxwell radiative spiral collapse with fading spiral ribbons and
 * outward-propagating transverse electromagnetic wavelets.
 */
export class RutherfordModel implements AtomicModel<'rutherford'> {
  public readonly id = 'rutherford' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 1.15, 8.8],
    target: [0, 0, 0],
  }
  public readonly minDistance = 4.2
  public readonly maxDistance = 18

  private container: THREE.Group | null = null
  private cloudGroup: THREE.Group | null = null
  private nucleusGroup: THREE.Group | null = null
  private nucleusPinGroup: THREE.Group | null = null
  private radiationGroup: THREE.Group | null = null
  private waveletGeo: THREE.TubeGeometry | null = null
  private impactFlash: THREE.Sprite | null = null
  private impactFlashMat: THREE.SpriteMaterial | null = null

  private orbitMat: THREE.MeshStandardMaterial | null = null
  private electronCoreMat: THREE.MeshBasicMaterial | null = null
  private electronGlowMat: THREE.SpriteMaterial | null = null
  private pinCoreMat: THREE.MeshBasicMaterial | null = null
  private pinInnerGlowMat: THREE.SpriteMaterial | null = null
  private pinOuterGlowMat: THREE.SpriteMaterial | null = null
  private nucleusPrimaryMat: THREE.MeshStandardMaterial | null = null
  private nucleusSecondaryMat: THREE.MeshStandardMaterial | null = null
  private nucleusGlowMat: THREE.SpriteMaterial | null = null

  private orbits: OrbitEntry[] = []
  private waveRings: ScaleWaveRing[] = []
  private wavelets: RadiationWavelet[] = []
  private emitState: ((state: RutherfordState) => void) | null = null
  private readonly tempWorldPos = new THREE.Vector3()
  private readonly tempDir = new THREE.Vector3()
  private readonly tempColor = new THREE.Color()

  private theme: ThemeMode = 'dark'
  private logScale = 0
  private sweeping = false
  private sweepTarget: 'atom' | 'nucleus' = 'nucleus'
  private collapsePhase: RutherfordCollapsePhase = 'orbiting'
  private collapseProgress = 0
  private radiationCooldown = 0
  private impactFlashAge = -1

  public mount(root: THREE.Group, context: ModelMountContext<'rutherford'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const container = new THREE.Group()
    this.container = container
    root.add(container)

    const isDark = context.theme === 'dark'
    const style = THEME_STYLES[context.theme]
    const glowBlending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending
    const softGlowTex = createRadialGlowTexture(0.06, 0.32, 128)

    // 1. Slim torus orbits (3D tube geometry) with pinpoint glowing electrons and collapse trails
    const cloudGroup = new THREE.Group()
    this.cloudGroup = cloudGroup
    container.add(cloudGroup)

    const orbitMat = new THREE.MeshStandardMaterial({
      color: style.orbitColor,
      emissive: style.orbitColor,
      emissiveIntensity: 0.2,
      roughness: 0.4,
      metalness: 0.08,
      transparent: true,
      opacity: style.orbitOpacity,
      depthWrite: false,
    })
    const electronCoreMat = new THREE.MeshBasicMaterial({
      color: style.electronCore,
      transparent: true,
      opacity: 1,
    })
    const electronGlowMat = new THREE.SpriteMaterial({
      map: softGlowTex,
      color: style.electronGlow,
      transparent: true,
      opacity: style.electronGlowOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const electronGeo = new THREE.SphereGeometry(0.056, 20, 16)

    this.orbits = ORBIT_SPECS.map((spec) => {
      const group = new THREE.Group()
      group.rotation.set(spec.rotX, spec.rotY, spec.rotZ)

      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius, 0.011, 10, 144),
        orbitMat,
      )
      torus.renderOrder = 1
      group.add(torus)

      const trail = createSpiralTrail(isDark)
      group.add(trail.mesh)

      const electron = new THREE.Mesh(electronGeo, electronCoreMat)
      electron.position.set(
        Math.cos(spec.initialAngle) * spec.radius,
        Math.sin(spec.initialAngle) * spec.radius,
        0,
      )
      electron.renderOrder = 4

      const halo = new THREE.Sprite(electronGlowMat)
      halo.scale.set(0.46, 0.46, 1)
      halo.renderOrder = 3
      electron.add(halo)

      group.add(electron)
      cloudGroup.add(group)
      return {
        group,
        torus,
        radius: spec.radius,
        electron,
        trail,
        speed: spec.speed,
        angle: spec.initialAngle,
        initialAngle: spec.initialAngle,
      }
    })

    // 2. Cohesive positive nuclear charge core (+Z, historically pre-neutron 1911)
    const nucleusGroup = new THREE.Group()
    this.nucleusGroup = nucleusGroup
    container.add(nucleusGroup)

    const nucleusPrimaryMat = new THREE.MeshStandardMaterial({
      color: style.nucleusPrimary,
      emissive: style.nucleusEmissive,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.14,
    })
    const nucleusSecondaryMat = new THREE.MeshStandardMaterial({
      color: style.nucleusSecondary,
      emissive: style.nucleusEmissive,
      emissiveIntensity: 0.42,
      roughness: 0.32,
      metalness: 0.1,
    })
    const chargeGeo = new THREE.SphereGeometry(0.44, 28, 22)

    for (const lobe of buildPositiveChargeCluster()) {
      const mesh = new THREE.Mesh(
        chargeGeo,
        lobe.bright ? nucleusPrimaryMat : nucleusSecondaryMat,
      )
      mesh.position.copy(lobe.pos)
      mesh.renderOrder = 2
      nucleusGroup.add(mesh)
    }

    const nucleusGlowMat = new THREE.SpriteMaterial({
      map: softGlowTex,
      color: style.pinInnerGlow,
      transparent: true,
      opacity: style.nucleusGlowOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const nucleusGlow = new THREE.Sprite(nucleusGlowMat)
    nucleusGlow.scale.set(3.2, 3.2, 1)
    nucleusGlow.renderOrder = 1
    nucleusGroup.add(nucleusGlow)

    // 3. Subtle luminous pinpoint denoting the sub-pixel nucleus at low magnification
    const nucleusPinGroup = new THREE.Group()
    this.nucleusPinGroup = nucleusPinGroup
    container.add(nucleusPinGroup)

    const pinCoreMat = new THREE.MeshBasicMaterial({
      color: style.pinCore,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    })
    const pinCore = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 14), pinCoreMat)
    pinCore.renderOrder = 4

    const pinInnerGlowMat = new THREE.SpriteMaterial({
      map: softGlowTex,
      color: style.pinInnerGlow,
      transparent: true,
      opacity: style.pinInnerOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const pinInnerGlow = new THREE.Sprite(pinInnerGlowMat)
    pinInnerGlow.scale.set(0.36, 0.36, 1)
    pinInnerGlow.renderOrder = 3

    const pinOuterGlowMat = new THREE.SpriteMaterial({
      map: softGlowTex,
      color: style.pinOuterGlow,
      transparent: true,
      opacity: style.pinOuterOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const pinOuterGlow = new THREE.Sprite(pinOuterGlowMat)
    pinOuterGlow.scale.set(0.92, 0.92, 1)
    pinOuterGlow.renderOrder = 2

    nucleusPinGroup.add(pinOuterGlow, pinInnerGlow, pinCore)

    // 4. Delicate decade reference rings while crossing orders of magnitude of empty void
    const waveGeo = new THREE.TorusGeometry(1, 0.011, 10, 96)
    this.waveRings = [0, 0.33, 0.66].map((phaseOffset) => {
      const material = new THREE.MeshBasicMaterial({
        color: style.waveColor,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(waveGeo, material)
      mesh.rotation.x = Math.PI * 0.5
      container.add(mesh)
      return { mesh, material, phaseOffset }
    })

    // 5. Outward-propagating transverse EM wavelets + soft final flash for Maxwell collapse
    const radiationGroup = new THREE.Group()
    this.radiationGroup = radiationGroup
    container.add(radiationGroup)
    this.waveletGeo = createWavePacketGeometry({
      length: 0.78,
      amplitude: 0.082,
      cycles: WAVELET_CYCLES,
      tubeRadius: 0.01,
      samples: 44,
    })

    const impactFlashMat = new THREE.SpriteMaterial({
      map: softGlowTex,
      color: isDark ? 0xfdba74 : 0xea580c,
      transparent: true,
      opacity: 0,
      blending: glowBlending,
      depthWrite: false,
    })
    const impactFlash = new THREE.Sprite(impactFlashMat)
    impactFlash.visible = false
    impactFlash.renderOrder = 3
    container.add(impactFlash)
    this.impactFlash = impactFlash
    this.impactFlashMat = impactFlashMat

    this.orbitMat = orbitMat
    this.electronCoreMat = electronCoreMat
    this.electronGlowMat = electronGlowMat
    this.pinCoreMat = pinCoreMat
    this.pinInnerGlowMat = pinInnerGlowMat
    this.pinOuterGlowMat = pinOuterGlowMat
    this.nucleusPrimaryMat = nucleusPrimaryMat
    this.nucleusSecondaryMat = nucleusSecondaryMat
    this.nucleusGlowMat = nucleusGlowMat

    this.logScale = 0
    this.sweeping = false
    this.sweepTarget = 'nucleus'
    this.collapsePhase = 'orbiting'
    this.collapseProgress = 0
    this.radiationCooldown = 0
    this.impactFlashAge = -1
    this.applyVisualState()
    this.emitCurrentState()
  }

  public update(delta: number, elapsed: number): void {
    if (this.sweeping) {
      const targetLog = this.sweepTarget === 'nucleus' ? MAX_LOG_SCALE : 0
      const direction = targetLog > this.logScale ? 1 : -1
      const next = this.logScale + direction * delta * SWEEP_RATE_PER_SECOND
      if ((direction > 0 && next >= targetLog) || (direction < 0 && next <= targetLog)) {
        this.logScale = targetLog
        this.sweeping = false
        this.sweepTarget = targetLog === MAX_LOG_SCALE ? 'atom' : 'nucleus'
      } else {
        this.logScale = next
      }
      this.applyVisualState()
      this.emitCurrentState()
    }

    if (this.collapsePhase === 'collapsing') {
      if (this.logScale > 0.001) {
        this.logScale = Math.max(0, this.logScale - delta * COLLAPSE_ZOOM_RETURN_RATE)
        this.applyVisualState()
        this.emitCurrentState()
      } else {
        this.collapseProgress = Math.min(
          1,
          this.collapseProgress + delta / COLLAPSE_DURATION_SECONDS,
        )
        const radiusFactor = Math.max(0, 1 - Math.pow(this.collapseProgress, 1.85))
        const speedBoost = 1 + 6.0 * this.collapseProgress * this.collapseProgress

        this.radiationCooldown -= delta
        const shouldEmit = this.radiationCooldown <= 0 && this.collapseProgress < 0.93
        if (shouldEmit) {
          this.radiationCooldown = RADIATION_INTERVAL_SECONDS
        }

        // Sweep hue continuously from red-amber through cyan to violet (classical continuous spectrum)
        const hue = (0.04 + this.collapseProgress * 0.72) % 1
        this.tempColor.setHSL(hue, 0.88, this.theme === 'dark' ? 0.66 : 0.44)
        const trailMaxAlpha = this.theme === 'dark' ? 0.76 : 0.58

        for (const orbit of this.orbits) {
          orbit.angle += delta * orbit.speed * speedBoost
          const r = orbit.radius * radiusFactor
          const lx = Math.cos(orbit.angle) * r
          const ly = Math.sin(orbit.angle) * r
          orbit.electron.position.set(lx, ly, 0)
          orbit.electron.visible = true
          pushTrailSample(orbit.trail, lx, ly, this.tempColor, trailMaxAlpha)
        }

        if (shouldEmit) {
          this.cloudGroup?.updateMatrixWorld(true)
          for (const orbit of this.orbits) {
            orbit.electron.getWorldPosition(this.tempWorldPos)
            if (this.tempWorldPos.lengthSq() > 0.04) {
              this.spawnWavelet(this.tempWorldPos, this.tempColor)
            }
          }
        }

        if (this.cloudGroup) {
          this.cloudGroup.rotation.y += delta * (0.14 + this.collapseProgress * 0.48)
        }
        this.applyVisualState()

        if (this.collapseProgress >= 1) {
          this.collapsePhase = 'collapsed'
          this.impactFlashAge = 0
          for (const orbit of this.orbits) {
            resetTrail(orbit.trail)
          }
          this.applyVisualState()
          this.emitCurrentState()
        }
      }
    } else if (this.collapsePhase === 'orbiting' && this.cloudGroup?.visible) {
      for (const orbit of this.orbits) {
        orbit.angle += delta * orbit.speed
        orbit.electron.position.set(
          Math.cos(orbit.angle) * orbit.radius,
          Math.sin(orbit.angle) * orbit.radius,
          0,
        )
        orbit.electron.visible = true
      }
      this.cloudGroup.rotation.y += delta * 0.14
    }

    // Propagate outward transverse electromagnetic wavelets
    const maxWaveletOpacity = this.theme === 'dark' ? 0.86 : 0.72
    for (let i = this.wavelets.length - 1; i >= 0; i--) {
      const wavelet = this.wavelets[i]!
      wavelet.age += delta
      const p = wavelet.age / wavelet.lifetime
      if (p >= 1) {
        this.radiationGroup?.remove(wavelet.mesh)
        wavelet.material.dispose()
        this.wavelets.splice(i, 1)
        continue
      }
      wavelet.mesh.position
        .copy(wavelet.origin)
        .addScaledVector(wavelet.direction, wavelet.age * wavelet.speed)
      wavelet.mesh.scale.setScalar(0.8 + p * 0.45)

      const fadeIn = smoothstep(0, 0.12, p)
      const fadeOut = (1 - p) * (1 - p)
      const uniforms = wavelet.material.uniforms as WavePacketUniforms
      uniforms.uOpacity.value = fadeIn * fadeOut * maxWaveletOpacity
      uniforms.uPhase.value += delta * 18
    }

    // Soft central glow flash upon collapse impact
    if (this.impactFlash && this.impactFlashMat && this.impactFlashAge >= 0) {
      this.impactFlashAge += delta
      const p = this.impactFlashAge / IMPACT_FLASH_DURATION
      if (p >= 1) {
        this.impactFlashAge = -1
        this.impactFlash.visible = false
      } else {
        this.impactFlash.visible = true
        this.impactFlash.scale.setScalar(0.35 + p * 3.1)
        this.impactFlashMat.opacity = (1 - p) * (1 - p) * (this.theme === 'dark' ? 0.62 : 0.36)
      }
    }

    if (this.nucleusGroup?.visible) {
      this.nucleusGroup.rotation.y += delta * 0.36
      this.nucleusGroup.rotation.x += delta * 0.15
    }

    if (this.nucleusPinGroup?.visible) {
      const isCollapsed = this.collapsePhase === 'collapsed'
      const baseScale = isCollapsed ? 1.44 : 1
      const rate = isCollapsed ? 5.2 : 2.3
      const amp = isCollapsed ? 0.2 : 0.085
      this.nucleusPinGroup.scale.setScalar(baseScale + Math.sin(elapsed * rate) * amp)
    }
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'rutherford:setLogScale') {
      if (this.collapsePhase !== 'orbiting') {
        this.restoreOrbitsSilent()
      }
      this.sweeping = false
      this.logScale = clamp(action.value, 0, MAX_LOG_SCALE)
      this.sweepTarget = this.logScale >= MAX_LOG_SCALE * 0.5 ? 'atom' : 'nucleus'
      this.applyVisualState()
      this.emitCurrentState()
    } else if (action.type === 'rutherford:toggleSweep') {
      if (this.collapsePhase !== 'orbiting') {
        this.restoreOrbitsSilent()
      }
      this.toggleSweep()
    } else if (action.type === 'rutherford:triggerCollapse') {
      this.sweeping = false
      this.sweepTarget = 'nucleus'
      this.clearWavelets()
      this.impactFlashAge = -1
      if (this.impactFlash) {
        this.impactFlash.visible = false
      }
      this.collapsePhase = 'collapsing'
      this.collapseProgress = 0
      this.radiationCooldown = 0.04
      for (const orbit of this.orbits) {
        orbit.electron.visible = true
        resetTrail(orbit.trail)
      }
      this.applyVisualState()
      this.emitCurrentState()
    } else if (action.type === 'rutherford:resetOrbits') {
      this.restoreOrbitsSilent()
      this.applyVisualState()
      this.emitCurrentState()
    } else if (action.type === 'primary') {
      if (this.collapsePhase !== 'orbiting') {
        this.restoreOrbitsSilent()
        this.applyVisualState()
        this.emitCurrentState()
      } else {
        this.toggleSweep()
      }
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme
    const isDark = theme === 'dark'
    const style = THEME_STYLES[theme]
    const glowBlending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending

    if (this.orbitMat) {
      this.orbitMat.color.setHex(style.orbitColor)
      this.orbitMat.emissive.setHex(style.orbitColor)
    }
    if (this.electronCoreMat) {
      this.electronCoreMat.color.setHex(style.electronCore)
    }
    if (this.electronGlowMat) {
      this.electronGlowMat.color.setHex(style.electronGlow)
      this.electronGlowMat.blending = glowBlending
      this.electronGlowMat.needsUpdate = true
    }
    for (const orbit of this.orbits) {
      orbit.trail.material.blending = glowBlending
      orbit.trail.material.needsUpdate = true
    }
    if (this.pinCoreMat) {
      this.pinCoreMat.color.setHex(style.pinCore)
    }
    if (this.pinInnerGlowMat) {
      this.pinInnerGlowMat.color.setHex(style.pinInnerGlow)
      this.pinInnerGlowMat.blending = glowBlending
      this.pinInnerGlowMat.needsUpdate = true
    }
    if (this.pinOuterGlowMat) {
      this.pinOuterGlowMat.color.setHex(style.pinOuterGlow)
      this.pinOuterGlowMat.blending = glowBlending
      this.pinOuterGlowMat.needsUpdate = true
    }
    if (this.nucleusPrimaryMat) {
      this.nucleusPrimaryMat.color.setHex(style.nucleusPrimary)
      this.nucleusPrimaryMat.emissive.setHex(style.nucleusEmissive)
    }
    if (this.nucleusSecondaryMat) {
      this.nucleusSecondaryMat.color.setHex(style.nucleusSecondary)
      this.nucleusSecondaryMat.emissive.setHex(style.nucleusEmissive)
    }
    if (this.nucleusGlowMat) {
      this.nucleusGlowMat.color.setHex(style.pinInnerGlow)
      this.nucleusGlowMat.opacity = style.nucleusGlowOpacity
      this.nucleusGlowMat.blending = glowBlending
      this.nucleusGlowMat.needsUpdate = true
    }
    if (this.impactFlashMat) {
      this.impactFlashMat.color.setHex(isDark ? 0xfdba74 : 0xea580c)
      this.impactFlashMat.blending = glowBlending
      this.impactFlashMat.needsUpdate = true
    }
    for (const wave of this.waveRings) {
      wave.material.color.setHex(style.waveColor)
    }
    this.applyVisualState()
  }

  public getAnnotations(): readonly SceneAnnotation[] {
    if (this.collapsePhase === 'collapsed') {
      return [
        {
          id: 'ruth-collapsed',
          worldPos: [0, 0, 0],
          label: 'Colapso clássico',
          detail: '~10⁻¹¹ s previstos por Maxwell',
          swatch: 'var(--accent)',
          side: 'right',
          originOffset: [110, -56],
        },
      ]
    }

    if (this.collapsePhase === 'collapsing' && this.logScale < 0.2) {
      const lead = this.orbits[0]?.electron
      if (lead) {
        lead.getWorldPosition(this.tempWorldPos)
        return [
          {
            id: 'ruth-rad',
            worldPos: [this.tempWorldPos.x, this.tempWorldPos.y, this.tempWorldPos.z],
            label: 'Radiação contínua',
            detail: 'Perda de energia (Maxwell)',
            swatch: 'var(--accent)',
            side: 'right',
            originOffset: [204, -112],
          },
        ]
      }
    }

    if (this.logScale < 0.72) {
      const items: SceneAnnotation[] = [
        {
          id: 'ruth-core-tiny',
          worldPos: [0, 0, 0],
          label: 'Núcleo (+Z)',
          detail: '< 0,01 px nesta escala',
          swatch: 'var(--accent)',
          side: 'left',
          originOffset: [-168, 118],
        },
      ]
      const lead = this.orbits[0]?.electron
      if (lead) {
        lead.getWorldPosition(this.tempWorldPos)
        items.push({
          id: 'ruth-electron',
          worldPos: [this.tempWorldPos.x, this.tempWorldPos.y, this.tempWorldPos.z],
          label: 'Elétron (−)',
          detail: 'Eletrosfera · ~10⁻¹⁰ m',
          swatch: 'var(--swatch-electron)',
          side: 'right',
          originOffset: [216, -122],
        })
      }
      return items
    }

    if (this.logScale < 3.7) {
      return [
        {
          id: 'ruth-void',
          worldPos: [0, 0, 0],
          label: 'Espaço vazio',
          detail: 'Proporção real 1 : 100.000',
          swatch: 'var(--accent)',
          side: 'right',
          originOffset: [108, -56],
        },
      ]
    }

    const magnification = Math.pow(10, this.logScale)
    const nucleusRadius = BASE_ATOM_RADIUS * (magnification / MAX_MAGNIFICATION)
    return [
      {
        id: 'ruth-nucleus',
        worldPos: [nucleusRadius * 0.62, nucleusRadius * 0.56, 0],
        label: 'Núcleo positivo (+Z)',
        detail: '~10⁻¹⁵ m · sem nêutrons (1911)',
        swatch: 'var(--accent)',
        side: 'right',
        offsetX: 52,
        offsetY: -46,
      },
    ]
  }

  public dispose(): void {
    this.wavelets = []
    if (this.container) {
      disposeObjectTree(this.container)
      this.container = null
    }
    this.waveletGeo?.dispose()
    this.waveletGeo = null
    this.cloudGroup = null
    this.nucleusGroup = null
    this.nucleusPinGroup = null
    this.radiationGroup = null
    this.impactFlash = null
    this.impactFlashMat = null
    this.orbitMat = null
    this.electronCoreMat = null
    this.electronGlowMat = null
    this.pinCoreMat = null
    this.pinInnerGlowMat = null
    this.pinOuterGlowMat = null
    this.nucleusPrimaryMat = null
    this.nucleusSecondaryMat = null
    this.nucleusGlowMat = null
    this.orbits = []
    this.waveRings = []
    this.emitState = null
  }

  private toggleSweep(): void {
    if (this.sweeping) {
      this.sweeping = false
    } else {
      this.sweepTarget = this.logScale >= MAX_LOG_SCALE * 0.5 ? 'atom' : 'nucleus'
      this.sweeping = true
    }
    this.emitCurrentState()
  }

  private restoreOrbitsSilent(): void {
    this.collapsePhase = 'orbiting'
    this.collapseProgress = 0
    this.radiationCooldown = 0
    this.impactFlashAge = -1
    if (this.impactFlash) {
      this.impactFlash.visible = false
    }
    this.clearWavelets()
    for (const orbit of this.orbits) {
      orbit.angle = orbit.initialAngle
      orbit.electron.position.set(
        Math.cos(orbit.angle) * orbit.radius,
        Math.sin(orbit.angle) * orbit.radius,
        0,
      )
      orbit.electron.visible = true
      orbit.torus.visible = true
      resetTrail(orbit.trail)
    }
  }

  private clearWavelets(): void {
    for (const wavelet of this.wavelets) {
      this.radiationGroup?.remove(wavelet.mesh)
      wavelet.material.dispose()
    }
    this.wavelets = []
  }

  private spawnWavelet(position: THREE.Vector3, color: THREE.Color): void {
    if (!this.radiationGroup || !this.waveletGeo) return
    this.tempDir.copy(position).normalize()
    const material = createWavePacketMaterial(
      color,
      WAVELET_CYCLES,
      this.theme === 'dark',
      0,
    )
    const mesh = new THREE.Mesh(this.waveletGeo, material)
    mesh.position.copy(position).addScaledVector(this.tempDir, 0.24)
    mesh.quaternion.setFromUnitVectors(UNIT_X, this.tempDir)
    mesh.renderOrder = 3
    this.radiationGroup.add(mesh)
    this.wavelets.push({
      mesh,
      material,
      origin: mesh.position.clone(),
      direction: this.tempDir.clone(),
      age: 0,
      lifetime: 0.78,
      speed: 3.55,
    })
  }

  private applyVisualState(): void {
    const style = THEME_STYLES[this.theme]
    const magnification = Math.pow(10, this.logScale)

    if (this.cloudGroup && this.orbitMat && this.electronCoreMat && this.electronGlowMat) {
      const cloudFade = 1 - smoothstep(0.32, 0.86, this.logScale)
      const isCollapsed = this.collapsePhase === 'collapsed'
      this.cloudGroup.visible = cloudFade > 0.005 && !isCollapsed
      if (this.cloudGroup.visible) {
        this.cloudGroup.scale.setScalar(magnification)
        const guideFade =
          this.collapsePhase === 'collapsing' ? Math.max(0.12, 1 - this.collapseProgress * 1.15) : 1
        this.orbitMat.opacity = style.orbitOpacity * cloudFade * guideFade
        this.electronCoreMat.opacity = cloudFade
        this.electronGlowMat.opacity = style.electronGlowOpacity * cloudFade
      }
    }

    if (this.nucleusGroup) {
      const nucleusRadius = BASE_ATOM_RADIUS * (magnification / MAX_MAGNIFICATION)
      const visible = this.logScale >= 2.15
      this.nucleusGroup.visible = visible
      if (visible) {
        this.nucleusGroup.scale.setScalar(nucleusRadius)
      }
    }

    if (this.nucleusPinGroup && this.pinCoreMat && this.pinInnerGlowMat && this.pinOuterGlowMat) {
      const pinFade = 1 - smoothstep(2.95, 3.95, this.logScale)
      this.nucleusPinGroup.visible = pinFade > 0.01
      if (this.nucleusPinGroup.visible) {
        const collapseBoost = this.collapsePhase === 'collapsed' ? 1.32 : 1
        this.pinCoreMat.opacity = 0.96 * pinFade
        this.pinInnerGlowMat.opacity = Math.min(1, style.pinInnerOpacity * collapseBoost) * pinFade
        this.pinOuterGlowMat.opacity = Math.min(0.6, style.pinOuterOpacity * collapseBoost) * pinFade
      }
    }

    const voidEnvelope =
      smoothstep(0.25, 0.9, this.logScale) * (1 - smoothstep(3.9, 4.65, this.logScale))
    for (const wave of this.waveRings) {
      const cycle = (this.logScale * 0.72 + wave.phaseOffset) % 1
      const envelope = Math.sin(cycle * Math.PI) * voidEnvelope
      wave.mesh.visible = envelope > 0.01
      if (wave.mesh.visible) {
        wave.mesh.scale.setScalar(0.45 * Math.pow(11, cycle))
        wave.material.opacity = envelope * 0.3
      }
    }
  }

  private emitCurrentState(): void {
    this.emitState?.({
      logScale: this.logScale,
      magnification: Math.round(Math.pow(10, this.logScale)),
      sweeping: this.sweeping,
      sweepTarget: this.sweepTarget,
      collapsePhase: this.collapsePhase,
    })
  }
}
