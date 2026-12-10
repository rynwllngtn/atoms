import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import {
  createVolumetricFluidMaterial,
  setVolumetricFluidColors,
  type VolumetricFluidUniforms,
} from '@/engine/fluidShader'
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
const ELECTRON_RADIUS = 0.18
const MAX_STATIC_RADIUS = SPHERE_RADIUS * 0.79
const JITTER_AMPLITUDE = 0.026

const RING_CONFIGS: Readonly<Record<ThomsonElectronCount, readonly RingSpec[]>> = {
  5: [
    { count: 5, radius: 1.62, speed: 1.04 },
  ],
  6: [
    { count: 1, radius: 0, speed: 0 },
    { count: 5, radius: 1.78, speed: 0.94 },
  ],
  17: [
    { count: 1, radius: 0, speed: 0 },
    { count: 5, radius: 1.2, speed: 1.22 },
    { count: 11, radius: 2.2, speed: 0.7 },
  ],
}

const THEME_STYLES: Readonly<
  Record<
    ThemeMode,
    {
      readonly fluidCore: number
      readonly fluidMid: number
      readonly fluidRim: number
      readonly frontOpacity: number
      readonly backOpacity: number
      readonly coreGlowColor: number
      readonly coreGlowOpacity: number
      readonly trackColor: number
      readonly trackOpacity: number
      readonly electronColor: number
      readonly electronEmissive: number
    }
  >
> = {
  dark: {
    fluidCore: 0x9f1239,
    fluidMid: 0xf06584,
    fluidRim: 0xfecdd3,
    frontOpacity: 0.34,
    backOpacity: 0.26,
    coreGlowColor: 0xf06584,
    coreGlowOpacity: 0.32,
    trackColor: 0xfda4af,
    trackOpacity: 0.36,
    electronColor: 0x38bdf8,
    electronEmissive: 0x0c4a6e,
  },
  light: {
    fluidCore: 0x881337,
    fluidMid: 0xe11d48,
    fluidRim: 0xfb7185,
    frontOpacity: 0.25,
    backOpacity: 0.18,
    coreGlowColor: 0xe11d48,
    coreGlowOpacity: 0.18,
    trackColor: 0xbe123c,
    trackOpacity: 0.3,
    electronColor: 0x0369a1,
    electronEmissive: 0x082f49,
  },
}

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
      a.multiplyScalar(0.985)
      if (a.length() > MAX_STATIC_RADIUS) {
        a.setLength(MAX_STATIC_RADIUS)
      }
    }
  }

  return points
}

