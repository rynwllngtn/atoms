import {
  computed,
  inject,
  onMounted,
  onUnmounted,
  provide,
  reactive,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from 'vue'
import { useRouter } from 'vue-router'
import { ATOMIC_MODELS } from '@/data/models'
import { AtomStage, type ModelFactoryMap, type ViewportInsets } from '@/engine/AtomStage'
import {
  createInitialModelStates,
  type ModelAction,
  type ModelId,
  type ModelStateMap,
  type ProjectedAnnotation,
  type ThemeMode,
} from '@/engine/types'
import { BohrModel } from '@/models/BohrModel'
import { DaltonModel } from '@/models/DaltonModel'
import { QuantumModel } from '@/models/QuantumModel'
import { RutherfordModel } from '@/models/RutherfordModel'
import { ThomsonModel } from '@/models/ThomsonModel'

export const HEADER_HEIGHT_PX = 98
export const BOTTOM_DOCK_HEIGHT_PX = 78
export const MOBILE_HEADER_HEIGHT_PX = 54
export const MOBILE_SHEET_BAR_HEIGHT_PX = 58
const MOBILE_BREAKPOINT_PX = 768

export type AnnotationsListener = (annotations: readonly ProjectedAnnotation[]) => void

export interface AtomStageController {
  readonly activeModelId: ComputedRef<ModelId>
  readonly isHome: ComputedRef<boolean>
  readonly isDetails: ComputedRef<boolean>
  readonly isAmbient: ComputedRef<boolean>
  readonly theme: Readonly<Ref<ThemeMode>>
  readonly hudVisible: Readonly<Ref<boolean>>
  readonly annotationsVisible: Readonly<Ref<boolean>>
  readonly mobileSheetOpen: Readonly<Ref<boolean>>
  readonly mobileSheetHeight: Readonly<Ref<number>>
  readonly isMobile: Readonly<Ref<boolean>>
  readonly hasInteracted: Readonly<Ref<boolean>>
  readonly modelStates: Readonly<ModelStateMap>
  mountStage: (canvas: HTMLCanvasElement) => void
  unmountStage: () => void
  subscribeAnnotations: (listener: AnnotationsListener) => () => void
  dispatch: (action: ModelAction) => void
  setHomePreviewModel: (id: ModelId) => void
  setMobileSheetHeight: (height: number) => void
  toggleAnnotations: () => void
  toggleMobileSheet: () => void
  toggleTheme: () => void
  toggleHud: () => void
  resetCamera: () => void
}

const ATOM_STAGE_KEY: InjectionKey<AtomStageController> = Symbol('atom-stage')
const THEME_STORAGE_KEY = 'atoms-stage-theme'

const MODEL_FACTORIES: ModelFactoryMap = {
  dalton: () => new DaltonModel(),
  thomson: () => new ThomsonModel(),
  rutherford: () => new RutherfordModel(),
  bohr: () => new BohrModel(),
  quantum: () => new QuantumModel(),
}

function loadInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') {
      return stored
    }
  } catch {
    // Ignore storage access errors in private or restricted contexts
  }
  return 'dark'
}

function applyDocumentTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme
  const metaTheme = document.querySelector('meta[name="theme-color"]')
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#050811' : '#edeff2')
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore storage quota or restriction errors
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true
  }
  if (target instanceof HTMLInputElement && target.type !== 'range') {
    return true
  }
  return false
}

/**
 * Thin Vue bridge to the plain TypeScript AtomStage class.
 * Three.js instances and per-frame annotation projection updates stay strictly
 * outside Vue's reactive proxy system.
 */
