import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import type {
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelMountContext,
  RutherfordCollapsePhase,
  RutherfordState,
  ThemeMode,
} from '@/engine/types'

interface OrbitEntry {
  readonly group: THREE.Group
  readonly torus: THREE.Mesh
  readonly radius: number
  readonly electron: THREE.Mesh
  readonly speed: number
  angle: number
  readonly initialAngle: number
}

interface ScaleWaveRing {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  readonly phaseOffset: number
}

interface RadiationPulse {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  age: number
  readonly lifetime: number
  readonly maxScale: number
}

const MAX_LOG_SCALE = 5 // 10^5 = 100,000x
const MAX_MAGNIFICATION = 100_000
const BASE_ATOM_RADIUS = 2.48
const SWEEP_RATE_PER_SECOND = 1.04
const COLLAPSE_ZOOM_RETURN_RATE = 7.5
const COLLAPSE_DURATION_SECONDS = 2.7
const RADIATION_INTERVAL_SECONDS = 0.068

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
      readonly electronColor: number
      readonly electronEmissive: number
      readonly nucleusPrimary: number
      readonly nucleusSecondary: number
      readonly nucleusEmissive: number
      readonly reticleColor: number
      readonly waveColor: number
    }
  >
> = {
  dark: {
    orbitColor: 0x38bdf8,
    electronColor: 0x7dd3fc,
    electronEmissive: 0x0284c7,
    nucleusPrimary: 0xf97316,
    nucleusSecondary: 0xfb923c,
    nucleusEmissive: 0x7c2d12,
    reticleColor: 0xfb923c,
    waveColor: 0x475569,
  },
  light: {
    orbitColor: 0x0284c7,
    electronColor: 0x0369a1,
    electronEmissive: 0x082f49,
    nucleusPrimary: 0xea580c,
    nucleusSecondary: 0xc2410c,
    nucleusEmissive: 0x431407,
    reticleColor: 0xc2410c,
    waveColor: 0x64748b,
  },
}

