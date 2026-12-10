<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ModelDock from '@/components/ModelDock.vue'
import StageCanvas from '@/components/StageCanvas.vue'
import { provideAtomStage } from '@/composables/useAtomStage'
import { isModelId, MODEL_META_BY_ID } from '@/data/models'
import type { ModelId } from '@/engine/types'

const route = useRoute()
const mobileSheetEl = ref<HTMLElement | null>(null)
const homePreviewModelId = ref<ModelId>('quantum')

const isHome = computed(() => route.meta.isHome === true)
const isDetails = computed(() => route.meta.isDetails === true)

const activeModelId = computed<ModelId>(() => {
  if (isHome.value) {
    return homePreviewModelId.value
  }
  const candidate = route.meta.modelId
  return isModelId(candidate) ? candidate : 'dalton'
})

const activeMeta = computed(() => MODEL_META_BY_ID[activeModelId.value])

const {
  theme,
  hudVisible,
  annotationsVisible,
  isMobile,
  mobileSheetOpen,
  setMobileSheetHeight,
  toggleAnnotations,
  toggleTheme,
  toggleHud,
  toggleMobileSheet,
  resetCamera,
} = provideAtomStage(activeModelId, isHome, isDetails, (id) => {
  homePreviewModelId.value = id
})

watch(
  [mobileSheetEl, isMobile, hudVisible, isHome, isDetails],
  ([el, mobile, visible, home, details], _prev, onCleanup) => {
    if (!el || !mobile || !visible || home || details) return

    const syncHeight = (): void => {
      const rect = el.getBoundingClientRect()
      if (rect.height > 0) {
        setMobileSheetHeight(window.innerHeight - rect.top)
      }
    }

    syncHeight()
    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(syncHeight)
    observer.observe(el)
    onCleanup(() => {
      observer.disconnect()
    })
  },
  { flush: 'post' },
)
</script>

<template>
  <main class="app-shell">
    <!-- Persistent full-viewport WebGL stage + floating 3D leader-line callouts -->
    <StageCanvas />

    <!-- Home landing screen layered softly above the ambient 3D backdrop -->
    <Transition name="fade-fast">
      <RouterView v-if="isHome" />
    </Transition>

    <template v-if="!isHome">
      <!-- Full-width horizontal chronological timeline header -->
      <div
        class="header-anchor"
        :class="{ 'is-hidden': !hudVisible && !isDetails }"
        :aria-hidden="!hudVisible && !isDetails"
      >
        <ModelDock />
      </div>

      <!-- Dedicated scrollable per-model details page -->
      <Transition name="fade-fast">
        <RouterView v-if="isDetails" />
      </Transition>

      <template v-if="!isDetails">
        <!-- Compact floating bottom control dock (desktop / 4:3 projector) -->
        <div
          v-if="!isMobile"
          class="dock-anchor"
          :class="{ 'is-hidden': !hudVisible }"
          :aria-hidden="!hudVisible"
        >
          <section class="bottom-dock" aria-label="Controles do modelo ativo">
            <div class="dock-route-slot">
              <RouterView v-slot="{ Component, route: currentRoute }">
                <Transition name="fade-fast" mode="out-in">
                  <component :is="Component" :key="currentRoute.path" />
                </Transition>
              </RouterView>
            </div>
          </section>
        </div>

        <!-- Mobile collapsible bottom sheet with inline utility controls -->
        <div v-else-if="hudVisible" ref="mobileSheetEl" class="mobile-sheet">
          <div class="sheet-bar">
            <span class="sheet-grip" aria-hidden="true" />
            <button
              type="button"
              class="sheet-handle"
              :aria-expanded="mobileSheetOpen"
              @click="toggleMobileSheet"
            >
              <strong class="sheet-title">{{ activeMeta.title }}</strong>
              <span class="sheet-year">{{ activeMeta.year }}</span>
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                :class="{ 'is-rotated': !mobileSheetOpen }"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            <div class="sheet-actions">
              <RouterLink
                :to="`${activeMeta.path}/detalhes`"
                class="mini-btn"
                aria-label="Ver detalhes do modelo"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="8" y1="13" x2="16" y2="13" />
                  <line x1="8" y1="17" x2="13" y2="17" />
                </svg>
              </RouterLink>
              <button
                type="button"
                class="mini-btn"
                :class="{ 'is-active': annotationsVisible }"
                :aria-pressed="annotationsVisible"
                aria-label="Alternar rótulos 3D"
                @click="toggleAnnotations"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
                  <circle cx="7" cy="7" r="1" fill="currentColor" />
                </svg>
              </button>
              <button type="button" class="mini-btn" aria-label="Resetar câmera" @click="resetCamera">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
              <button type="button" class="mini-btn" aria-label="Alternar tema" @click="toggleTheme">
                <svg v-if="theme === 'dark'" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
                </svg>
                <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              </button>
            </div>
          </div>

          <div v-if="mobileSheetOpen" class="mobile-sheet-body thin-scroll">
            <RouterView v-slot="{ Component, route: currentRoute }">
              <Transition name="fade-fast" mode="out-in">
                <component :is="Component" :key="currentRoute.path" />
              </Transition>
            </RouterView>
          </div>
        </div>

        <!-- Discreet bottom-left restore button visible only while the interface is hidden -->
        <Transition name="fade-fast">
          <button
            v-if="!hudVisible"
            type="button"
            class="restore-btn"
            title="Mostrar interface"
            aria-label="Mostrar interface"
            @click="toggleHud"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </Transition>
      </template>
    </template>
  </main>