/**
 * Thomson's model (1904): smooth morph between the popular textbook static
 * plum-pudding picture (corpuscles embedded throughout the animated positive
 * fluid sphere) and the coplanar rotating concentric rings analyzed in
 * J. J. Thomson's original March 1904 paper.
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
  private fluidBackMesh: THREE.Mesh | null = null
  private fluidFrontMesh: THREE.Mesh | null = null
  private trackGeometries: THREE.TorusGeometry[] = []

  private electronGeo: THREE.SphereGeometry | null = null
  private minusGeo: THREE.BoxGeometry | null = null
  private electronMat: THREE.MeshStandardMaterial | null = null
  private minusMat: THREE.MeshBasicMaterial | null = null
  private trackMat: THREE.MeshBasicMaterial | null = null
  private fluidFrontMat: THREE.ShaderMaterial | null = null
  private fluidBackMat: THREE.ShaderMaterial | null = null
  private coreGlowMat: THREE.SpriteMaterial | null = null

  private rings: RingTrackEntry[] = []
  private electrons: ElectronEntry[] = []
  private staticHighlightIndex = 0
  private emitState: ((state: ThomsonState) => void) | null = null

  private readonly tempRingPos = new THREE.Vector3()
  private readonly tempStaticPos = new THREE.Vector3()
  private readonly tempWorldPos = new THREE.Vector3()

  private theme: ThemeMode = 'dark'
  private electronCount: ThomsonElectronCount = 17
  private layout: ThomsonLayout = 'static'
  private staticBlend = 1
  private paused = false
  private jitterTime = 0
  private fluidTime = 0

  public mount(root: THREE.Group, context: ModelMountContext<'thomson'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const assembly = new THREE.Group()
    this.assembly = assembly
    root.add(assembly)

    const style = THEME_STYLES[context.theme]
    const sphereGeo = new THREE.SphereGeometry(SPHERE_RADIUS, 52, 38)

    const coreGlowTex = createRadialGlowTexture(0.06, 0.48, 128)
    const coreGlowMat = new THREE.SpriteMaterial({
      map: coreGlowTex,
      color: style.coreGlowColor,
      transparent: true,
      opacity: style.coreGlowOpacity,
      blending: context.theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    })
    const coreGlow = new THREE.Sprite(coreGlowMat)
    coreGlow.scale.set(SPHERE_RADIUS * 2.1, SPHERE_RADIUS * 2.1, 1)
    coreGlow.renderOrder = 0

    const fluidBaseOptions = {
      phase: 1.4,
      displace: SPHERE_RADIUS * 0.026,
      coreHex: style.fluidCore,
      midHex: style.fluidMid,
      rimHex: style.fluidRim,
      freq: 2.2,
      speed: 0.72,
      edgeSoftness: 0.14,
      thicknessPower: 1.05,
      meniscusStrength: 0.62,
    }

    const fluidBackMat = createVolumetricFluidMaterial({
      ...fluidBaseOptions,
      side: THREE.BackSide,
      opacity: style.backOpacity,
    })
    const fluidBack = new THREE.Mesh(sphereGeo, fluidBackMat)
    fluidBack.renderOrder = 1

    const fluidFrontMat = createVolumetricFluidMaterial({
      ...fluidBaseOptions,
      side: THREE.FrontSide,
      opacity: style.frontOpacity,
    })
    const fluidFront = new THREE.Mesh(sphereGeo, fluidFrontMat)
    fluidFront.renderOrder = 4

    const ringsContainer = new THREE.Group()
    this.ringsContainer = ringsContainer

    this.electronGeo = new THREE.SphereGeometry(ELECTRON_RADIUS, 26, 20)
    this.minusGeo = new THREE.BoxGeometry(ELECTRON_RADIUS * 1.05, 0.044, ELECTRON_RADIUS * 2.08)
    this.electronMat = new THREE.MeshStandardMaterial({
      color: style.electronColor,
      emissive: style.electronEmissive,
      emissiveIntensity: 0.78,
      roughness: 0.22,
      metalness: 0.14,
    })
    this.minusMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
    this.trackMat = new THREE.MeshBasicMaterial({
      color: style.trackColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })

    this.fluidBackMesh = fluidBack
    this.fluidFrontMesh = fluidFront
    this.fluidBackMat = fluidBackMat
    this.fluidFrontMat = fluidFrontMat
    this.coreGlowMat = coreGlowMat

    assembly.add(coreGlow, fluidBack, ringsContainer, fluidFront)

    this.electronCount = 17
    this.layout = 'static'
    this.staticBlend = 1
    this.paused = false
    this.jitterTime = 0
    this.fluidTime = 0

    this.rebuildParticles()
    this.applyPositions()
    this.emitCurrentState()
  }

  public update(delta: number, _elapsed: number): void {
    if (!this.assembly) return

    const damp = 1 - Math.exp(-delta * 8.2)
    const targetStatic = this.layout === 'static' ? 1 : 0
    const staticDiff = targetStatic - this.staticBlend
    this.staticBlend =
      Math.abs(staticDiff) > 0.001 ? this.staticBlend + staticDiff * damp : targetStatic

    if (!this.paused) {
      const spinFactor = 1 - this.staticBlend * 0.92
      if (spinFactor > 0.01) {
        for (const ring of this.rings) {
          ring.spinAngle += delta * ring.spec.speed * spinFactor
        }
      }
      this.jitterTime += delta
      this.fluidTime += delta
      this.assembly.rotation.y += delta * (0.04 + 0.03 * this.staticBlend)
    } else {
      // Keep the positive fluid faintly alive even when paused for inspection
      this.fluidTime += delta * 0.18
    }

    if (this.fluidBackMat && this.fluidFrontMat) {
      ;(this.fluidBackMat.uniforms as VolumetricFluidUniforms).uTime.value = this.fluidTime
      ;(this.fluidFrontMat.uniforms as VolumetricFluidUniforms).uTime.value = this.fluidTime
    }
    if (this.fluidBackMesh && this.fluidFrontMesh) {
      const drift = this.fluidTime * 0.14
      this.fluidBackMesh.rotation.y = drift
      this.fluidFrontMesh.rotation.y = drift
    }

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
      setVolumetricFluidColors(this.fluidFrontMat, style.fluidCore, style.fluidMid, style.fluidRim)
      ;(this.fluidFrontMat.uniforms as VolumetricFluidUniforms).uOpacity.value = style.frontOpacity
    }
    if (this.fluidBackMat) {
      setVolumetricFluidColors(this.fluidBackMat, style.fluidCore, style.fluidMid, style.fluidRim)
      ;(this.fluidBackMat.uniforms as VolumetricFluidUniforms).uOpacity.value = style.backOpacity
    }
    if (this.coreGlowMat) {
      this.coreGlowMat.color.setHex(style.coreGlowColor)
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
        worldPos: [-2.18, 0.42, 0],
        label: 'Fluido positivo',
        detail: 'Meio contínuo difuso',
        swatch: 'var(--swatch-positive)',
        side: 'left',
        originOffset: [-198, -42],
      },
      {
        id: 'thomson-arrangement',
        worldPos: [0, 0, 0],
        label: isStatic ? 'Pudim clássico' : 'Modelo de 1904',
        detail: isStatic
          ? `${this.electronCount} e⁻ · visão didática`
          : `${this.electronCount} e⁻ · anéis ${ringLabel}`,
        swatch: 'var(--accent)',
        side: 'right',
        originOffset: [198, 118],
      },
    ]

    const tracked = isStatic
      ? this.electrons[this.staticHighlightIndex]?.mesh
      : this.electrons[this.electrons.length - 1]?.mesh
    if (tracked) {
      tracked.getWorldPosition(this.tempWorldPos)
      items.push({
        id: 'thomson-electron',
        worldPos: [this.tempWorldPos.x, this.tempWorldPos.y, this.tempWorldPos.z],
        label: 'Elétron (−)',
        detail: isStatic ? 'Incrustado no volume' : 'Corpúsculo girante',
        swatch: 'var(--swatch-electron)',
        side: 'right',
        originOffset: [212, -118],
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
    this.fluidBackMesh = null
    this.fluidFrontMesh = null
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
        const trackGeo = new THREE.TorusGeometry(spec.radius, 0.015, 10, 120)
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

    let bestIndex = 0
    let bestScore = -Infinity
    for (let i = 0; i < this.electrons.length; i++) {
      const pos = this.electrons[i]!.staticPos
      const score = pos.x + pos.y * 0.45
      if (score > bestScore) {
        bestScore = score
        bestIndex = i
      }
    }
    this.staticHighlightIndex = bestIndex
  }

  private applyPositions(): void {
    const trackFade = 1 - this.staticBlend
    const showTracks = trackFade > 0.015
    if (this.trackMat) {
      this.trackMat.opacity = THEME_STYLES[this.theme].trackOpacity * trackFade
    }

    for (const ring of this.rings) {
      if (ring.mesh) {
        ring.mesh.visible = showTracks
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
