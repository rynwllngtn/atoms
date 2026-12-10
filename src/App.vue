<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ModelDock from '@/components/ModelDock.vue'
import StageCanvas from '@/components/StageCanvas.vue'
import { provideAtomStage } from '@/composables/useAtomStage'
import { isModelId, MODEL_META_BY_ID } from '@/data/models'
import type { ModelId } from '@/engine/types'

const route = useRoute()

const activeModelId = computed<ModelId>(() => {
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
  toggleAnnotations,
  toggleTheme,
  toggleHud,
  toggleMobileSheet,
  resetCamera,
} = provideAtomStage(activeModelId)
</script>

<template>
  <main class="app-shell">
    <!-- Persistent full-viewport WebGL stage + floating 3D leader-line callouts -->
    <StageCanvas />

    <!-- Full-width horizontal chronological timeline header -->
    <div
      class="header-anchor"
      :class="{ 'is-hidden': !hudVisible }"
      :aria-hidden="!hudVisible"
    >
      <ModelDock />
    </div>

    <!-- Discreet borderless title in the upper-left corner on desktop / 4:3 projector -->
    <Transition name="plate-swap" mode="out-in">
      <header
        v-if="!isMobile && hudVisible"
        :key="activeMeta.id"
        class="stage-caption"
      >
        <p class="caption-eyebrow">
          <span class="caption-index">{{ activeMeta.indexLabel }} / 05</span>
          <span aria-hidden="true">·</span>
          <span>{{ activeMeta.year }}</span>
        </p>
        <h1 class="caption-title">{{ activeMeta.title }}</h1>
        <p class="caption-subtitle">{{ activeMeta.subtitle }}</p>
      </header>
    </Transition>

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

        <span class="dock-sep" aria-hidden="true" />

        <div class="dock-utils" role="group" aria-label="Ações de visualização">
          <button
            type="button"
            class="util-btn"
            :class="{ 'is-active': annotationsVisible }"
            :aria-pressed="annotationsVisible"
            :title="annotationsVisible ? 'Ocultar rótulos 3D (L)' : 'Mostrar rótulos 3D (L)'"
            @click="toggleAnnotations"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
              <circle cx="7" cy="7" r="1" fill="currentColor" />
            </svg>
            <span class="util-key">L</span>
          </button>

          <button
            type="button"
            class="util-btn"
            title="Resetar câmera (R)"
            aria-label="Resetar posição e zoom da câmera"
            @click="resetCamera"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span class="util-key">R</span>
          </button>

          <button
            type="button"
            class="util-btn util-icon-only"
            :title="theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'"
            :aria-label="theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'"
            @click="toggleTheme"
          >
            <svg
              v-if="theme === 'dark'"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
            </svg>
            <svg
              v-else
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          </button>

          <button
            type="button"
            class="util-btn"
            title="Ocultar interface (H)"
            aria-label="Ocultar interface"
            @click="toggleHud"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
              <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
              <line x1="2" x2="22" y1="2" y2="22" />
            </svg>
            <span class="util-key">H</span>
          </button>
        </div>
      </section>
    </div>

    <!-- Mobile collapsible bottom sheet with inline utility controls -->
    <div v-else-if="hudVisible" class="mobile-sheet">
      <div class="sheet-bar">
        <button
          type="button"
          class="sheet-handle"
          :aria-expanded="mobileSheetOpen"
          @click="toggleMobileSheet"
        >
          <strong class="sheet-title">{{ activeMeta.title }}</strong>
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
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
          <button
            type="button"
            class="mini-btn"
            :class="{ 'is-active': annotationsVisible }"
            :aria-pressed="annotationsVisible"
            aria-label="Alternar rótulos 3D"
            @click="toggleAnnotations"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
              <circle cx="7" cy="7" r="1" fill="currentColor" />
            </svg>
          </button>
          <button type="button" class="mini-btn" aria-label="Resetar câmera" @click="resetCamera">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
          <button type="button" class="mini-btn" aria-label="Alternar tema" @click="toggleTheme">
            <svg v-if="theme === 'dark'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          </button>
          <button type="button" class="mini-btn" aria-label="Ocultar interface" @click="toggleHud">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
              <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
              <line x1="2" x2="22" y1="2" y2="22" />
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
        title="Mostrar interface (H)"
        aria-label="Mostrar interface"
        @click="toggleHud"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <kbd class="kbd-key">H</kbd>
      </button>
    </Transition>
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
  transform: translateY(0);
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
}

.header-anchor.is-hidden {
  transform: translateY(-100%);
  opacity: 0;
  pointer-events: none;
}

.stage-caption {
  position: fixed;
  top: calc(var(--header-height) + 16px);
  left: 20px;
  max-width: 290px;
  pointer-events: none;
  z-index: 12;
  text-shadow: 0 1px 10px var(--stage-bg);
}

.caption-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.34rem;
  margin: 0 0 0.14rem;
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.065em;
  color: var(--text-muted);
}

.caption-index {
  color: var(--accent-text);
  font-weight: 700;
}

.caption-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.56rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.015em;
  color: var(--text-primary);
}

.caption-subtitle {
  margin: 0.22rem 0 0;
  font-size: 0.76rem;
  line-height: 1.32;
  color: var(--text-secondary);
  opacity: 0.88;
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
  gap: 0.55rem;
  min-height: 48px;
  padding: 0.38rem 0.48rem 0.38rem 0.56rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--rail-bg);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.dock-route-slot {
  display: flex;
  align-items: center;
  min-width: 0;
}

.dock-sep {
  width: 1px;
  height: 24px;
  background: var(--rule);
  flex-shrink: 0;
}

.dock-utils {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.util-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.22rem;
  height: 32px;
  padding: 0 0.44rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.util-icon-only {
  width: 32px;
  padding: 0;
}

.util-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border);
  color: var(--text-primary);
}

.util-btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
}

.util-key {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  font-weight: 700;
  opacity: 0.78;
}

.restore-btn {
  position: fixed;
  left: max(12px, env(safe-area-inset-left));
  bottom: max(12px, env(safe-area-inset-bottom));
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  height: 34px;
  padding: 0 0.54rem;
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
  left: 8px;
  right: 8px;
  bottom: max(8px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--rail-bg);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  overflow: hidden;
  z-index: 22;
}

.sheet-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  height: 42px;
  padding: 0 0.45rem 0 0.72rem;
}

.sheet-handle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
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
  font-size: 0.92rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
  gap: 4px;
  flex-shrink: 0;
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  color: var(--text-secondary);
}

.mini-btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
}

.mobile-sheet-body {
  display: flex;
  flex-direction: column;
  max-height: 44dvh;
  overflow-y: auto;
  padding: 0.72rem 0.78rem 0.82rem;
  border-top: 1px solid var(--rule);
}

@media (max-width: 920px) and (min-width: 769px) {
  .util-key {
    display: none;
  }

  .util-btn {
    width: 30px;
    padding: 0;
  }

  .bottom-dock {
    gap: 0.4rem;
    padding: 0.34rem 0.42rem;
  }
}
</style>