function buildPositiveChargeCluster(): readonly { readonly pos: THREE.Vector3; readonly bright: boolean }[] {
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
 * electron cloud (~10^-10 m) to a cohesive positive charge core (+Z, without
 * anachronistic 1932 neutrons at ~10^-15 m), plus an interactive simulation of
 * Maxwell's classical radiative spiral collapse.
 */
export class RutherfordModel implements AtomicModel<'rutherford'> {
  public readonly id = 'rutherford' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 1.25, 9.0],
    target: [0, 0, 0],
  }
  public readonly minDistance = 4.2
  public readonly maxDistance = 18

  private container: THREE.Group | null = null
  private cloudGroup: THREE.Group | null = null
  private nucleusGroup: THREE.Group | null = null
  private reticleGroup: THREE.Group | null = null
  private radiationGroup: THREE.Group | null = null
  private radiationGeo: THREE.TorusGeometry | null = null

  private orbitMat: THREE.MeshStandardMaterial | null = null
  private electronMat: THREE.MeshStandardMaterial | null = null
  private nucleusPrimaryMat: THREE.MeshStandardMaterial | null = null
  private nucleusSecondaryMat: THREE.MeshStandardMaterial | null = null
  private reticleMat: THREE.MeshBasicMaterial | null = null

  private orbits: OrbitEntry[] = []
  private waveRings: ScaleWaveRing[] = []
  private radiationPulses: RadiationPulse[] = []
  private emitState: ((state: RutherfordState) => void) | null = null
  private readonly tempWorldPos = new THREE.Vector3()
  private readonly tempColor = new THREE.Color()

  private theme: ThemeMode = 'dark'
  private logScale = 0
  private sweeping = false
  private sweepTarget: 'atom' | 'nucleus' = 'nucleus'
  private collapsePhase: RutherfordCollapsePhase = 'orbiting'
  private collapseProgress = 0
  private radiationCooldown = 0

  public mount(root: THREE.Group, context: ModelMountContext<'rutherford'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const container = new THREE.Group()
    this.container = container
    root.add(container)

    const style = THEME_STYLES[context.theme]

    // 1. Electron orbits built with thick TorusGeometry (never 1px THREE.Line)
    const cloudGroup = new THREE.Group()
    this.cloudGroup = cloudGroup
    container.add(cloudGroup)

    const orbitMat = new THREE.MeshStandardMaterial({
      color: style.orbitColor,
      emissive: style.orbitColor,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.1,
      transparent: true,
      opacity: 0.8,
    })
    const electronMat = new THREE.MeshStandardMaterial({
      color: style.electronColor,
      emissive: style.electronEmissive,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 1,
    })
    const electronGeo = new THREE.SphereGeometry(0.16, 24, 18)

    this.orbits = ORBIT_SPECS.map((spec) => {
      const group = new THREE.Group()
      group.rotation.set(spec.rotX, spec.rotY, spec.rotZ)

      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius, 0.03, 14, 128),
        orbitMat,
      )
      group.add(torus)

      const electron = new THREE.Mesh(electronGeo, electronMat)
      electron.position.set(
        Math.cos(spec.initialAngle) * spec.radius,
        Math.sin(spec.initialAngle) * spec.radius,
        0,
      )
      group.add(electron)

      cloudGroup.add(group)
      return {
        group,
        torus,
        radius: spec.radius,
        electron,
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
      nucleusGroup.add(mesh)
    }

    // 3. Center locator reticle rendered while the true nucleus is sub-pixel
    const reticleGroup = new THREE.Group()
    this.reticleGroup = reticleGroup
    container.add(reticleGroup)

    const reticleMat = new THREE.MeshBasicMaterial({
      color: style.reticleColor,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
    const reticleRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 12, 48), reticleMat)
    const reticleDot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), reticleMat)
    const tickGeoH = new THREE.BoxGeometry(0.18, 0.03, 0.03)
    const tickGeoV = new THREE.BoxGeometry(0.03, 0.18, 0.03)
    const tickLeft = new THREE.Mesh(tickGeoH, reticleMat)
    tickLeft.position.x = -0.52
    const tickRight = new THREE.Mesh(tickGeoH, reticleMat)
    tickRight.position.x = 0.52
    const tickTop = new THREE.Mesh(tickGeoV, reticleMat)
    tickTop.position.y = 0.52
    const tickBottom = new THREE.Mesh(tickGeoV, reticleMat)
    tickBottom.position.y = -0.52
    reticleGroup.add(reticleRing, reticleDot, tickLeft, tickRight, tickTop, tickBottom)

    // 4. Decade reference rings while crossing orders of magnitude of empty void
    const waveGeo = new THREE.TorusGeometry(1, 0.025, 10, 80)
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

    // 5. Continuous-spectrum electromagnetic wave pulses during Maxwell spiral collapse
    const radiationGroup = new THREE.Group()
    this.radiationGroup = radiationGroup
    container.add(radiationGroup)
    this.radiationGeo = new THREE.TorusGeometry(0.2, 0.026, 10, 36)

    this.orbitMat = orbitMat
    this.electronMat = electronMat
    this.nucleusPrimaryMat = nucleusPrimaryMat
    this.nucleusSecondaryMat = nucleusSecondaryMat
    this.reticleMat = reticleMat

    this.logScale = 0
    this.sweeping = false
    this.sweepTarget = 'nucleus'
    this.collapsePhase = 'orbiting'
    this.collapseProgress = 0
    this.radiationCooldown = 0
    this.applyVisualState()
    this.emitCurrentState()
  }

  public update(delta: number, elapsed: number): void {
    // Logarithmic magnification sweep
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

    // Maxwell radiative collapse simulation (pulls smoothly back to 1x first if zoomed in)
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
        const speedBoost = 1 + 6.2 * this.collapseProgress * this.collapseProgress

        this.cloudGroup?.updateMatrixWorld(true)
        this.radiationCooldown -= delta
        const shouldEmit = this.radiationCooldown <= 0 && this.collapseProgress < 0.96
        if (shouldEmit) {
          this.radiationCooldown = RADIATION_INTERVAL_SECONDS
        }

        // Sweep hue continuously across warm -> cyan -> violet to depict continuous emission spectrum
        const hue = (0.06 + this.collapseProgress * 0.72) % 1
        this.tempColor.setHSL(hue, 0.92, this.theme === 'dark' ? 0.64 : 0.44)

        for (const orbit of this.orbits) {
          orbit.angle += delta * orbit.speed * speedBoost
          const r = orbit.radius * radiusFactor
          orbit.electron.position.set(Math.cos(orbit.angle) * r, Math.sin(orbit.angle) * r, 0)
          orbit.electron.visible = true

          if (shouldEmit) {
            orbit.electron.getWorldPosition(this.tempWorldPos)
            this.spawnRadiationPulse(this.tempWorldPos, orbit.group.rotation, this.tempColor, 4.2, 0.55)
          }
        }

        if (this.cloudGroup) {
          this.cloudGroup.rotation.y += delta * (0.14 + this.collapseProgress * 0.55)
        }
        this.applyVisualState()

        if (this.collapseProgress >= 1) {
          this.collapsePhase = 'collapsed'
          this.tempColor.setHex(this.theme === 'dark' ? 0xfdba74 : 0xea580c)
          this.spawnRadiationPulse(new THREE.Vector3(0, 0, 0), new THREE.Euler(0, 0, 0), this.tempColor, 11, 0.78)
          this.spawnRadiationPulse(
            new THREE.Vector3(0, 0, 0),
            new THREE.Euler(Math.PI * 0.5, 0, 0),
            this.tempColor,
            11,
            0.78,
          )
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

    // Animate transient Maxwell radiation rings
    for (let i = this.radiationPulses.length - 1; i >= 0; i--) {
      const pulse = this.radiationPulses[i]!
      pulse.age += delta
      const p = pulse.age / pulse.lifetime
      if (p >= 1) {
        this.radiationGroup?.remove(pulse.mesh)
        pulse.material.dispose()
        this.radiationPulses.splice(i, 1)
        continue
      }
      pulse.mesh.scale.setScalar(0.6 + p * pulse.maxScale)
      pulse.material.opacity = (1 - p) * (1 - p) * 0.78
    }

    if (this.nucleusGroup?.visible) {
      this.nucleusGroup.rotation.y += delta * 0.36
      this.nucleusGroup.rotation.x += delta * 0.15
    }

    if (this.reticleGroup?.visible) {
      const rate = this.collapsePhase === 'collapsed' ? 6.2 : 3.0
      const amp = this.collapsePhase === 'collapsed' ? 0.16 : 0.08
      this.reticleGroup.scale.setScalar(1 + Math.sin(elapsed * rate) * amp)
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
      this.clearRadiationPulses()
      this.collapsePhase = 'collapsing'
      this.collapseProgress = 0
      this.radiationCooldown = 0
      for (const orbit of this.orbits) {
        orbit.electron.visible = true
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
    const style = THEME_STYLES[theme]
    if (this.orbitMat) {
      this.orbitMat.color.setHex(style.orbitColor)
      this.orbitMat.emissive.setHex(style.orbitColor)
    }
    if (this.electronMat) {
      this.electronMat.color.setHex(style.electronColor)
      this.electronMat.emissive.setHex(style.electronEmissive)
    }
    if (this.nucleusPrimaryMat) {
      this.nucleusPrimaryMat.color.setHex(style.nucleusPrimary)
      this.nucleusPrimaryMat.emissive.setHex(style.nucleusEmissive)
    }
    if (this.nucleusSecondaryMat) {
      this.nucleusSecondaryMat.color.setHex(style.nucleusSecondary)
      this.nucleusSecondaryMat.emissive.setHex(style.nucleusEmissive)
    }
    if (this.reticleMat) {
      this.reticleMat.color.setHex(style.reticleColor)
    }
    for (const wave of this.waveRings) {
      wave.material.color.setHex(style.waveColor)
    }
  }

  public dispose(): void {
    this.radiationPulses = []
    if (this.container) {
      disposeObjectTree(this.container)
      this.container = null
    }
    this.radiationGeo?.dispose()
    this.radiationGeo = null
    this.cloudGroup = null
    this.nucleusGroup = null
    this.reticleGroup = null
    this.radiationGroup = null
    this.orbitMat = null
    this.electronMat = null
    this.nucleusPrimaryMat = null
    this.nucleusSecondaryMat = null
    this.reticleMat = null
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
    this.clearRadiationPulses()
    for (const orbit of this.orbits) {
      orbit.angle = orbit.initialAngle
      orbit.electron.position.set(
        Math.cos(orbit.angle) * orbit.radius,
        Math.sin(orbit.angle) * orbit.radius,
        0,
      )
      orbit.electron.visible = true
      orbit.torus.visible = true
    }
  }

  private clearRadiationPulses(): void {
    for (const pulse of this.radiationPulses) {
      this.radiationGroup?.remove(pulse.mesh)
      pulse.material.dispose()
    }
    this.radiationPulses = []
  }

  private spawnRadiationPulse(
    position: THREE.Vector3,
    rotation: THREE.Euler,
    color: THREE.Color,
    maxScale: number,
    lifetime: number,
  ): void {
    if (!this.radiationGroup || !this.radiationGeo) return
    const material = new THREE.MeshBasicMaterial({
      color: color.clone(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.radiationGeo, material)
    mesh.position.copy(position)
    mesh.rotation.copy(rotation)
    this.radiationGroup.add(mesh)
    this.radiationPulses.push({ mesh, material, age: 0, lifetime, maxScale })
  }

  private applyVisualState(): void {
    const magnification = Math.pow(10, this.logScale)

    if (this.cloudGroup && this.orbitMat && this.electronMat) {
      const cloudFade = 1 - smoothstep(0.32, 0.86, this.logScale)
      const isCollapsed = this.collapsePhase === 'collapsed'
      this.cloudGroup.visible = cloudFade > 0.005 && !isCollapsed
      if (this.cloudGroup.visible) {
        this.cloudGroup.scale.setScalar(magnification)
        const guideFade =
          this.collapsePhase === 'collapsing' ? Math.max(0.14, 1 - this.collapseProgress * 1.15) : 1
        this.orbitMat.opacity = 0.8 * cloudFade * guideFade
        this.electronMat.opacity = cloudFade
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

    if (this.reticleGroup && this.reticleMat) {
      const reticleFade = 1 - smoothstep(3.15, 4.15, this.logScale)
      this.reticleGroup.visible = reticleFade > 0.01
      if (this.reticleGroup.visible) {
        this.reticleMat.opacity = 0.88 * reticleFade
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
        wave.material.opacity = envelope * 0.34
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
