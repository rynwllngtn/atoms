import * as THREE from 'three'
import { disposeObjectTree } from '@/engine/dispose'
import { createLabelSpriteTexture, createRadialGlowTexture } from '@/engine/textures'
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
  type ThemeMode,
} from '@/engine/types'

interface OutgoingPhoton {
  readonly group: THREE.Group
  readonly origin: THREE.Vector3
  readonly direction: THREE.Vector3
  readonly tangent: THREE.Vector3
  readonly coreMat: THREE.MeshBasicMaterial
  readonly glowMat: THREE.SpriteMaterial
  age: number
  readonly lifetime: number
}

interface IncomingPhoton {
  readonly group: THREE.Group
  readonly startPos: THREE.Vector3
  readonly endPos: THREE.Vector3
  readonly tangent: THREE.Vector3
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

const NEXT_DEMO_LEVEL: Readonly<Record<BohrLevel, BohrLevel>> = {
  1: 3, // Absorb UV 103 nm
  3: 2, // Emit visible Balmer H-alpha red (656 nm)
  2: 1, // Emit UV Lyman-alpha (122 nm)
  4: 2, // Emit visible Balmer H-beta cyan (486 nm)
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
      readonly electronColor: number
      readonly electronEmissive: number
      readonly nucleusColor: number
      readonly nucleusEmissive: number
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
    orbitInactiveOpacity: 0.64,
    orbitActive: 0x22c7e0,
    electronColor: 0x67e8f9,
    electronEmissive: 0x0e7490,
    nucleusColor: 0xf58231,
    nucleusEmissive: 0x7c2d12,
    labelBg: 'rgba(8, 13, 25, 0.88)',
    labelBorderInactive: 'rgba(148, 163, 184, 0.42)',
    labelTextInactive: '#cbd5e1',
    labelBorderActive: '#22c7e0',
    labelTextActive: '#67e8f9',
  },
  light: {
    orbitInactive: 0x64748b,
    orbitInactiveOpacity: 0.58,
    orbitActive: 0x0e7490,
    electronColor: 0x0891b2,
    electronEmissive: 0x164e63,
    nucleusColor: 0xc2410c,
    nucleusEmissive: 0x431407,
    labelBg: 'rgba(255, 255, 255, 0.94)',
    labelBorderInactive: 'rgba(51, 65, 85, 0.35)',
    labelTextInactive: '#334155',
    labelBorderActive: '#0e7490',
    labelTextActive: '#0e7490',
  },
}

const ABSORPTION_FLIGHT_SECONDS = 0.28
const EMISSION_LIFETIME_SECONDS = 1.35
const EMISSION_SPEED = 4.6
const PULSE_LIFETIME_SECONDS = 0.42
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