</template>

<style scoped>
.app-shell {
  position: relative;
  width: 100vw;
  height: 100vh;
  width: 100dvw;
  height: 100dvh;
  overflow: hidden;
}

.header-anchor {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 20;
  pointer-events: none;
  transform: translateY(0);
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
}

.header-anchor.is-hidden {
  transform: translateY(-100%);
  opacity: 0;
  pointer-events: none;
}

.dock-anchor {
  position: fixed;
  left: 50%;
  bottom: 14px;
  max-width: calc(100vw - 24px);
  transform: translate(-50%, 0);
  z-index: 22;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
}

.dock-anchor.is-hidden {
  transform: translate(-50%, calc(100% + 22px));
  opacity: 0;
  pointer-events: none;
}

.bottom-dock {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 46px;
  padding: 0.42rem 0.56rem;
  border-radius: 13px;
  border: 1px solid var(--border);
  background: var(--rail-bg);
  box-shadow:
    var(--shadow-float),
    inset 0 1px 0 color-mix(in srgb, #ffffff 8%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.dock-route-slot {
  display: flex;
  align-items: center;
  min-width: 0;
}

.restore-btn {
  position: fixed;
  left: max(12px, env(safe-area-inset-left));
  bottom: max(12px, env(safe-area-inset-bottom));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-primary);
  opacity: 0.42;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  z-index: 30;
  transition: opacity 0.18s ease, background-color 0.14s ease;
}

.restore-btn:hover,
.restore-btn:focus-visible {
  opacity: 1;
  background: var(--surface-hover);
}

/* Mobile collapsible bottom sheet */
.mobile-sheet {
  position: fixed;
  left: max(8px, env(safe-area-inset-left));
  right: max(8px, env(safe-area-inset-right));
  bottom: max(8px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--rail-bg);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  overflow: visible;
  z-index: 22;
}

.sheet-bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 48px;
  padding: 5px 0.48rem 0 0.78rem;
}

.sheet-grip {
  position: absolute;
  top: 5px;
  left: 50%;
  width: 32px;
  height: 3.5px;
  border-radius: 999px;
  background: var(--text-muted);
  opacity: 0.34;
  transform: translateX(-50%);
  pointer-events: none;
}

.sheet-handle {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  color: var(--text-primary);
}

.sheet-title {
  font-family: var(--font-serif);
  font-size: 0.96rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sheet-year {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.03em;
  color: var(--text-muted);
}

.sheet-handle svg {
  flex-shrink: 0;
  color: var(--text-muted);
  transition: transform 0.18s ease;
}

.sheet-handle svg.is-rotated {
  transform: rotate(180deg);
}

.sheet-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  color: var(--text-secondary);
  text-decoration: none;
}

.mini-btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
}

.mobile-sheet-body {
  display: flex;
  flex-direction: column;
  max-height: 46dvh;
  overflow-y: auto;
  padding: 0.62rem 0.72rem 0.76rem;
  border-top: 1px solid var(--rule);
  border-radius: 0 0 14px 14px;
}

@media (max-width: 920px) and (min-width: 769px) {
  .bottom-dock {
    padding: 0.34rem 0.42rem;
  }
}
</style>