export function provideAtomStage(
  activeModelId: ComputedRef<ModelId>,
  isHome: ComputedRef<boolean>,
  isDetails: ComputedRef<boolean>,
  setHomePreviewModel: (id: ModelId) => void,
): AtomStageController {
  const router = useRouter()

  let stage: AtomStage | null = null
  const annotationListeners = new Set<AnnotationsListener>()
  let lastAnnotations: readonly ProjectedAnnotation[] = []

  const theme = ref<ThemeMode>(loadInitialTheme())
  const hudVisible = ref(true)
  const annotationsVisible = ref(true)
  const isAmbient = computed(() => isHome.value || isDetails.value)
  const isMobile = ref(
    typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT_PX : false,
  )
  const mobileSheetOpen = ref(
    typeof window !== 'undefined' ? window.innerHeight > 540 : true,
  )
  const mobileSheetHeight = ref(MOBILE_SHEET_BAR_HEIGHT_PX)
  const hasInteracted = ref(false)
  const modelStates = reactive<ModelStateMap>(createInitialModelStates())

  const viewportInsets = computed<ViewportInsets>(() => {
    if (isAmbient.value || !hudVisible.value) {
      return { top: 0, bottom: 0 }
    }
    const top = isMobile.value ? MOBILE_HEADER_HEIGHT_PX : HEADER_HEIGHT_PX
    return {
      top,
      bottom: isMobile.value ? mobileSheetHeight.value : BOTTOM_DOCK_HEIGHT_PX,
    }
  })

  const effectiveAnnotationsEnabled = computed(
    () => !isAmbient.value && hudVisible.value && annotationsVisible.value,
  )

  const updateModelState = <TId extends ModelId>(
    id: TId,
    state: ModelStateMap[TId],
  ): void => {
    modelStates[id] = state
  }

  const broadcastAnnotations = (items: readonly ProjectedAnnotation[]): void => {
    lastAnnotations = items
    for (const listener of annotationListeners) {
      listener(items)
    }
  }

  const subscribeAnnotations = (listener: AnnotationsListener): (() => void) => {
    annotationListeners.add(listener)
    listener(lastAnnotations)
    return () => {
      annotationListeners.delete(listener)
    }
  }

  const mountStage = (canvas: HTMLCanvasElement): void => {
    if (stage) {
      stage.dispose()
      stage = null
    }
    stage = new AtomStage(
      canvas,
      MODEL_FACTORIES,
      {
        onModelStateChange: updateModelState,
        onAnnotationsUpdate: broadcastAnnotations,
        onUserInteract: () => {
          hasInteracted.value = true
        },
      },
      theme.value,
      viewportInsets.value,
    )
    stage.setAmbientMode(isAmbient.value)
    stage.setAnnotationsEnabled(effectiveAnnotationsEnabled.value)
    stage.setModel(activeModelId.value, true)
  }

  const unmountStage = (): void => {
    if (!stage) return
    stage.dispose()
    stage = null
    broadcastAnnotations([])
  }

  const dispatch = (action: ModelAction): void => {
    stage?.dispatch(action)
  }

  const toggleAnnotations = (): void => {
    annotationsVisible.value = !annotationsVisible.value
  }

  const toggleMobileSheet = (): void => {
    mobileSheetOpen.value = !mobileSheetOpen.value
  }

  const setMobileSheetHeight = (height: number): void => {
    if (!Number.isFinite(height)) return
    const maxAllowed =
      typeof window !== 'undefined'
        ? Math.max(MOBILE_SHEET_BAR_HEIGHT_PX, Math.round(window.innerHeight * 0.65))
        : 480
    const next = Math.min(Math.max(Math.round(height), MOBILE_SHEET_BAR_HEIGHT_PX), maxAllowed)
    if (next !== mobileSheetHeight.value) {
      mobileSheetHeight.value = next
    }
  }

  const toggleTheme = (): void => {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  const toggleHud = (): void => {
    hudVisible.value = !hudVisible.value
  }

  const resetCamera = (): void => {
    stage?.resetCamera()
  }

  watch(
    activeModelId,
    (nextId) => {
      document.documentElement.dataset.model = nextId
      stage?.setModel(nextId, false)
    },
    { immediate: true },
  )

  watch(isAmbient, (ambient) => {
    if (ambient) {
      hudVisible.value = true
    }
    stage?.setAmbientMode(ambient)
  })

  watch(
    theme,
    (nextTheme) => {
      applyDocumentTheme(nextTheme)
      stage?.setTheme(nextTheme)
    },
    { immediate: true },
  )

  watch(viewportInsets, (insets) => {
    stage?.setViewportInsets(insets, false)
  })

  watch(effectiveAnnotationsEnabled, (enabled) => {
    stage?.setAnnotationsEnabled(enabled)
  })

  const handleViewportResize = (): void => {
    isMobile.value = window.innerWidth <= MOBILE_BREAKPOINT_PX
  }

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (isEditableTarget(event.target)) return
    if (isAmbient.value) return

    if (event.code === 'Space') {
      event.preventDefault()
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur()
      }
      dispatch({ type: 'primary' })
      return
    }

    const lower = event.key.toLowerCase()
    if (lower === 'l') {
      event.preventDefault()
      toggleAnnotations()
      return
    }

    if (lower === 'r') {
      event.preventDefault()
      resetCamera()
      return
    }

    if (lower === 'h') {
      event.preventDefault()
      toggleHud()
      return
    }

    const matchedModel = ATOMIC_MODELS.find((model) => model.shortcut === event.key)
    if (matchedModel && matchedModel.id !== activeModelId.value) {
      event.preventDefault()
      void router.push(matchedModel.path)
    }
  }

  onMounted(() => {
    window.addEventListener('resize', handleViewportResize)
    window.addEventListener('keydown', handleKeyDown)
  })

  onUnmounted(() => {
    window.removeEventListener('resize', handleViewportResize)
    window.removeEventListener('keydown', handleKeyDown)
    unmountStage()
  })

  const controller: AtomStageController = {
    activeModelId,
    isHome,
    isDetails,
    isAmbient,
    theme,
    hudVisible,
    annotationsVisible,
    mobileSheetOpen,
    mobileSheetHeight,
    isMobile,
    hasInteracted,
    modelStates,
    mountStage,
    unmountStage,
    subscribeAnnotations,
    dispatch,
    setHomePreviewModel,
    setMobileSheetHeight,
    toggleAnnotations,
    toggleMobileSheet,
    toggleTheme,
    toggleHud,
    resetCamera,
  }

  provide(ATOM_STAGE_KEY, controller)
  return controller
}

export function useAtomStage(): AtomStageController {
  const controller = inject(ATOM_STAGE_KEY)
  if (!controller) {
    throw new Error('useAtomStage() deve ser usado dentro de um componente filho de provideAtomStage().')
  }
  return controller
}
