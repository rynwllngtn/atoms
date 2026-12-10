import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createRadialGlowTexture } from '@/engine/textures'
import type {
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelMountContext,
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

interface RingEntry {
  readonly spec: RingSpec
  readonly tiltGroup: THREE.Group
  readonly spinGroup: THREE.Group
}

const SPHERE_RADIUS = 2.85
const ELECTRON_RADIUS = 0.2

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
 * Thomson's 1904 model: rotating concentric rings of corpuscles (electrons) embedded
 * in a diffuse, continuous positive fluid sphere. Supports historical shell counts
 * (5, 6, 17) and smooth morphing between 3D volumetric layers and the original 1904
 * coplanar ring plane.
 */
export class ThomsonModel implements AtomicModel<'thomson'> {
  public readonly id = 'thomson' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 3.4, 8.2],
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

  private rings: RingEntry[] = []
  private emitState: ((state: ThomsonState) => void) | null = null

  private electronCount: ThomsonElectronCount = 17
  private layout: ThomsonLayout = 'volumetric'
  private layoutBlend = 1 // 1 = volumetric 3D layers, 0 = coplanar 1904 plane
  private paused = false
  private swayTime = 0

  public mount(root: THREE.Group, context: ModelMountContext<'thomson'>): void {
    this.emitState = context.emitState

    const assembly = new THREE.Group()
    this.assembly = assembly
    root.add(assembly)

    const style = THEME_STYLES[context.theme]
    const sphereGeo = new THREE.SphereGeometry(SPHERE_RADIUS, 48, 36)

    // Soft diffuse volumetric glow filling the interior so the sphere reads as fluid, not hollow glass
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
    this.layoutBlend = 1
    this.paused = false
    this.swayTime = 0

    this.rebuildRings()
    this.emitCurrentState()
  }

  public update(delta: number, _elapsed: number): void {
    if (!this.assembly) return

    const targetBlend = this.layout === 'volumetric' ? 1 : 0
    const diff = targetBlend - this.layoutBlend
    if (Math.abs(diff) > 0.001) {
      this.layoutBlend += diff * (1 - Math.exp(-delta * 8.5))
    } else {
      this.layoutBlend = targetBlend
    }

    for (const ring of this.rings) {
      ring.tiltGroup.rotation.x = ring.spec.tiltX * this.layoutBlend
      ring.tiltGroup.rotation.z = ring.spec.tiltZ * this.layoutBlend
      ring.tiltGroup.position.y = ring.spec.yOffset * this.layoutBlend
      if (!this.paused) {
        ring.spinGroup.rotation.y += delta * ring.spec.speed
      }
    }

    this.assembly.rotation.x = Math.sin(this.swayTime * 0.28) * 0.14 * this.layoutBlend
    if (!this.paused) {
      this.swayTime += delta
      this.assembly.rotation.y += delta * 0.12 * this.layoutBlend
    }
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'primary' || action.type === 'thomson:togglePause') {
      this.paused = !this.paused
      this.emitCurrentState()
    } else if (action.type === 'thomson:toggleLayout') {
      this.layout = this.layout === 'volumetric' ? 'coplanar' : 'volumetric'
      this.emitCurrentState()
    } else if (action.type === 'thomson:setElectronCount') {
      if (this.electronCount !== action.count) {
        this.electronCount = action.count
        this.rebuildRings()
        this.emitCurrentState()
      }
    }
  }

  public setTheme(theme: ThemeMode): void {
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
      this.trackMat.opacity = style.trackOpacity
    }
    if (this.electronMat) {
      this.electronMat.color.setHex(style.electronColor)
      this.electronMat.emissive.setHex(style.electronEmissive)
    }
  }

  public dispose(): void {
    this.clearRingGeometries()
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
    this.rings = []
    this.emitState = null
  }

  private clearRingGeometries(): void {
    for (const geo of this.trackGeometries) {
      geo.dispose()
    }
    this.trackGeometries = []
    this.ringsContainer?.clear()
    this.rings = []
  }

  private rebuildRings(): void {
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

    this.clearRingGeometries()
    const specs = RING_CONFIGS[this.electronCount]

    for (const spec of specs) {
      const tiltGroup = new THREE.Group()
      tiltGroup.rotation.x = spec.tiltX * this.layoutBlend
      tiltGroup.rotation.z = spec.tiltZ * this.layoutBlend
      tiltGroup.position.y = spec.yOffset * this.layoutBlend

      if (spec.radius > 0) {
        const trackGeo = new THREE.TorusGeometry(spec.radius, 0.025, 12, 108)
        this.trackGeometries.push(trackGeo)
        const track = new THREE.Mesh(trackGeo, this.trackMat)
        track.rotation.x = Math.PI * 0.5
        track.renderOrder = 2
        tiltGroup.add(track)
      }

      const spinGroup = new THREE.Group()
      for (let i = 0; i < spec.count; i++) {
        const angle = (i / spec.count) * Math.PI * 2
        const electron = new THREE.Mesh(this.electronGeo, this.electronMat)
        electron.position.set(
          Math.cos(angle) * spec.radius,
          0,
          Math.sin(angle) * spec.radius,
        )
        electron.renderOrder = 3

        const signBar = new THREE.Mesh(this.minusGeo, this.minusMat)
        signBar.renderOrder = 3
        electron.add(signBar)

        spinGroup.add(electron)
      }

      tiltGroup.add(spinGroup)
      this.ringsContainer.add(tiltGroup)
      this.rings.push({ spec, tiltGroup, spinGroup })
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
