import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type {
  AnyAtomicModel,
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelId,
  ModelStateMap,
  ThemeMode,
} from '@/engine/types'

export type ModelFactoryMap = {
  readonly [K in ModelId]: () => AtomicModel<K>
}

export interface AtomStageCallbacks {
  onModelStateChange: <TId extends ModelId>(
    id: TId,
    state: ModelStateMap[TId],
  ) => void
  onUserInteract?: () => void
}

interface CameraTransition {
  readonly fromPos: THREE.Vector3
  readonly toPos: THREE.Vector3
  readonly fromTarget: THREE.Vector3
  readonly toTarget: THREE.Vector3
  elapsed: number
  readonly duration: number
}

const THEME_PALETTE: Readonly<
  Record<
    ThemeMode,
    {
      background: number
      ambientColor: number
      ambientIntensity: number
      hemiSky: number
      hemiGround: number
      hemiIntensity: number
      keyColor: number
      keyIntensity: number
      rimColor: number
      rimIntensity: number
    }
  >
> = {
  dark: {
    background: 0x050811,
    ambientColor: 0xcbd5e1,
    ambientIntensity: 0.44,
    hemiSky: 0xdbeafe,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.56,
    keyColor: 0xffffff,
    keyIntensity: 2.15,
    rimColor: 0x60a5fa,
    rimIntensity: 0.9,
  },
  light: {
    background: 0xedeff2,
    ambientColor: 0xffffff,
    ambientIntensity: 0.72,
    hemiSky: 0xffffff,
    hemiGround: 0x94a3b8,
    hemiIntensity: 0.78,
    keyColor: 0xffffff,
    keyIntensity: 1.9,
    rimColor: 0x93c5fd,
    rimIntensity: 0.48,
  },
}

const MAX_DELTA_SECONDS = 0.05
const DEFAULT_MIN_DISTANCE = 2.2
const DEFAULT_MAX_DISTANCE = 24
const CAMERA_TRANSITION_SECONDS = 0.48

function easeOutCubic(t: number): number {
  const inv = 1 - t
  return 1 - inv * inv * inv
}

export class AtomStage {
  private readonly canvas: HTMLCanvasElement
  private readonly factories: ModelFactoryMap
  private readonly callbacks: AtomStageCallbacks

  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly modelRoot: THREE.Group
  private readonly clock: THREE.Clock

  private readonly ambientLight: THREE.AmbientLight
  private readonly hemiLight: THREE.HemisphereLight
  private readonly keyLight: THREE.DirectionalLight
  private readonly rimLight: THREE.DirectionalLight

  private readonly backgroundColor = new THREE.Color()
  private currentModel: AnyAtomicModel | null = null
  private theme: ThemeMode
  private rafId: number | null = null
  private accumulatedElapsed = 0
  private cameraTransition: CameraTransition | null = null
  private viewportWidth: number
  private viewportHeight: number
  private currentLeftInset: number
  private targetLeftInset: number
  private disposed = false

  constructor(
    canvas: HTMLCanvasElement,
    factories: ModelFactoryMap,
    callbacks: AtomStageCallbacks,
    initialTheme: ThemeMode = 'dark',
    initialLeftInset = 0,
  ) {
    this.canvas = canvas
    this.factories = factories
    this.callbacks = callbacks
    this.theme = initialTheme
    this.currentLeftInset = Math.max(0, initialLeftInset)
    this.targetLeftInset = this.currentLeftInset

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06

    this.scene = new THREE.Scene()
    this.scene.background = this.backgroundColor

    this.viewportWidth = Math.max(window.innerWidth, 1)
    this.viewportHeight = Math.max(window.innerHeight, 1)
    this.camera = new THREE.PerspectiveCamera(
      44,
      this.viewportWidth / this.viewportHeight,
      0.05,
      160,
    )
    this.camera.position.set(0, 1.4, 10)
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false)
    this.syncCameraViewOffset()

