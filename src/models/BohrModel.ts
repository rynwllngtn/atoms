import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createLabelSpriteTexture, createRadialGlowTexture } from '@/engine/textures'
import {
  createWavePacketGeometry,
  createWavePacketMaterial,
  type WavePacketUniforms,
} from '@/engine/wavePacket'
import {
  BOHR_LEVEL_ENERGY_EV,
  BOHR_SPECTRAL_LINES,
  type AtomicModel,
  type BohrLevel,
  type BohrSpectralLine,
  type BohrState,
  type BohrTransition,
  type CameraPreset,
  type ModelAction,
  type ModelMountContext,
  type SceneAnnotation,
  type SpectralRegion,
  type ThemeMode,
} from '@/engine/types'

interface OutgoingPhoton {
  readonly group: THREE.Group
  readonly origin: THREE.Vector3
  readonly direction: THREE.Vector3
  readonly waveMat: THREE.ShaderMaterial
  readonly glowMat: THREE.SpriteMaterial
  age: number
  readonly lifetime: number
}

interface IncomingPhoton {
  readonly group: THREE.Group
  readonly startPos: THREE.Vector3
  readonly endPos: THREE.Vector3
  readonly waveMat: THREE.ShaderMaterial
  readonly glowMat: THREE.SpriteMaterial
  readonly transition: BohrTransition
  age: number
  readonly duration: number
}

interface JumpPulse {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  age: number
  readonly lifetime: number
}

const LEVELS: readonly BohrLevel[] = [1, 2, 3, 4]

/** Visually compressed radii so n=1 stays readable on 4:3 projectors (true scaling r_n = n^2 * a_0). */
const SHELL_RADIUS: Readonly<Record<BohrLevel, number>> = {
  1: 1.12,
  2: 1.9,
  3: 2.72,
  4: 3.56,
}

const ANGULAR_SPEED: Readonly<Record<BohrLevel, number>> = {
  1: 2.55,
  2: 1.72,
  3: 1.24,
  4: 0.94,
}

const GROUND_LEVEL: BohrLevel = 1

const NEXT_EXCITATION_LEVEL: Readonly<Record<BohrLevel, BohrLevel>> = {
  1: 2,
  2: 3,
  3: 4,
  4: 2,
}

const REGION_WAVE_SPECS: Readonly<
  Record<SpectralRegion, { readonly length: number; readonly amplitude: number; readonly cycles: number; readonly tubeRadius: number; readonly samples: number }>
> = {
  UV: { length: 0.98, amplitude: 0.1, cycles: 5.4, tubeRadius: 0.013, samples: 64 },
  'Visível': { length: 1.08, amplitude: 0.115, cycles: 3.8, tubeRadius: 0.0135, samples: 56 },
  IV: { length: 1.18, amplitude: 0.12, cycles: 2.5, tubeRadius: 0.0135, samples: 48 },
}

const LINE_BY_KEY: Readonly<Record<string, BohrSpectralLine>> = Object.fromEntries(
  BOHR_SPECTRAL_LINES.map((line) => [line.key, line]),
)

const THEME_STYLES: Readonly<
  Record<
    ThemeMode,
    {
      readonly orbitInactive: number
      readonly orbitInactiveOpacity: number
      readonly orbitActive: number
      readonly electronCore: number
      readonly electronGlow: number
      readonly electronGlowOpacity: number
      readonly nucleusCore: number
      readonly nucleusInnerGlow: number
      readonly nucleusOuterGlow: number
      readonly nucleusInnerOpacity: number
      readonly nucleusOuterOpacity: number
      readonly labelBg: string
      readonly labelBorderInactive: string
      readonly labelTextInactive: string
      readonly labelBorderActive: string
      readonly labelTextActive: string
    }
  >
