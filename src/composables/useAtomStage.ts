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
import { AtomStage, type ModelFactoryMap } from '@/engine/AtomStage'
import {
  createInitialModelStates,
  type ModelAction,
  type ModelId,
  type ModelStateMap,
  type ThemeMode,
} from '@/engine/types'
import { BohrModel } from '@/models/BohrModel'
import { DaltonModel } from '@/models/DaltonModel'
import { QuantumModel } from '@/models/QuantumModel'
import { RutherfordModel } from '@/models/RutherfordModel'
import { ThomsonModel } from '@/models/ThomsonModel'

export type SidebarTab = 'controls' | 'dossier'

export const SIDEBAR_WIDTH_PX = 264
const MOBILE_BREAKPOINT_PX = 768

export interface AtomStageController {
  readonly activeModelId: ComputedRef<ModelId>
  readonly theme: Readonly<Ref<ThemeMode>>
  readonly hudVisible: Readonly<Ref<boolean>>
  readonly sidebarTab: Readonly<Ref<SidebarTab>>
  readonly mobileSheetOpen: Readonly<Ref<boolean>>
  readonly compareOpen: Readonly<Ref<boolean>>
  readonly isMobile: Readonly<Ref<boolean>>
  readonly hasInteracted: Readonly<Ref<boolean>>
  readonly modelStates: Readonly<ModelStateMap>
  mountStage: (canvas: HTMLCanvasElement) => void
  unmountStage: () => void
  dispatch: (action: ModelAction) => void
  setSidebarTab: (tab: SidebarTab) => void
  toggleDossier: () => void
  toggleMobileSheet: () => void
  toggleCompare: (force?: boolean) => void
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
 * No Three.js instance is ever stored inside ref() or reactive().
 */
export function provideAtomStage(
  activeModelId: ComputedRef<ModelId>,
): AtomStageController {
  const router = useRouter()

  let stage: AtomStage | null = null

  const theme = ref<ThemeMode>(loadInitialTheme())
  const hudVisible = ref(true)
  const sidebarTab = ref<SidebarTab>('controls')
  const isMobile = ref(typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT_PX : false)
  const mobileSheetOpen = ref(true)
  const compareOpen = ref(false)
  const hasInteracted = ref(false)
  const modelStates = reactive<ModelStateMap>(createInitialModelStates())

  const desktopLeftInset = computed(() =>
    !isMobile.value && hudVisible.value ? SIDEBAR_WIDTH_PX : 0,
  )

  const updateModelState = <TId extends ModelId>(
    id: TId,
    state: ModelStateMap[TId],
  ): void => {
    modelStates[id] = state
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
        onUserInteract: () => {
          hasInteracted.value = true
        },
      },
      theme.value,
      desktopLeftInset.value,
    )
    stage.setModel(activeModelId.value, true)
  }

  const unmountStage = (): void => {
    if (!stage) return
    stage.dispose()
    stage = null
  }

  const dispatch = (action: ModelAction): void => {
    stage?.dispatch(action)
  }

  const setSidebarTab = (tab: SidebarTab): void => {
    sidebarTab.value = tab
    if (isMobile.value && !mobileSheetOpen.value) {
      mobileSheetOpen.value = true
    }
  }

  const toggleDossier = (): void => {
    compareOpen.value = false
    if (!hudVisible.value) {
      hudVisible.value = true
      sidebarTab.value = 'dossier'
      mobileSheetOpen.value = true
      return
    }
    if (isMobile.value && !mobileSheetOpen.value) {
      mobileSheetOpen.value = true
      sidebarTab.value = 'dossier'
      return
    }
    sidebarTab.value = sidebarTab.value === 'dossier' ? 'controls' : 'dossier'
  }

  const toggleMobileSheet = (): void => {
    mobileSheetOpen.value = !mobileSheetOpen.value
  }

  const toggleCompare = (force?: boolean): void => {
    compareOpen.value = typeof force === 'boolean' ? force : !compareOpen.value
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

  watch(activeModelId, (nextId) => {
    document.documentElement.dataset.model = nextId
    stage?.setModel(nextId, false)
  }, { immediate: true })

  watch(
    theme,
    (nextTheme) => {
      applyDocumentTheme(nextTheme)
      stage?.setTheme(nextTheme)
    },
    { immediate: true },
  )

  watch(desktopLeftInset, (inset) => {
    stage?.setLeftInset(inset, false)
  })

  const handleViewportResize = (): void => {
    isMobile.value = window.innerWidth <= MOBILE_BREAKPOINT_PX
  }

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (isEditableTarget(event.target)) return

    if (event.key === 'Escape' && compareOpen.value) {
      event.preventDefault()
      compareOpen.value = false
      return
    }

    const lower = event.key.toLowerCase()
    if (lower === 'c') {
      event.preventDefault()
      toggleCompare()
      return
    }

    if (compareOpen.value) return

    if (event.code === 'Space') {
      event.preventDefault()
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur()
      }
      dispatch({ type: 'primary' })
      return
    }

    if (lower === 'i') {
      event.preventDefault()
      toggleDossier()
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
    theme,
    hudVisible,
    sidebarTab,
    mobileSheetOpen,
    compareOpen,
    isMobile,
    hasInteracted,
    modelStates,
    mountStage,
    unmountStage,
    dispatch,
    setSidebarTab,
    toggleDossier,
    toggleMobileSheet,
    toggleCompare,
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
