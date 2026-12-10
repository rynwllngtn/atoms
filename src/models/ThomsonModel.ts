import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createRadialGlowTexture } from '@/engine/textures'
import type {
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelMountContext,
  SceneAnnotation,
  ThemeMode,
  ThomsonElectronCount,
  ThomsonLayout,
  ThomsonState,
} from '@/engine/types'

interface RingSpec {
  readonly count: number
  readonly radius: number
  readonly speed: number
  readonly tiltX: number
  readonly tiltZ: number
  readonly yOffset: number
}

interface RingTrackEntry {
  readonly spec: RingSpec
  readonly mesh: THREE.Mesh | null
  spinAngle: number
}

interface ElectronEntry {
  readonly mesh: THREE.Mesh
  readonly ringIndex: number
  readonly baseAngle: number
  readonly staticPos: THREE.Vector3
  readonly jitterPhase: number
}

const SPHERE_RADIUS = 2.85
const ELECTRON_RADIUS = 0.2
const MAX_STATIC_RADIUS = SPHERE_RADIUS * 0.79
const JITTER_AMPLITUDE = 0.045

/**
 * Stable equilibrium ring numbers from Thomson's 1904 Philosophical Magazine paper:
 * - 5 fits inside a single ring
 * - 6 forces 1 corpuscle to the center: (1 + 5)
 * - 17 repeats the exact (1 + 5) inner motif inside an outer ring of 11
 */
const RING_CONFIGS: Readonly<Record<ThomsonElectronCount, readonly RingSpec[]>> = {
  5: [
    { count: 5, radius: 1.56, speed: 1.08, tiltX: 0.36, tiltZ: -0.22, yOffset: 0 },
  ],
  6: [
    { count: 1, radius: 0, speed: 0, tiltX: 0, tiltZ: 0, yOffset: 0 },
    { count: 5, radius: 1.74, speed: 0.98, tiltX: 0.44, tiltZ: -0.24, yOffset: 0 },
  ],
  17: [
    { count: 1, radius: 0, speed: 0, tiltX: 0, tiltZ: 0, yOffset: 0 },
    { count: 5, radius: 1.18, speed: 1.28, tiltX: 0.72, tiltZ: 0.28, yOffset: 0.14 },
    { count: 11, radius: 2.18, speed: 0.74, tiltX: -0.52, tiltZ: 0.42, yOffset: -0.1 },
  ],
}

const THEME_STYLES: Readonly<
  Record<
    ThemeMode,
    {
      readonly fluidColor: number
      readonly fluidEmissive: number
      readonly frontOpacity: number
      readonly backOpacity: number
      readonly coreGlowOpacity: number
      readonly trackColor: number
      readonly trackOpacity: number
      readonly electronColor: number
      readonly electronEmissive: number
    }
  >
> = {
  dark: {
    fluidColor: 0xf06584,
    fluidEmissive: 0x500724,
    frontOpacity: 0.28,
    backOpacity: 0.13,
    coreGlowOpacity: 0.46,
    trackColor: 0xfda4af,
    trackOpacity: 0.42,
    electronColor: 0x38bdf8,
    electronEmissive: 0x0c4a6e,
  },
  light: {
    fluidColor: 0xe11d48,
    fluidEmissive: 0x4c0519,
    frontOpacity: 0.2,
    backOpacity: 0.1,
    coreGlowOpacity: 0.26,
    trackColor: 0xbe123c,
    trackOpacity: 0.34,
    electronColor: 0x0369a1,
    electronEmissive: 0x082f49,
  },
}

/**
 * Generates well-separated deterministic positions distributed throughout the full
 * interior volume (never glued only to the outer shell) via Fibonacci seeding and
 * short electrostatic-style relaxation clamped inside the positive sphere.
 */
function buildVolumetricStaticPositions(count: number): THREE.Vector3[] {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const points: THREE.Vector3[] = []

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const y = 1 - t * 2
    const ring = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = goldenAngle * i + count * 0.41
    const radialFrac = count <= 6 ? 0.34 + 0.44 * Math.cbrt(t) : 0.18 + 0.62 * Math.cbrt(t)
    const r = SPHERE_RADIUS * radialFrac
    points.push(new THREE.Vector3(Math.cos(theta) * ring * r, y * r, Math.sin(theta) * ring * r))
  }

  const delta = new THREE.Vector3()
  const targetSep = count <= 6 ? 1.85 : 1.32
  for (let step = 0; step < 22; step++) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j]!
        delta.subVectors(a, b)
        const dist = Math.max(delta.length(), 0.001)
        if (dist < targetSep) {
          const push = (targetSep - dist) * 0.22
          delta.multiplyScalar(push / dist)
          a.add(delta)
          b.sub(delta)
        }
      }
      // Keep an interior presence instead of pushing every sphere onto the outer boundary
      a.multiplyScalar(0.985)
      if (a.length() > MAX_STATIC_RADIUS) {
        a.setLength(MAX_STATIC_RADIUS)
      }
    }
  }

  return points
}

