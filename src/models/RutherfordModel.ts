import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createRadialGlowTexture } from '@/engine/textures'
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
    orbitOpacity: 0.46,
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
    orbitOpacity: 0.42,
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
 * delicate pinpoint electrons and a whisper-subtle central nuclear spark (~10^-10 m)
 * down to a cohesive positive charge core (+Z, pre-neutron 1911 at ~10^-15 m),
 * plus an interactive simulation of Maxwell's classical radiative spiral collapse.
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
  private radiationGeo: THREE.TorusGeometry | null = null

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
    const glowBlending = context.theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
    const softGlowTex = createRadialGlowTexture(0.06, 0.32, 128)

    // 1. Delicate torus orbits (projector-safe thickness) with pinpoint glowing electrons
    const cloudGroup = new THREE.Group()
    this.cloudGroup = cloudGroup
    container.add(cloudGroup)

    const orbitMat = new THREE.MeshStandardMaterial({
      color: style.orbitColor,
      emissive: style.orbitColor,
      emissiveIntensity: 0.18,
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
        new THREE.TorusGeometry(spec.radius, 0.025, 14, 128),
        orbitMat,
      )
      torus.renderOrder = 1
      group.add(torus)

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
    this.radiationGeo = new THREE.TorusGeometry(0.2, 0.025, 10, 36)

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

        const hue = (0.06 + this.collapseProgress * 0.72) % 1
        this.tempColor.setHSL(hue, 0.92, this.theme === 'dark' ? 0.64 : 0.44)

        for (const orbit of this.orbits) {
          orbit.angle += delta * orbit.speed * speedBoost
          const r = orbit.radius * radiusFactor
          orbit.electron.position.set(Math.cos(orbit.angle) * r, Math.sin(orbit.angle) * r, 0)
          orbit.electron.visible = true

          if (shouldEmit) {
            orbit.electron.getWorldPosition(this.tempWorldPos)
            this.spawnRadiationPulse(
              this.tempWorldPos,
              orbit.group.rotation,
              this.tempColor,
              4.2,
              0.55,
            )
          }
        }

        if (this.cloudGroup) {
          this.cloudGroup.rotation.y += delta * (0.14 + this.collapseProgress * 0.55)
        }
        this.applyVisualState()

        if (this.collapseProgress >= 1) {
          this.collapsePhase = 'collapsed'
          this.tempColor.setHex(this.theme === 'dark' ? 0xfdba74 : 0xea580c)
          this.spawnRadiationPulse(
            new THREE.Vector3(0, 0, 0),
            new THREE.Euler(0, 0, 0),
            this.tempColor,
            11,
            0.78,
          )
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

    if (this.nucleusPinGroup?.visible) {
      const isCollapsed = this.collapsePhase === 'collapsed'
      const baseScale = isCollapsed ? 1.48 : 1
      const rate = isCollapsed ? 5.6 : 2.3
      const amp = isCollapsed ? 0.22 : 0.085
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
    const glowBlending = theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending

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
          offsetX: 60,
          offsetY: -50,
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
            radialOut: true,
            radialDistance: 62,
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
          offsetX: 68,
          offsetY: 64,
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
          radialOut: true,
          radialDistance: 56,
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
          offsetX: 62,
          offsetY: -52,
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
        offsetX: 52,
        offsetY: -46,
      },
    ]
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
    this.nucleusPinGroup = null
    this.radiationGroup = null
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
    const style = THEME_STYLES[this.theme]
    const magnification = Math.pow(10, this.logScale)

    if (this.cloudGroup && this.orbitMat && this.electronCoreMat && this.electronGlowMat) {
      const cloudFade = 1 - smoothstep(0.32, 0.86, this.logScale)
      const isCollapsed = this.collapsePhase === 'collapsed'
      this.cloudGroup.visible = cloudFade > 0.005 && !isCollapsed
      if (this.cloudGroup.visible) {
        this.cloudGroup.scale.setScalar(magnification)
        const guideFade =
          this.collapsePhase === 'collapsing' ? Math.max(0.14, 1 - this.collapseProgress * 1.15) : 1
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
        const collapseBoost = this.collapsePhase === 'collapsed' ? 1.35 : 1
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