/**
 * Bohr quantized-orbit model (1913): thick TorusGeometry concentric shells (n=1..4)
 * with in-scene label badges, instantaneous single-frame quantum jumps, incoming
 * absorption photons, spectrally colored outgoing photons, and recorded emission lines.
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
  private orbitMaterials: Record<BohrLevel, THREE.MeshStandardMaterial> | null = null
  private labelMaterials: Record<BohrLevel, THREE.SpriteMaterial> | null = null
  private electronMesh: THREE.Mesh | null = null
  private electronMat: THREE.MeshStandardMaterial | null = null
  private electronGlowMat: THREE.SpriteMaterial | null = null
  private nucleusMat: THREE.MeshStandardMaterial | null = null
  private glowTexture: THREE.CanvasTexture | null = null
  private photonGeo: THREE.SphereGeometry | null = null
  private pulseGeo: THREE.TorusGeometry | null = null

  private outgoingPhotons: OutgoingPhoton[] = []
  private incomingPhoton: IncomingPhoton | null = null
  private pulses: JumpPulse[] = []
  private emittedKeys = new Set<string>()
  private emitState: ((state: BohrState) => void) | null = null

  private theme: ThemeMode = 'dark'
  private level: BohrLevel = 1
  private electronAngle = 0.45
  private lastTransition: BohrTransition | null = null

  public mount(root: THREE.Group, context: ModelMountContext<'bohr'>): void {
    this.theme = context.theme
    this.emitState = context.emitState

    const planeGroup = new THREE.Group()
    planeGroup.rotation.x = -Math.PI * 0.5
    this.planeGroup = planeGroup
    root.add(planeGroup)

    const style = THEME_STYLES[context.theme]
    const glowTexture = createRadialGlowTexture(0.16, 0.55, 64)
    this.glowTexture = glowTexture
    this.photonGeo = new THREE.SphereGeometry(0.16, 20, 16)
    this.pulseGeo = new THREE.TorusGeometry(0.24, 0.032, 12, 48)

    const nucleusMat = new THREE.MeshStandardMaterial({
      color: style.nucleusColor,
      emissive: style.nucleusEmissive,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.12,
    })
    const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.38, 32, 24), nucleusMat)
    planeGroup.add(nucleus)
    this.nucleusMat = nucleusMat

    const orbitMaterials = {} as Record<BohrLevel, THREE.MeshStandardMaterial>
    const labelMaterials = {} as Record<BohrLevel, THREE.SpriteMaterial>

    for (const n of LEVELS) {
      const mat = new THREE.MeshStandardMaterial({
        color: style.orbitInactive,
        emissive: 0x000000,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.08,
        transparent: true,
        opacity: style.orbitInactiveOpacity,
      })
      orbitMaterials[n] = mat
      const radius = SHELL_RADIUS[n]
      const shell = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.033, 16, 128), mat)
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
      labelSprite.scale.set(0.68, 0.31, 1)
      labelSprite.renderOrder = 3
      planeGroup.add(labelSprite)
    }

    this.orbitMaterials = orbitMaterials
    this.labelMaterials = labelMaterials

    const electronMat = new THREE.MeshStandardMaterial({
      color: style.electronColor,
      emissive: style.electronEmissive,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.1,
    })
    const electronMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 22), electronMat)
    const electronGlowMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: style.orbitActive,
      transparent: true,
      opacity: context.theme === 'dark' ? 0.65 : 0.32,
      blending: context.theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    })
    const glowSprite = new THREE.Sprite(electronGlowMat)
    glowSprite.scale.set(0.95, 0.95, 1)
    electronMesh.add(glowSprite)

    planeGroup.add(electronMesh)
    this.electronMesh = electronMesh
    this.electronMat = electronMat
    this.electronGlowMat = electronGlowMat

    this.level = 1
    this.electronAngle = 0.45
    this.lastTransition = null
    this.emittedKeys.clear()
    this.positionElectronOnCurrentShell()
    this.updateOrbitHighlights()
    this.emitCurrentState()
  }

  public update(delta: number, _elapsed: number): void {
    if (!this.planeGroup) return

    this.electronAngle += delta * ANGULAR_SPEED[this.level]
    this.positionElectronOnCurrentShell()

    if (this.incomingPhoton) {
      const incoming = this.incomingPhoton
      incoming.age += delta
      const progress = Math.min(incoming.age / incoming.duration, 1)
      const wave = Math.sin(progress * Math.PI * 5) * 0.14 * (1 - progress)

      incoming.group.position
        .lerpVectors(incoming.startPos, incoming.endPos, progress)
        .addScaledVector(incoming.tangent, wave)

      if (progress >= 1) {
        this.completeIncomingAbsorption()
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
      const distance = photon.age * EMISSION_SPEED
      const wave = Math.sin(photon.age * 26) * 0.16
      photon.group.position
        .copy(photon.origin)
        .addScaledVector(photon.direction, distance)
        .addScaledVector(photon.tangent, wave)

      const fade = 1 - Math.pow(progress, 1.7)
      photon.coreMat.opacity = fade
      photon.glowMat.opacity = fade * (this.theme === 'dark' ? 0.92 : 0.62)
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
      pulse.mesh.scale.setScalar(1 + progress * 2.5)
      pulse.material.opacity = (1 - progress) * 0.85
    }
  }

  public handleAction(action: ModelAction): void {
    if (action.type === 'primary') {
      const effectiveLevel = this.incomingPhoton?.transition.to ?? this.level
      this.requestLevel(NEXT_DEMO_LEVEL[effectiveLevel])
    } else if (action.type === 'bohr:setLevel') {
      this.requestLevel(action.level)
    } else if (action.type === 'bohr:emitPair') {
      if (action.high <= action.low) return
      if (this.incomingPhoton) {
        this.cancelIncomingAbsorption()
      }
      this.level = action.high
      this.positionElectronOnCurrentShell()
      this.performImmediateEmission(action.high, action.low)
    } else if (action.type === 'bohr:clearSpectrum') {
      this.emittedKeys.clear()
      this.emitCurrentState()
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme
    const style = THEME_STYLES[theme]
    if (this.electronMat) {
      this.electronMat.color.setHex(style.electronColor)
      this.electronMat.emissive.setHex(style.electronEmissive)
    }
    if (this.electronGlowMat) {
      this.electronGlowMat.color.setHex(style.orbitActive)
      this.electronGlowMat.opacity = theme === 'dark' ? 0.65 : 0.32
      this.electronGlowMat.blending =
        theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
      this.electronGlowMat.needsUpdate = true
    }
    if (this.nucleusMat) {
      this.nucleusMat.color.setHex(style.nucleusColor)
      this.nucleusMat.emissive.setHex(style.nucleusEmissive)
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
        offsetX: -66,
        offsetY: 56,
      },
    ]

    if (this.electronMesh) {
      const pos = new THREE.Vector3()
      this.electronMesh.getWorldPosition(pos)
      const energy = BOHR_LEVEL_ENERGY_EV[this.level].toFixed(2).replace('.', ',')
      items.push({
        id: 'bohr-electron',
        worldPos: [pos.x, pos.y, pos.z],
        label: 'Elétron (−)',
        detail: `n=${this.level} · ${energy} eV`,
        swatch: 'var(--accent)',
        radialOut: true,
        radialDistance: 58,
      })
    }

    return items
  }

  public dispose(): void {
    this.outgoingPhotons = []
    this.incomingPhoton = null
    this.pulses = []
    this.emittedKeys.clear()
    if (this.planeGroup) {
      disposeObjectTree(this.planeGroup)
      this.planeGroup = null
    }
    this.photonGeo?.dispose()
    this.pulseGeo?.dispose()
    this.glowTexture?.dispose()
    this.photonGeo = null
    this.pulseGeo = null
    this.glowTexture = null
    this.orbitMaterials = null
    this.labelMaterials = null
    this.electronMesh = null
    this.electronMat = null
    this.electronGlowMat = null
    this.nucleusMat = null
    this.emitState = null
  }

  private requestLevel(target: BohrLevel): void {
    if (this.incomingPhoton) {
      this.completeIncomingAbsorption()
    }
    if (target === this.level) return

    const from = this.level
    if (target < from) {
      this.performImmediateEmission(from, target)
      return
    }

    const transition = buildTransition(from, target, true, this.theme)
    const interceptAngle = this.electronAngle + ANGULAR_SPEED[from] * ABSORPTION_FLIGHT_SECONDS
    const radialDir = new THREE.Vector3(Math.cos(interceptAngle), Math.sin(interceptAngle), 0)
    const tangent = new THREE.Vector3(-radialDir.y, radialDir.x, 0)
    const startPos = radialDir.clone().multiplyScalar(SHELL_RADIUS[4] + 2.2)
    const endPos = radialDir.clone().multiplyScalar(SHELL_RADIUS[from])

    const photonVisual = this.createPhotonVisual(transition.colorHex)
    photonVisual.group.position.copy(startPos)
    this.planeGroup?.add(photonVisual.group)

    this.incomingPhoton = {
      group: photonVisual.group,
      startPos,
      endPos,
      tangent,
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
    this.emittedKeys.add(transition.key)
    this.lastTransition = transition

    const landingPos = new THREE.Vector3(
      Math.cos(jumpAngle) * SHELL_RADIUS[to],
      Math.sin(jumpAngle) * SHELL_RADIUS[to],
      0,
    )
    this.spawnPulse(originPos, transition.colorHex)
    this.spawnPulse(landingPos, transition.colorHex)
    this.spawnOutgoingPhoton(landingPos, jumpAngle, transition.colorHex)
    this.emitCurrentState()
  }

  private cancelIncomingAbsorption(): void {
    if (!this.incomingPhoton) return
    this.planeGroup?.remove(this.incomingPhoton.group)
    this.disposePhotonVisual(this.incomingPhoton.group)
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

  private createPhotonVisual(colorHex: string): {
    group: THREE.Group
    coreMat: THREE.MeshBasicMaterial
    glowMat: THREE.SpriteMaterial
  } {
    const group = new THREE.Group()
    const color = new THREE.Color(colorHex)

    const coreMat = new THREE.MeshBasicMaterial({
      color: this.theme === 'dark' ? 0xffffff : color,
      transparent: true,
      opacity: 1,
    })
    const core = new THREE.Mesh(this.photonGeo!, coreMat)

    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color,
      transparent: true,
      opacity: this.theme === 'dark' ? 0.95 : 0.72,
      blending: this.theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    })
    const glow = new THREE.Sprite(glowMat)
    glow.scale.set(1.15, 1.15, 1)

    group.add(glow, core)
    return { group, coreMat, glowMat }
  }

  private disposePhotonVisual(group: THREE.Group): void {
    for (const child of group.children) {
      if (child instanceof THREE.Mesh || child instanceof THREE.Sprite) {
        if (child.material instanceof THREE.Material) {
          child.material.dispose()
        }
      }
    }
  }

  private spawnOutgoingPhoton(origin: THREE.Vector3, angle: number, colorHex: string): void {
    if (!this.planeGroup) return
    const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0)
    const tangent = new THREE.Vector3(-direction.y, direction.x, 0)
    const { group, coreMat, glowMat } = this.createPhotonVisual(colorHex)
    group.position.copy(origin)
    this.planeGroup.add(group)

    this.outgoingPhotons.push({
      group,
      origin: origin.clone(),
      direction,
      tangent,
      coreMat,
      glowMat,
      age: 0,
      lifetime: EMISSION_LIFETIME_SECONDS,
    })
  }

  private removeOutgoingPhoton(index: number): void {
    const photon = this.outgoingPhotons[index]
    if (!photon) return
    this.planeGroup?.remove(photon.group)
    photon.coreMat.dispose()
    photon.glowMat.dispose()
    this.outgoingPhotons.splice(index, 1)
  }

  private spawnPulse(position: THREE.Vector3, colorHex: string): void {
    if (!this.planeGroup || !this.pulseGeo) return
    const material = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.pulseGeo, material)
    mesh.position.copy(position)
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
      mat.emissiveIntensity = active ? 0.45 : 0
      mat.opacity = active ? 1 : style.orbitInactiveOpacity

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
      emittedKeys: Array.from(this.emittedKeys),
    })
  }
}