> = {
  dark: {
    orbitInactive: 0x475569,
    orbitInactiveOpacity: 0.36,
    orbitActive: 0x22c7e0,
    electronCore: 0xe0f2fe,
    electronGlow: 0x22c7e0,
    electronGlowOpacity: 0.56,
    nucleusCore: 0xfff7ed,
    nucleusInnerGlow: 0xf97316,
    nucleusOuterGlow: 0xfb923c,
    nucleusInnerOpacity: 0.62,
    nucleusOuterOpacity: 0.2,
    labelBg: 'rgba(8, 13, 25, 0.86)',
    labelBorderInactive: 'rgba(148, 163, 184, 0.32)',
    labelTextInactive: '#cbd5e1',
    labelBorderActive: '#22c7e0',
    labelTextActive: '#67e8f9',
  },
  light: {
    orbitInactive: 0x64748b,
    orbitInactiveOpacity: 0.36,
    orbitActive: 0x0e7490,
    electronCore: 0x0891b2,
    electronGlow: 0x0e7490,
    electronGlowOpacity: 0.34,
    nucleusCore: 0xc2410c,
    nucleusInnerGlow: 0xea580c,
    nucleusOuterGlow: 0xf97316,
    nucleusInnerOpacity: 0.44,
    nucleusOuterOpacity: 0.16,
    labelBg: 'rgba(255, 255, 255, 0.92)',
    labelBorderInactive: 'rgba(51, 65, 85, 0.28)',
    labelTextInactive: '#334155',
    labelBorderActive: '#0e7490',
    labelTextActive: '#0e7490',
  },
}

const ABSORPTION_FLIGHT_SECONDS = 0.34
const EXCITED_DWELL_SECONDS = 1.15
const EMISSION_LIFETIME_SECONDS = 1.25
const EMISSION_SPEED = 4.35
const PULSE_LIFETIME_SECONDS = 0.38
const LABEL_ANGLE = -Math.PI * 0.25