/**
 * Thomson's model (1904): rotating concentric rings of corpuscles embedded in a
 * diffuse continuous positive fluid sphere (3D tilted layers or original 1904
 * coplanar plane), plus a smooth morph into the popularized static plum-pudding
 * volumetric arrangement for direct classroom contrast.
 */
export class ThomsonModel implements AtomicModel<'thomson'> {
  public readonly id = 'thomson' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 3.1, 8.2],
    target: [0, 0, 0],
  }
  public readonly minDistance = 4.2
  public readonly maxDistance = 16

  private assembly: THREE.Group | null = null
  private ringsContainer: THREE.Group | null = null
  private trackGeometries: THREE.TorusGeometry[] = []

  private electronGeo: THREE.SphereGeometry | null = null
  private minusGeo: THREE.BoxGeometry | null = null
  private electronMat: THREE.MeshStandardMaterial | null = null
  private minusMat: THREE.MeshBasicMaterial | null = null
  private trackMat: THREE.MeshBasicMaterial | null = null
  private fluidFrontMat: THREE.MeshStandardMaterial | null = null
  private fluidBackMat: THREE.MeshStandardMaterial | null = null
  private coreGlowMat: THREE.SpriteMaterial | null = null

  private rings: RingTrackEntry[] = []
  private electrons: ElectronEntry[] = []
  private emitState: ((state: ThomsonState) => void) | null = null

  private readonly tempRingPos = new THREE.Vector3()
  private readonly tempStaticPos = new THREE.Vector3()
  private readonly tempEuler = new THREE.Euler()
  private readonly tempWorldPos = new THREE.Vector3()

  private theme: ThemeMode = 'dark'
  private electronCount: ThomsonElectronCount = 17
  private layout: ThomsonLayout = 'volumetric'
  private tiltBlend = 1 // 1 = 3D volumetric/static orientation, 0 = flat 1904 plane
  private staticBlend = 0 // 0 = rotating concentric rings (1904), 1 = static plum pudding
  private paused = false
  private swayTime = 0
  private jitterTime = 0

  public mount(root: THREE.Group, context: ModelMountContext<'thomson'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const assembly = new THREE.Group()
    this.assembly = assembly
    root.add(assembly)

    const style = THEME_STYLES[context.theme]
    const sphereGeo = new THREE.SphereGeometry(SPHERE_RADIUS, 48, 36)

    const coreGlowTex = createRadialGlowTexture(0.08, 0.56, 128)
    const coreGlowMat = new THREE.SpriteMaterial({
      map: coreGlowTex,
      color: style.fluidColor,
      transparent: true,
      opacity: style.coreGlowOpacity,
      blending: context.theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    })
    const coreGlow = new THREE.Sprite(coreGlowMat)
    coreGlow.scale.set(SPHERE_RADIUS * 2.18, SPHERE_RADIUS * 2.18, 1)
    coreGlow.renderOrder = 0

    const fluidBackMat = new THREE.MeshStandardMaterial({
      color: style.fluidColor,
      emissive: style.fluidEmissive,
      roughness: 0.65,
      metalness: 0.02,
      transparent: true,
      opacity: style.backOpacity,
      depthWrite: false,
      side: THREE.BackSide,
    })
    const fluidBack = new THREE.Mesh(sphereGeo, fluidBackMat)
    fluidBack.renderOrder = 1

    const fluidFrontMat = new THREE.MeshStandardMaterial({
      color: style.fluidColor,
      emissive: style.fluidEmissive,
      roughness: 0.5,
      metalness: 0.02,
      transparent: true,
      opacity: style.frontOpacity,
      depthWrite: false,
      side: THREE.FrontSide,
    })
    const fluidFront = new THREE.Mesh(sphereGeo, fluidFrontMat)
    fluidFront.renderOrder = 4

    const ringsContainer = new THREE.Group()
    this.ringsContainer = ringsContainer

    this.electronGeo = new THREE.SphereGeometry(ELECTRON_RADIUS, 26, 20)
    this.minusGeo = new THREE.BoxGeometry(ELECTRON_RADIUS * 1.05, 0.048, ELECTRON_RADIUS * 2.08)
    this.electronMat = new THREE.MeshStandardMaterial({
      color: style.electronColor,
      emissive: style.electronEmissive,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.14,
    })
    this.minusMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
    this.trackMat = new THREE.MeshBasicMaterial({
      color: style.trackColor,
      transparent: true,
      opacity: style.trackOpacity,
      depthWrite: false,
    })

    this.fluidBackMat = fluidBackMat
    this.fluidFrontMat = fluidFrontMat
    this.coreGlowMat = coreGlowMat

    assembly.add(coreGlow, fluidBack, ringsContainer, fluidFront)

    this.electronCount = 17
    this.layout = 'volumetric'
    this.tiltBlend = 1
    this.staticBlend = 0
    this.paused = false
    this.swayTime = 0
    this.jitterTime = 0

    this.rebuildParticles()
    this.applyPositions()
    this.emitCurrentState()
  }

  public update(delta: number, _elapsed: number): void {
    if (!this.assembly) return

    const damp = 1 - Math.exp(-delta * 8.2)
    const targetTilt = this.layout === 'coplanar' ? 0 : 1
    const tiltDiff = targetTilt - this.tiltBlend
    this.tiltBlend = Math.abs(tiltDiff) > 0.001 ? this.tiltBlend + tiltDiff * damp : targetTilt

    const targetStatic = this.layout === 'static' ? 1 : 0
    const staticDiff = targetStatic - this.staticBlend
    this.staticBlend =
      Math.abs(staticDiff) > 0.001 ? this.staticBlend + staticDiff * damp : targetStatic

    if (!this.paused) {
      const spinFactor = 1 - this.staticBlend * 0.85
      if (spinFactor > 0.01) {
        for (const ring of this.rings) {
          ring.spinAngle += delta * ring.spec.speed * spinFactor
        }
      }
      this.jitterTime += delta
      this.swayTime += delta
      this.assembly.rotation.y += delta * 0.11 * this.tiltBlend
    }

    this.assembly.rotation.x = Math.sin(this.swayTime * 0.28) * 0.14 * this.tiltBlend
    this.applyPositions()
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'primary' || action.type === 'thomson:togglePause') {
      this.paused = !this.paused
      this.emitCurrentState()
    } else if (action.type === 'thomson:setLayout') {
      if (this.layout !== action.layout) {
        this.layout = action.layout
        this.emitCurrentState()
      }
    } else if (action.type === 'thomson:setElectronCount') {
      if (this.electronCount !== action.count) {
        this.electronCount = action.count
        this.rebuildParticles()
        this.applyPositions()
        this.emitCurrentState()
      }
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme
    const style = THEME_STYLES[theme]
    if (this.fluidFrontMat) {
      this.fluidFrontMat.color.setHex(style.fluidColor)
      this.fluidFrontMat.emissive.setHex(style.fluidEmissive)
      this.fluidFrontMat.opacity = style.frontOpacity
    }
    if (this.fluidBackMat) {
      this.fluidBackMat.color.setHex(style.fluidColor)
      this.fluidBackMat.emissive.setHex(style.fluidEmissive)
      this.fluidBackMat.opacity = style.backOpacity
    }
    if (this.coreGlowMat) {
      this.coreGlowMat.color.setHex(style.fluidColor)
      this.coreGlowMat.opacity = style.coreGlowOpacity
      this.coreGlowMat.blending =
        theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
      this.coreGlowMat.needsUpdate = true
    }
    if (this.trackMat) {
      this.trackMat.color.setHex(style.trackColor)
      this.trackMat.opacity = style.trackOpacity * (1 - this.staticBlend)
    }
    if (this.electronMat) {
      this.electronMat.color.setHex(style.electronColor)
      this.electronMat.emissive.setHex(style.electronEmissive)
    }
  }

  public getAnnotations(): readonly SceneAnnotation[] {
    const isStatic = this.layout === 'static'
    const ringLabel =
      this.electronCount === 5
        ? '(5)'
        : this.electronCount === 6
          ? '(1 + 5)'
          : '(1 + 5 + 11)'

    const items: SceneAnnotation[] = [
      {
        id: 'thomson-fluid',
        worldPos: [-1.88, 1.92, 0],
        label: 'Fluido positivo',
        detail: 'Meio contínuo difuso',
        swatch: 'var(--swatch-positive)',
        offsetX: -54,
        offsetY: -44,
      },
      {
        id: 'thomson-arrangement',
        worldPos: [0, 0, 0],
        label: isStatic ? 'Pudim estático' : 'Anéis concêntricos',
        detail: isStatic
          ? `${this.electronCount} e⁻ · visão didática`
          : `${this.electronCount} e⁻ · ${ringLabel}`,
        swatch: 'var(--accent)',
        offsetX: 74,
        offsetY: 66,
      },
    ]

    const tracked = this.electrons[this.electrons.length - 1]?.mesh
    if (tracked) {
      tracked.getWorldPosition(this.tempWorldPos)
      items.push({
        id: 'thomson-electron',
        worldPos: [this.tempWorldPos.x, this.tempWorldPos.y, this.tempWorldPos.z],
        label: 'Elétron (−)',
        detail: isStatic ? 'Encrustado no volume' : 'Corpúsculo girante',
        swatch: 'var(--swatch-electron)',
        radialOut: true,
        radialDistance: 56,
      })
    }

    return items
  }

  public dispose(): void {
    this.clearParticles()
    if (this.assembly) {
      disposeObjectTree(this.assembly)
      this.assembly = null
    }
    this.electronGeo?.dispose()
    this.minusGeo?.dispose()
    this.electronMat?.dispose()
    this.minusMat?.dispose()
    this.trackMat?.dispose()
    this.ringsContainer = null
    this.electronGeo = null
    this.minusGeo = null
    this.electronMat = null
    this.minusMat = null
    this.trackMat = null
    this.fluidFrontMat = null
    this.fluidBackMat = null
    this.coreGlowMat = null
    this.emitState = null
  }

  private clearParticles(): void {
    for (const geo of this.trackGeometries) {
      geo.dispose()
    }
    this.trackGeometries = []
    this.ringsContainer?.clear()
    this.rings = []
    this.electrons = []
  }

  private rebuildParticles(): void {
    if (
      !this.ringsContainer ||
      !this.electronGeo ||
      !this.minusGeo ||
      !this.electronMat ||
      !this.minusMat ||
      !this.trackMat
    ) {
      return
    }

    this.clearParticles()
    const specs = RING_CONFIGS[this.electronCount]
    const staticPositions = buildVolumetricStaticPositions(this.electronCount)
    let cursor = 0

    for (let ringIndex = 0; ringIndex < specs.length; ringIndex++) {
      const spec = specs[ringIndex]!
      let trackMesh: THREE.Mesh | null = null

      if (spec.radius > 0) {
        const trackGeo = new THREE.TorusGeometry(spec.radius, 0.025, 12, 108)
        trackGeo.rotateX(Math.PI * 0.5)
        this.trackGeometries.push(trackGeo)
        trackMesh = new THREE.Mesh(trackGeo, this.trackMat)
        trackMesh.renderOrder = 2
        this.ringsContainer.add(trackMesh)
      }

      this.rings.push({ spec, mesh: trackMesh, spinAngle: 0 })

      for (let i = 0; i < spec.count; i++) {
        const mesh = new THREE.Mesh(this.electronGeo, this.electronMat)
        mesh.renderOrder = 3

        const signBar = new THREE.Mesh(this.minusGeo, this.minusMat)
        signBar.renderOrder = 3
        mesh.add(signBar)

        this.ringsContainer.add(mesh)
        this.electrons.push({
          mesh,
          ringIndex,
          baseAngle: (i / spec.count) * Math.PI * 2,
          staticPos: staticPositions[cursor] ?? new THREE.Vector3(),
          jitterPhase: cursor * 1.67 + 0.35,
        })
        cursor += 1
      }
    }
  }

  private applyPositions(): void {
    const trackFade = 1 - this.staticBlend
    const showTracks = trackFade > 0.015
    if (this.trackMat) {
      this.trackMat.opacity = THEME_STYLES[this.theme].trackOpacity * trackFade
    }

    for (const ring of this.rings) {
      if (!ring.mesh) continue
      ring.mesh.visible = showTracks
      if (showTracks) {
        ring.mesh.rotation.set(
          ring.spec.tiltX * this.tiltBlend,
          0,
          ring.spec.tiltZ * this.tiltBlend,
        )
        ring.mesh.position.y = ring.spec.yOffset * this.tiltBlend
      }
    }

    const jitterScale = JITTER_AMPLITUDE * this.staticBlend
    for (const entry of this.electrons) {
      const ring = this.rings[entry.ringIndex]!
      const angle = entry.baseAngle + ring.spinAngle

      this.tempRingPos.set(
        Math.cos(angle) * ring.spec.radius,
        0,
        Math.sin(angle) * ring.spec.radius,
      )
      this.tempEuler.set(
        ring.spec.tiltX * this.tiltBlend,
        0,
        ring.spec.tiltZ * this.tiltBlend,
      )
      this.tempRingPos.applyEuler(this.tempEuler)
      this.tempRingPos.y += ring.spec.yOffset * this.tiltBlend

      this.tempStaticPos.copy(entry.staticPos)
      if (jitterScale > 0.0005) {
        const t = this.jitterTime * 3.1 + entry.jitterPhase
        this.tempStaticPos.x += Math.sin(t) * jitterScale
        this.tempStaticPos.y += Math.cos(t * 1.19) * jitterScale
        this.tempStaticPos.z += Math.sin(t * 0.87 + 1.4) * jitterScale
      }

      entry.mesh.position.lerpVectors(this.tempRingPos, this.tempStaticPos, this.staticBlend)
    }
  }

  private emitCurrentState(): void {
    this.emitState?.({
      electronCount: this.electronCount,
      layout: this.layout,
      paused: this.paused,
    })
  }
}