    this.controls = new OrbitControls(this.camera, this.canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.065
    this.controls.enablePan = false
    this.controls.minDistance = DEFAULT_MIN_DISTANCE
    this.controls.maxDistance = DEFAULT_MAX_DISTANCE
    this.controls.rotateSpeed = 0.82
    this.controls.zoomSpeed = 0.9
    this.controls.addEventListener('start', this.handleControlsStart)

    this.ambientLight = new THREE.AmbientLight()
    this.hemiLight = new THREE.HemisphereLight()
    this.keyLight = new THREE.DirectionalLight()
    this.keyLight.position.set(6.5, 9, 8)
    this.rimLight = new THREE.DirectionalLight()
    this.rimLight.position.set(-7, -4.5, -6)

    this.scene.add(
      this.ambientLight,
      this.hemiLight,
      this.keyLight,
      this.rimLight,
    )

    this.modelRoot = new THREE.Group()
    this.modelRoot.name = 'atomic-model-root'
    this.scene.add(this.modelRoot)

    this.clock = new THREE.Clock()

    this.applyThemeToScene(this.theme)

    window.addEventListener('resize', this.handleResize)
    document.addEventListener('visibilitychange', this.handleVisibilityChange)

    this.startLoop()
  }

  public setModel<TId extends ModelId>(id: TId, immediateCamera = false): void {
    if (this.disposed) return
    if (this.currentModel?.id === id) return

    if (this.currentModel) {
      this.currentModel.dispose()
      this.modelRoot.clear()
      this.currentModel = null
    }

    const nextModel: AtomicModel<TId> = this.factories[id]()
    this.currentModel = nextModel as AnyAtomicModel

    this.controls.minDistance = nextModel.minDistance ?? DEFAULT_MIN_DISTANCE
    this.controls.maxDistance = nextModel.maxDistance ?? DEFAULT_MAX_DISTANCE

    this.mountModel(nextModel)
    this.applyCameraPreset(nextModel.defaultCamera, immediateCamera)
    this.renderer.render(this.scene, this.camera)
  }

  public setLeftInset(pixels: number, immediate = false): void {
    if (this.disposed) return
    this.targetLeftInset = Math.max(0, pixels)
    if (immediate) {
      this.currentLeftInset = this.targetLeftInset
      this.syncCameraViewOffset()
    }
  }

  public dispatch(action: ModelAction): void {
    if (this.disposed || !this.currentModel?.handleAction) return
    this.currentModel.handleAction(action)
  }

  public setTheme(theme: ThemeMode): void {
    if (this.disposed || this.theme === theme) return
    this.theme = theme
    this.applyThemeToScene(theme)
    this.currentModel?.setTheme?.(theme)
  }

  public resetCamera(): void {
    if (this.disposed || !this.currentModel) return
    this.applyCameraPreset(this.currentModel.defaultCamera, false)
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.stopLoop()
    window.removeEventListener('resize', this.handleResize)
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange,
    )
    this.controls.removeEventListener('start', this.handleControlsStart)

    if (this.currentModel) {
      this.currentModel.dispose()
      this.modelRoot.clear()
      this.currentModel = null
    }

