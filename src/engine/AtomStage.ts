import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type {
  AnyAtomicModel,
  AtomicModel,
  CameraPreset,
  ModelAction,
  ModelId,
  ModelStateMap,
  ProjectedAnnotation,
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
  onAnnotationsUpdate?: (annotations: readonly ProjectedAnnotation[]) => void
  onUserInteract?: () => void
}

export interface ViewportInsets {
  readonly top: number
  readonly bottom: number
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
const CARD_HORIZONTAL_STUB = 14
const CARD_ESTIMATED_WIDTH = 148
const CARD_VERTICAL_MARGIN = 26

function easeOutCubic(t: number): number {
  const inv = 1 - t
  return 1 - inv * inv * inv
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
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
  private readonly projOrigin = new THREE.Vector3()
  private readonly projPoint = new THREE.Vector3()
  private currentModel: AnyAtomicModel | null = null
  private theme: ThemeMode
  private rafId: number | null = null
  private accumulatedElapsed = 0
  private cameraTransition: CameraTransition | null = null
  private viewportWidth: number
  private viewportHeight: number
  private currentTopInset: number
  private targetTopInset: number
  private currentBottomInset: number
  private targetBottomInset: number
  private annotationsEnabled = true
  private disposed = false

  constructor(
    canvas: HTMLCanvasElement,
    factories: ModelFactoryMap,
    callbacks: AtomStageCallbacks,
    initialTheme: ThemeMode = 'dark',
    initialInsets: ViewportInsets = { top: 0, bottom: 0 },
  ) {
    this.canvas = canvas
    this.factories = factories
    this.callbacks = callbacks
    this.theme = initialTheme
    this.currentTopInset = Math.max(0, initialInsets.top)
    this.targetTopInset = this.currentTopInset
    this.currentBottomInset = Math.max(0, initialInsets.bottom)
    this.targetBottomInset = this.currentBottomInset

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
    this.scene.updateMatrixWorld(true)
    this.renderer.render(this.scene, this.camera)
    this.emitProjectedAnnotations()
  }

  public setViewportInsets(insets: ViewportInsets, immediate = false): void {
    if (this.disposed) return
    this.targetTopInset = Math.max(0, insets.top)
    this.targetBottomInset = Math.max(0, insets.bottom)
    if (immediate) {
      this.currentTopInset = this.targetTopInset
      this.currentBottomInset = this.targetBottomInset
      this.syncCameraViewOffset()
    }
  }

  public setAnnotationsEnabled(enabled: boolean): void {
    if (this.disposed || this.annotationsEnabled === enabled) return
    this.annotationsEnabled = enabled
    if (!enabled) {
      this.callbacks.onAnnotationsUpdate?.([])
    } else {
      this.emitProjectedAnnotations()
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
    this.emitProjectedAnnotations()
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

  private computeAspectDistanceScale(): number {
    const usableWidth = Math.max(this.viewportWidth, 1)
    const usableHeight = Math.max(
      this.viewportHeight - this.targetTopInset - this.targetBottomInset,
      1,
    )
    const usableAspect = usableWidth / usableHeight
    if (usableAspect >= 1.24) return 1.02
    if (usableAspect >= 0.94) return 1.12
    return Math.min(1.52 / Math.max(usableAspect, 0.48), 1.85)
  }

  /**
   * Offsets the frustum sub-window vertically so world origin stays optically
   * centered between the full-width top timeline header and the bottom control dock.
   */
  private syncCameraViewOffset(): void {
    const w = this.viewportWidth
    const h = this.viewportHeight
    const verticalShift = (this.currentTopInset - this.currentBottomInset) * 0.5
    this.camera.aspect = w / h
    if (Math.abs(verticalShift) > 0.25) {
      this.camera.setViewOffset(w, h, 0, -verticalShift, w, h)
    } else {
      this.camera.clearViewOffset()
    }
    this.camera.updateProjectionMatrix()
  }

  private emitProjectedAnnotations(): void {
    const listener = this.callbacks.onAnnotationsUpdate
    if (!listener) return
    if (!this.annotationsEnabled || !this.currentModel?.getAnnotations) {
      listener([])
      return
    }

    const raw = this.currentModel.getAnnotations()
    if (raw.length === 0) {
      listener([])
      return
    }

    const w = this.viewportWidth
    const h = this.viewportHeight
    const isCompact = w <= 768
    const scaleFactor = isCompact ? 0.68 : 1
    const safeLeft = isCompact ? 8 : 18
    const safeRight = w - (isCompact ? 8 : 18)
    const safeTop = this.currentTopInset + (isCompact ? 12 : 20)
    const safeBottom =
      h - this.currentBottomInset - (isCompact ? 22 : CARD_VERTICAL_MARGIN)

    this.projOrigin.set(0, 0, 0).project(this.camera)
    const originX = (this.projOrigin.x * 0.5 + 0.5) * w
    const originY = (-this.projOrigin.y * 0.5 + 0.5) * h

    const projected: ProjectedAnnotation[] = []
    for (const item of raw) {
      const [wx, wy, wz] = item.worldPos
      this.projPoint.set(wx, wy, wz).project(this.camera)
      const inDepth = this.projPoint.z >= -1 && this.projPoint.z <= 1
      const anchorX = (this.projPoint.x * 0.5 + 0.5) * w
      const anchorY = (-this.projPoint.y * 0.5 + 0.5) * h
      const inBounds =
        inDepth &&
        anchorX >= -4 &&
        anchorX <= w + 4 &&
        anchorY >= this.currentTopInset - 4 &&
        anchorY <= h - this.currentBottomInset + 4

      let dx: number
      let dy: number
      if (item.radialOut) {
        const vx = anchorX - originX
        const vy = anchorY - originY
        const len = Math.hypot(vx, vy)
        const dist = (item.radialDistance ?? 58) * scaleFactor
        if (len > 1) {
          dx = (vx / len) * dist
          dy = (vy / len) * dist * 0.78
        } else {
          dx = dist
          dy = -dist * 0.65
        }
      } else {
        dx = (item.offsetX ?? 54) * scaleFactor
        dy = (item.offsetY ?? -42) * scaleFactor
      }

      const estimatedWidth = isCompact ? 116 : CARD_ESTIMATED_WIDTH
      let align: 'left' | 'right' = dx >= 0 ? 'left' : 'right'
      if (align === 'left' && anchorX + dx + CARD_HORIZONTAL_STUB + estimatedWidth > safeRight) {
        dx = -Math.abs(dx)
        align = 'right'
      } else if (
        align === 'right' &&
        anchorX + dx - CARD_HORIZONTAL_STUB - estimatedWidth < safeLeft
      ) {
        dx = Math.abs(dx)
        align = 'left'
      }

      const kneeX = clamp(
        anchorX + dx,
        safeLeft + (align === 'right' ? estimatedWidth * 0.45 : 6),
        safeRight - (align === 'left' ? estimatedWidth * 0.45 : 6),
      )
      const kneeY = clamp(anchorY + dy, safeTop, Math.max(safeTop + 10, safeBottom))
      const stub = (isCompact ? 9 : CARD_HORIZONTAL_STUB) * (align === 'left' ? 1 : -1)
      const labelX = kneeX + stub
      const labelY = kneeY

      projected.push({
        id: item.id,
        label: item.label,
        detail: item.detail,
        swatch: item.swatch,
        anchorX,
        anchorY,
        kneeX,
        kneeY,
        labelX,
        labelY,
        align,
        visible: inBounds,
      })
    }

    listener(projected)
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

    const damp = 1 - Math.exp(-delta * 12)
    let insetChanged = false

    const topDiff = this.targetTopInset - this.currentTopInset
    if (Math.abs(topDiff) > 0.2) {
      this.currentTopInset += topDiff * damp
      insetChanged = true
    } else if (topDiff !== 0) {
      this.currentTopInset = this.targetTopInset
      insetChanged = true
    }

    const bottomDiff = this.targetBottomInset - this.currentBottomInset
    if (Math.abs(bottomDiff) > 0.2) {
      this.currentBottomInset += bottomDiff * damp
      insetChanged = true
    } else if (bottomDiff !== 0) {
      this.currentBottomInset = this.targetBottomInset
      insetChanged = true
    }

    if (insetChanged) {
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
    this.scene.updateMatrixWorld(true)
    this.renderer.render(this.scene, this.camera)
    this.emitProjectedAnnotations()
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