function buildTransition(
  from: BohrLevel,
  to: BohrLevel,
  pending: boolean,
  theme: ThemeMode,
): BohrTransition {
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  const key = `${low}-${high}`
  const line = LINE_BY_KEY[key]!
  return {
    key,
    kind: to > from ? 'absorption' : 'emission',
    pending,
    from,
    to,
    wavelengthNm: line.wavelengthNm,
    deltaEv: line.deltaEv,
    region: line.region,
    series: line.series,
    colorHex: theme === 'dark' ? line.darkHex : line.lightHex,
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Bohr quantized-orbit model (1913): slim concentric TorusGeometry shells (n=1..4)
 * carrying forward Rutherford's pinpoint luminous nucleus and electron scale, paired
 * with single-frame instantaneous quantum jumps and Gaussian wave-packet photons
 * whose spatial frequency reflects spectral energy (UV > Visible > IR).
 */
export class BohrModel implements AtomicModel<'bohr'> {
  public readonly id = 'bohr' as const
  public readonly defaultCamera: CameraPreset = {
    position: [0, 3.6, 10.4],
    target: [0, 0, 0],
  }
  public readonly minDistance = 5
  public readonly maxDistance = 20

  private planeGroup: THREE.Group | null = null
  private nucleusGroup: THREE.Group | null = null
  private orbitMaterials: Record<BohrLevel, THREE.MeshStandardMaterial> | null = null
  private labelMaterials: Record<BohrLevel, THREE.SpriteMaterial> | null = null
  private electronMesh: THREE.Mesh | null = null
  private electronCoreMat: THREE.MeshBasicMaterial | null = null
  private electronGlowMat: THREE.SpriteMaterial | null = null
  private nucleusCoreMat: THREE.MeshBasicMaterial | null = null
  private nucleusInnerGlowMat: THREE.SpriteMaterial | null = null
  private nucleusOuterGlowMat: THREE.SpriteMaterial | null = null
  private glowTexture: THREE.CanvasTexture | null = null
  private waveGeometries: Record<SpectralRegion, THREE.TubeGeometry> | null = null
  private pulseGeo: THREE.TorusGeometry | null = null

  private outgoingPhotons: OutgoingPhoton[] = []
  private incomingPhoton: IncomingPhoton | null = null
  private pulses: JumpPulse[] = []
  private emitState: ((state: BohrState) => void) | null = null
  private readonly tempWorldPos = new THREE.Vector3()

  private theme: ThemeMode = 'dark'
  private level: BohrLevel = GROUND_LEVEL
  private decayTimer: number | null = null
  private nextAutoLevel: BohrLevel = 2
  private electronAngle = 0.45
  private lastTransition: BohrTransition | null = null

  public mount(root: THREE.Group, context: ModelMountContext<'bohr'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const planeGroup = new THREE.Group()
    planeGroup.rotation.x = -Math.PI * 0.5
    this.planeGroup = planeGroup
    root.add(planeGroup)

    const isDark = context.theme === 'dark'
    const style = THEME_STYLES[context.theme]
    const glowBlending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending
    const glowTexture = createRadialGlowTexture(0.06, 0.32, 128)
    this.glowTexture = glowTexture

    this.waveGeometries = {
      UV: createWavePacketGeometry(REGION_WAVE_SPECS.UV),
      'Visível': createWavePacketGeometry(REGION_WAVE_SPECS['Visível']),
      IV: createWavePacketGeometry(REGION_WAVE_SPECS.IV),
    }
    this.pulseGeo = new THREE.TorusGeometry(0.11, 0.01, 10, 48)

    // Pinpoint luminous nucleus echoing Rutherford's sub-pixel nuclear spark
    const nucleusGroup = new THREE.Group()
    const nucleusCoreMat = new THREE.MeshBasicMaterial({
      color: style.nucleusCore,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    })
    const nucleusCore = new THREE.Mesh(new THREE.SphereGeometry(0.048, 20, 14), nucleusCoreMat)
    nucleusCore.renderOrder = 4

    const nucleusInnerGlowMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: style.nucleusInnerGlow,
      transparent: true,
      opacity: style.nucleusInnerOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const nucleusInnerGlow = new THREE.Sprite(nucleusInnerGlowMat)
    nucleusInnerGlow.scale.set(0.38, 0.38, 1)
    nucleusInnerGlow.renderOrder = 3

    const nucleusOuterGlowMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: style.nucleusOuterGlow,
      transparent: true,
      opacity: style.nucleusOuterOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const nucleusOuterGlow = new THREE.Sprite(nucleusOuterGlowMat)
    nucleusOuterGlow.scale.set(0.96, 0.96, 1)
    nucleusOuterGlow.renderOrder = 2

    nucleusGroup.add(nucleusOuterGlow, nucleusInnerGlow, nucleusCore)
    planeGroup.add(nucleusGroup)
    this.nucleusGroup = nucleusGroup
    this.nucleusCoreMat = nucleusCoreMat
    this.nucleusInnerGlowMat = nucleusInnerGlowMat
    this.nucleusOuterGlowMat = nucleusOuterGlowMat

    // Slim concentric quantized orbital shells (n = 1..4)
    const orbitMaterials = {} as Record<BohrLevel, THREE.MeshStandardMaterial>
    const labelMaterials = {} as Record<BohrLevel, THREE.SpriteMaterial>

    for (const n of LEVELS) {
      const mat = new THREE.MeshStandardMaterial({
        color: style.orbitInactive,
        emissive: 0x000000,
        emissiveIntensity: 0.38,
        roughness: 0.35,
        metalness: 0.08,
        transparent: true,
        opacity: style.orbitInactiveOpacity,
        depthWrite: false,
      })
      orbitMaterials[n] = mat
      const radius = SHELL_RADIUS[n]
      const shell = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 12, 144), mat)
      shell.renderOrder = 1
      planeGroup.add(shell)

      const labelMat = new THREE.SpriteMaterial({
        transparent: true,
        depthWrite: false,
      })
      labelMaterials[n] = labelMat
      const labelSprite = new THREE.Sprite(labelMat)
      labelSprite.position.set(
        Math.cos(LABEL_ANGLE) * radius,
        Math.sin(LABEL_ANGLE) * radius,
        0.16,
      )
      labelSprite.scale.set(0.62, 0.28, 1)
      labelSprite.renderOrder = 3
      planeGroup.add(labelSprite)
    }

    this.orbitMaterials = orbitMaterials
    this.labelMaterials = labelMaterials

    // Pinpoint glowing electron matching Rutherford's apparent scale
    const electronCoreMat = new THREE.MeshBasicMaterial({
      color: style.electronCore,
    })
    const electronMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), electronCoreMat)
    electronMesh.renderOrder = 4
    const electronGlowMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: style.electronGlow,
      transparent: true,
      opacity: style.electronGlowOpacity,
      blending: glowBlending,
      depthWrite: false,
    })
    const glowSprite = new THREE.Sprite(electronGlowMat)
    glowSprite.scale.set(0.48, 0.48, 1)
    glowSprite.renderOrder = 3
    electronMesh.add(glowSprite)

    planeGroup.add(electronMesh)
    this.electronMesh = electronMesh
    this.electronCoreMat = electronCoreMat
    this.electronGlowMat = electronGlowMat

    this.level = GROUND_LEVEL
    this.decayTimer = null
    this.nextAutoLevel = 2
    this.electronAngle = 0.45
    this.lastTransition = null
    this.positionElectronOnCurrentShell()
    this.updateOrbitHighlights()
    this.emitCurrentState()
  }

  public update(delta: number, elapsed: number): void {
    if (!this.planeGroup) return

    this.electronAngle += delta * ANGULAR_SPEED[this.level]
    this.positionElectronOnCurrentShell()

    if (this.nucleusGroup) {
      this.nucleusGroup.scale.setScalar(1 + Math.sin(elapsed * 2.3) * 0.08)
    }

    const haloBase = this.theme === 'dark' ? 0.24 : 0.12

    if (this.incomingPhoton) {
      const incoming = this.incomingPhoton
      incoming.age += delta
      const progress = Math.min(incoming.age / incoming.duration, 1)
      incoming.group.position.lerpVectors(incoming.startPos, incoming.endPos, progress)

      const fade = smoothstep(0, 0.16, progress) * (1 - smoothstep(0.88, 1, progress) * 0.35)
      const uniforms = incoming.waveMat.uniforms as WavePacketUniforms
      uniforms.uOpacity.value = fade
      uniforms.uPhase.value += delta * 24
      incoming.glowMat.opacity = fade * haloBase

      if (progress >= 1) {
        this.completeIncomingAbsorption()
      }
    } else if (this.decayTimer !== null) {
      this.decayTimer -= delta
      if (this.decayTimer <= 0) {
        this.decayTimer = null
        if (this.level > GROUND_LEVEL) {
          this.performImmediateEmission(this.level, GROUND_LEVEL)
        }
      }
    }

    for (let i = this.outgoingPhotons.length - 1; i >= 0; i--) {
      const photon = this.outgoingPhotons[i]!
      photon.age += delta
      const progress = photon.age / photon.lifetime
      if (progress >= 1) {
        this.removeOutgoingPhoton(i)
        continue
      }
      const distance = 0.34 + photon.age * EMISSION_SPEED
      photon.group.position.copy(photon.origin).addScaledVector(photon.direction, distance)

      const fadeIn = smoothstep(0, 0.07, progress)
      const fadeOut = 1 - Math.pow(progress, 1.8)
      const alpha = fadeIn * fadeOut
      const uniforms = photon.waveMat.uniforms as WavePacketUniforms
      uniforms.uOpacity.value = alpha
      uniforms.uPhase.value += delta * 24
      photon.glowMat.opacity = alpha * haloBase
    }

    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i]!
      pulse.age += delta
      const progress = pulse.age / pulse.lifetime
      if (progress >= 1) {
        this.planeGroup.remove(pulse.mesh)
        pulse.material.dispose()
        this.pulses.splice(i, 1)
        continue
      }
      pulse.mesh.scale.setScalar(1 + progress * 2.4)
      pulse.material.opacity = (1 - progress) * 0.62
    }
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'primary') {
      const target = this.nextAutoLevel
      this.nextAutoLevel = NEXT_EXCITATION_LEVEL[target]
      this.requestLevel(target)
    } else if (action.type === 'bohr:setLevel') {
      if (action.level > GROUND_LEVEL) {
        this.nextAutoLevel = NEXT_EXCITATION_LEVEL[action.level]
      }
      this.requestLevel(action.level)
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme
    const isDark = theme === 'dark'
    const style = THEME_STYLES[theme]
    const glowBlending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending

    if (this.electronCoreMat) {
      this.electronCoreMat.color.setHex(style.electronCore)
    }
    if (this.electronGlowMat) {
      this.electronGlowMat.color.setHex(style.electronGlow)
      this.electronGlowMat.opacity = style.electronGlowOpacity
      this.electronGlowMat.blending = glowBlending
      this.electronGlowMat.needsUpdate = true
    }
    if (this.nucleusCoreMat) {
      this.nucleusCoreMat.color.setHex(style.nucleusCore)
    }
    if (this.nucleusInnerGlowMat) {
      this.nucleusInnerGlowMat.color.setHex(style.nucleusInnerGlow)
      this.nucleusInnerGlowMat.opacity = style.nucleusInnerOpacity
      this.nucleusInnerGlowMat.blending = glowBlending
      this.nucleusInnerGlowMat.needsUpdate = true
    }
    if (this.nucleusOuterGlowMat) {
      this.nucleusOuterGlowMat.color.setHex(style.nucleusOuterGlow)
      this.nucleusOuterGlowMat.opacity = style.nucleusOuterOpacity
      this.nucleusOuterGlowMat.blending = glowBlending
      this.nucleusOuterGlowMat.needsUpdate = true
    }
    if (this.lastTransition) {
      this.lastTransition = buildTransition(
        this.lastTransition.from,
        this.lastTransition.to,
        this.lastTransition.pending,
        theme,
      )
      this.emitCurrentState()
    }
    this.updateOrbitHighlights()
  }

  public getAnnotations(): readonly SceneAnnotation[] {
    const items: SceneAnnotation[] = [
      {
        id: 'bohr-nucleus',
        worldPos: [0, 0, 0],
        label: 'Núcleo (+Z)',
        detail: 'Centro positivo',
        swatch: '#f58231',
        side: 'left',
        originOffset: [-176, 118],
      },
    ]

    if (this.electronMesh) {
      this.electronMesh.getWorldPosition(this.tempWorldPos)
      const energy = BOHR_LEVEL_ENERGY_EV[this.level].toFixed(2).replace('.', ',')
      items.push({
        id: 'bohr-electron',
        worldPos: [this.tempWorldPos.x, this.tempWorldPos.y, this.tempWorldPos.z],
        label: 'Elétron (−)',
        detail: `n=${this.level} · ${energy} eV`,
        swatch: 'var(--accent)',
        side: 'right',
        originOffset: [226, -124],
      })
    }

    return items
  }

  public dispose(): void {
    this.outgoingPhotons = []
    this.incomingPhoton = null
    this.decayTimer = null
    this.pulses = []
    if (this.planeGroup) {
      disposeObjectTree(this.planeGroup)
      this.planeGroup = null
    }
    if (this.waveGeometries) {
      this.waveGeometries.UV.dispose()
      this.waveGeometries['Visível'].dispose()
      this.waveGeometries.IV.dispose()
      this.waveGeometries = null
    }
    this.pulseGeo?.dispose()
    this.glowTexture?.dispose()
    this.pulseGeo = null
    this.glowTexture = null
    this.nucleusGroup = null
    this.orbitMaterials = null
    this.labelMaterials = null
    this.electronMesh = null
    this.electronCoreMat = null
    this.electronGlowMat = null
    this.nucleusCoreMat = null
    this.nucleusInnerGlowMat = null
    this.nucleusOuterGlowMat = null
    this.emitState = null
  }

  private requestLevel(target: BohrLevel): void {
    if (this.incomingPhoton) {
      this.cancelIncomingAbsorption()
    }
    if (target === this.level) {
      if (target > GROUND_LEVEL) {
        this.decayTimer = EXCITED_DWELL_SECONDS
      }
      this.emitCurrentState()
      return
    }

    this.decayTimer = null
    const from = this.level
    if (target < from) {
      this.performImmediateEmission(from, target)
      if (target > GROUND_LEVEL) {
        this.decayTimer = EXCITED_DWELL_SECONDS
      }
      return
    }

    const transition = buildTransition(from, target, true, this.theme)
    const interceptAngle = this.electronAngle + ANGULAR_SPEED[from] * ABSORPTION_FLIGHT_SECONDS
    const radialDir = new THREE.Vector3(Math.cos(interceptAngle), Math.sin(interceptAngle), 0)
    const startPos = radialDir.clone().multiplyScalar(SHELL_RADIUS[4] + 2.35)
    const endPos = radialDir.clone().multiplyScalar(SHELL_RADIUS[from] + 0.34)

    const photonVisual = this.createPhotonVisual(transition.colorHex, transition.region)
    photonVisual.group.position.copy(startPos)
    // Point local +X inward toward the intercepting electron
    photonVisual.group.rotation.z = interceptAngle + Math.PI
    this.planeGroup?.add(photonVisual.group)

    this.incomingPhoton = {
      group: photonVisual.group,
      startPos,
      endPos,
      waveMat: photonVisual.waveMat,
      glowMat: photonVisual.glowMat,
      transition,
      age: 0,
      duration: ABSORPTION_FLIGHT_SECONDS,
    }
    this.lastTransition = transition
    this.emitCurrentState()
  }

  private performImmediateEmission(from: BohrLevel, to: BohrLevel): void {
    const jumpAngle = this.electronAngle
    const originPos = new THREE.Vector3(
      Math.cos(jumpAngle) * SHELL_RADIUS[from],
      Math.sin(jumpAngle) * SHELL_RADIUS[from],
      0,
    )
    const transition = buildTransition(from, to, false, this.theme)

    // Instant single-frame radius snap (zero intermediate radial glide)
    this.level = to
    this.positionElectronOnCurrentShell()
    this.updateOrbitHighlights()
    this.lastTransition = transition

    const landingPos = new THREE.Vector3(
      Math.cos(jumpAngle) * SHELL_RADIUS[to],
      Math.sin(jumpAngle) * SHELL_RADIUS[to],
      0,
    )
    this.spawnPulse(originPos, transition.colorHex)
    this.spawnPulse(landingPos, transition.colorHex)
    this.spawnOutgoingPhoton(landingPos, jumpAngle, transition.colorHex, transition.region)
    this.emitCurrentState()
  }

  private cancelIncomingAbsorption(): void {
    if (!this.incomingPhoton) return
    this.planeGroup?.remove(this.incomingPhoton.group)
    this.incomingPhoton.waveMat.dispose()
    this.incomingPhoton.glowMat.dispose()
    this.incomingPhoton = null
  }

  private completeIncomingAbsorption(): void {
    const incoming = this.incomingPhoton
    if (!incoming) return
    this.cancelIncomingAbsorption()

    const finalized = buildTransition(
      incoming.transition.from,
      incoming.transition.to,
      false,
      this.theme,
    )
    this.level = finalized.to
    this.decayTimer = this.level > GROUND_LEVEL ? EXCITED_DWELL_SECONDS : null
    this.positionElectronOnCurrentShell()
    this.updateOrbitHighlights()
    this.lastTransition = finalized

    const landingPos = new THREE.Vector3(
      Math.cos(this.electronAngle) * SHELL_RADIUS[this.level],
      Math.sin(this.electronAngle) * SHELL_RADIUS[this.level],
      0,
    )
    this.spawnPulse(landingPos, finalized.colorHex)
    this.emitCurrentState()
  }

  private createPhotonVisual(
    colorHex: string,
    region: SpectralRegion,
  ): {
    group: THREE.Group
    waveMat: THREE.ShaderMaterial
    glowMat: THREE.SpriteMaterial
  } {
    const isDark = this.theme === 'dark'
    const spec = REGION_WAVE_SPECS[region]
    const group = new THREE.Group()

    const waveMat = createWavePacketMaterial(colorHex, spec.cycles, isDark, 0)
    const waveMesh = new THREE.Mesh(this.waveGeometries![region], waveMat)
    // Angle wave polarization so transverse oscillations read clearly from both oblique and top-down views
    waveMesh.rotation.x = Math.PI * 0.34
    waveMesh.renderOrder = 4

    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0,
      blending: isDark ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    })
    const glow = new THREE.Sprite(glowMat)
    glow.scale.set(0.5, 0.5, 1)
    glow.renderOrder = 3

    group.add(glow, waveMesh)
    return { group, waveMat, glowMat }
  }

  private spawnOutgoingPhoton(
    origin: THREE.Vector3,
    angle: number,
    colorHex: string,
    region: SpectralRegion,
  ): void {
    if (!this.planeGroup) return
    const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0)
    const { group, waveMat, glowMat } = this.createPhotonVisual(colorHex, region)
    group.position.copy(origin).addScaledVector(direction, 0.34)
    group.rotation.z = angle
    this.planeGroup.add(group)

    this.outgoingPhotons.push({
      group,
      origin: origin.clone(),
      direction,
      waveMat,
      glowMat,
      age: 0,
      lifetime: EMISSION_LIFETIME_SECONDS,
    })
  }

  private removeOutgoingPhoton(index: number): void {
    const photon = this.outgoingPhotons[index]
    if (!photon) return
    this.planeGroup?.remove(photon.group)
    photon.waveMat.dispose()
    photon.glowMat.dispose()
    this.outgoingPhotons.splice(index, 1)
  }

  private spawnPulse(position: THREE.Vector3, colorHex: string): void {
    if (!this.planeGroup || !this.pulseGeo) return
    const material = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.pulseGeo, material)
    mesh.position.copy(position)
    mesh.renderOrder = 2
    this.planeGroup.add(mesh)
    this.pulses.push({ mesh, material, age: 0, lifetime: PULSE_LIFETIME_SECONDS })
  }

  private positionElectronOnCurrentShell(): void {
    if (!this.electronMesh) return
    const radius = SHELL_RADIUS[this.level]
    this.electronMesh.position.set(
      Math.cos(this.electronAngle) * radius,
      Math.sin(this.electronAngle) * radius,
      0,
    )
  }

  private updateOrbitHighlights(): void {
    if (!this.orbitMaterials || !this.labelMaterials) return
    const style = THEME_STYLES[this.theme]
    for (const n of LEVELS) {
      const active = n === this.level
      const mat = this.orbitMaterials[n]
      mat.color.setHex(active ? style.orbitActive : style.orbitInactive)
      mat.emissive.setHex(active ? style.orbitActive : 0x000000)
      mat.emissiveIntensity = active ? 0.5 : 0
      mat.opacity = active ? 0.94 : style.orbitInactiveOpacity

      const labelMat = this.labelMaterials[n]
      labelMat.map?.dispose()
      labelMat.map = createLabelSpriteTexture(`n=${n}`, {
        bgColor: style.labelBg,
        borderColor: active ? style.labelBorderActive : style.labelBorderInactive,
        textColor: active ? style.labelTextActive : style.labelTextInactive,
      })
      labelMat.needsUpdate = true
    }
  }

  private emitCurrentState(): void {
    this.emitState?.({
      level: this.level,
      energyEv: BOHR_LEVEL_ENERGY_EV[this.level],
      pendingLevel: this.incomingPhoton?.transition.to ?? null,
      lastTransition: this.lastTransition,
    })
  }
}