    this.controls.dispose()
    this.renderer.dispose()
  }

  private mountModel<TId extends ModelId>(model: AtomicModel<TId>): void {
    model.mount(this.modelRoot, {
      theme: this.theme,
      emitState: (state) => {
        if (this.disposed || this.currentModel !== (model as AnyAtomicModel)) return
        this.callbacks.onModelStateChange(model.id, state)
      },
    })
  }

  private applyThemeToScene(theme: ThemeMode): void {
    const palette = THEME_PALETTE[theme]
    this.backgroundColor.setHex(palette.background)
    this.ambientLight.color.setHex(palette.ambientColor)
    this.ambientLight.intensity = palette.ambientIntensity
    this.hemiLight.color.setHex(palette.hemiSky)
    this.hemiLight.groundColor.setHex(palette.hemiGround)
    this.hemiLight.intensity = palette.hemiIntensity
    this.keyLight.color.setHex(palette.keyColor)
    this.keyLight.intensity = palette.keyIntensity
    this.rimLight.color.setHex(palette.rimColor)
    this.rimLight.intensity = palette.rimIntensity
  }

  private applyCameraPreset(preset: CameraPreset, immediate: boolean): void {
    const [px, py, pz] = preset.position
    const [tx, ty, tz] = preset.target
    const responsiveScale = this.computeAspectDistanceScale()
    const targetVec = new THREE.Vector3(tx, ty, tz)
    const offsetVec = new THREE.Vector3(px - tx, py - ty, pz - tz).multiplyScalar(
      responsiveScale,
    )
    const destinationPos = targetVec.clone().add(offsetVec)

    if (immediate) {
      this.cameraTransition = null
      this.camera.position.copy(destinationPos)
      this.controls.target.copy(targetVec)
      this.controls.update()
      return
    }

    this.cameraTransition = {
      fromPos: this.camera.position.clone(),
      toPos: destinationPos,
      fromTarget: this.controls.target.clone(),
      toTarget: targetVec,
      elapsed: 0,
      duration: CAMERA_TRANSITION_SECONDS,
    }
  }

  /**
   * Uses the unobstructed viewport width (subtracting the docked sidebar when open)
   * so wide scenes like Dalton remain comfortably centered without hitting edges.
   */
  private computeAspectDistanceScale(): number {
    const usableWidth = Math.max(this.viewportWidth - this.targetLeftInset, 1)
    const usableAspect = usableWidth / this.viewportHeight
    if (usableAspect >= 1.24) return 1
    if (usableAspect >= 0.94) return 1.12
    return Math.min(1.48 / Math.max(usableAspect, 0.48), 1.82)
  }

  /**
   * Shifts the frustum sub-window horizontally so world origin (0,0,0) lands in
   * the optical center of the visible area to the right of the left sidebar.
   */
  private syncCameraViewOffset(): void {
    const w = this.viewportWidth
    const h = this.viewportHeight
    this.camera.aspect = w / h
    if (this.currentLeftInset > 0.25) {
      this.camera.setViewOffset(w, h, -this.currentLeftInset * 0.5, 0, w, h)
    } else {
      this.camera.clearViewOffset()
    }
    this.camera.updateProjectionMatrix()
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed) return
    this.clock.getDelta()
    this.rafId = window.requestAnimationFrame(this.tick)
  }

  private stopLoop(): void {
    if (this.rafId === null) return
    window.cancelAnimationFrame(this.rafId)
    this.rafId = null
  }

  private readonly tick = (): void => {
    if (this.disposed) return
    this.rafId = window.requestAnimationFrame(this.tick)

    const delta = Math.min(this.clock.getDelta(), MAX_DELTA_SECONDS)
    this.accumulatedElapsed += delta

    const insetDiff = this.targetLeftInset - this.currentLeftInset
    if (Math.abs(insetDiff) > 0.2) {
      const factor = 1 - Math.exp(-delta * 12)
      this.currentLeftInset += insetDiff * factor
      this.syncCameraViewOffset()
    } else if (insetDiff !== 0) {
      this.currentLeftInset = this.targetLeftInset
      this.syncCameraViewOffset()
    }

    if (this.cameraTransition) {
      this.cameraTransition.elapsed += delta
      const progress = Math.min(
        this.cameraTransition.elapsed / this.cameraTransition.duration,
        1,
      )
      const eased = easeOutCubic(progress)
      this.camera.position.lerpVectors(
        this.cameraTransition.fromPos,
        this.cameraTransition.toPos,
        eased,
      )
      this.controls.target.lerpVectors(
        this.cameraTransition.fromTarget,
        this.cameraTransition.toTarget,
        eased,
      )
      if (progress >= 1) {
        this.cameraTransition = null
      }
    }

    this.currentModel?.update(delta, this.accumulatedElapsed)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  private readonly handleResize = (): void => {
    if (this.disposed) return
    this.viewportWidth = Math.max(window.innerWidth, 1)
    this.viewportHeight = Math.max(window.innerHeight, 1)
    this.syncCameraViewOffset()
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false)
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.disposed) return
    if (document.hidden) {
      this.stopLoop()
    } else {
      this.startLoop()
    }
  }

  private readonly handleControlsStart = (): void => {
    this.cameraTransition = null
    this.callbacks.onUserInteract?.()
  }
}
