<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ComparisonModal from '@/components/ComparisonModal.vue'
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
  isMobile,
  mobileSheetOpen,
  toggleTheme,
  toggleHud,
  toggleMobileSheet,
  toggleCompare,
  resetCamera,
} = provideAtomStage(activeModelId)
</script>

<template>
  <main class="app-shell">
    <!-- Persistent WebGL stage avoids recreating GPU context across SPA route transitions -->
    <StageCanvas />

    <!-- Compact floating plate stamp shown exclusively on mobile screens -->
    <header v-if="isMobile && hudVisible" class="mobile-banner">
      <span class="mobile-year">{{ activeMeta.indexLabel }} · {{ activeMeta.year }}</span>
      <strong class="mobile-title">{{ activeMeta.title }}</strong>
    </header>

    <!-- Minimal top-right utility strip -->
    <div class="utility-bar">
      <template v-if="hudVisible">
        <button
          v-if="isMobile"
          type="button"
          class="util-btn"
          title="Comparar modelos"
          aria-label="Abrir quadro comparativo dos modelos"
          @click="toggleCompare(true)"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="3" x2="21" y1="10" y2="10" />
            <line x1="9" x2="9" y1="10" y2="20" />
          </svg>
        </button>

        <button
          type="button"
          class="util-btn"
          title="Resetar câmera (R)"
          aria-label="Resetar posição e zoom da câmera"
          @click="resetCamera"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <kbd class="kbd-key util-kbd">R</kbd>
        </button>

        <button
          type="button"
          class="util-btn"
          :title="theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'"
          :aria-label="theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'"
          @click="toggleTheme"
        >
          <svg
            v-if="theme === 'dark'"
            viewBox="0 0 24 24"
            width="16"
            height="16"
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
            width="16"
            height="16"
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
      </template>

      <button
        type="button"
        class="util-btn"
        :class="{ 'is-ghost': !hudVisible }"
        :title="hudVisible ? 'Ocultar painel (H)' : 'Mostrar painel (H)'"
        :aria-label="hudVisible ? 'Ocultar painel lateral' : 'Mostrar painel lateral'"
        @click="toggleHud"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <line x1="9" x2="9" y1="4" y2="20" />
        </svg>
        <kbd class="kbd-key util-kbd">H</kbd>
      </button>
    </div>

    <!-- Collapsible editorial left sidebar (desktop / 4:3 projector) -->
    <aside
      v-if="!isMobile"
      class="atlas-rail"
      :class="{ 'is-hidden': !hudVisible }"
      :aria-hidden="!hudVisible"
      aria-label="Atlas dos modelos atômicos"
    >
      <div class="rail-masthead">
        <span class="brand-word">ATOMS</span>
        <span class="brand-span">1803 — 1926+</span>
      </div>

      <ModelDock />

      <div class="rail-route-slot">
        <RouterView v-slot="{ Component, route: currentRoute }">
          <Transition name="plate-swap" mode="out-in">
            <component :is="Component" :key="currentRoute.path" />
          </Transition>
        </RouterView>
      </div>

      <footer class="rail-footer">
        <button
          type="button"
          class="compare-btn"
          @click="toggleCompare(true)"
        >
          <span>Comparar 5 modelos</span>
          <kbd class="kbd-key">C</kbd>
        </button>
      </footer>
    </aside>

    <!-- Mobile bottom dock + collapsible drawer -->
    <div v-else-if="hudVisible" class="mobile-chrome">
      <div class="mobile-sheet" :class="{ 'is-open': mobileSheetOpen }">
        <button
          type="button"
          class="sheet-handle"
          :aria-expanded="mobileSheetOpen"
          @click="toggleMobileSheet"
        >
          <span>{{ mobileSheetOpen ? 'Recolher painel' : 'Controles e ficha' }}</span>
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

        <div v-if="mobileSheetOpen" class="mobile-sheet-body">
          <RouterView v-slot="{ Component, route: currentRoute }">
            <Transition name="plate-swap" mode="out-in">
              <component :is="Component" :key="currentRoute.path" />
            </Transition>
          </RouterView>
        </div>
      </div>

      <ModelDock />
    </div>

    <ComparisonModal />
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

/* Desktop / 4:3 collapsible left rail (264px -> leaves 760x768 near-square on 1024x768) */
.atlas-rail {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: var(--sidebar-width);
  display: flex;
  flex-direction: column;
  background: var(--rail-bg);
  border-right: 1px solid var(--border);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  z-index: 20;
  transform: translateX(0);
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
}

.atlas-rail.is-hidden {
  transform: translateX(-100%);
  opacity: 0;
  pointer-events: none;
}

.rail-masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 38px;
  padding: 0 0.92rem;
  border-bottom: 1px solid var(--rule);
  flex-shrink: 0;
}

.brand-word {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: var(--text-primary);
}

.brand-span {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.03em;
  color: var(--text-muted);
}

.rail-route-slot {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.rail-footer {
  padding: 0.48rem 0.72rem;
  border-top: 1px solid var(--rule);
  flex-shrink: 0;
}

.compare-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0.4rem 0.6rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.compare-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

/* Top-right floating utility buttons */
.utility-bar {
  position: fixed;
  top: max(12px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
  display: flex;
  align-items: center;
  gap: 5px;
  z-index: 30;
}

.util-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.34rem;
  height: 34px;
  min-width: 34px;
  padding: 0 0.5rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-primary);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: background-color 0.14s ease, border-color 0.14s ease, opacity 0.2s ease;
}

.util-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.util-btn.is-ghost {
  opacity: 0.42;
}

.util-btn.is-ghost:hover,
.util-btn.is-ghost:focus-visible {
  opacity: 1;
}

/* Mobile chrome */
.mobile-banner {
  position: fixed;
  top: max(10px, env(safe-area-inset-top));
  left: max(10px, env(safe-area-inset-left));
  max-width: calc(100vw - 172px);
  padding: 0.34rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  z-index: 25;
}

.mobile-year {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.6rem;
  color: var(--accent-text);
}

.mobile-title {
  display: block;
  font-family: var(--font-serif);
  font-size: 0.92rem;
  line-height: 1.18;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mobile-chrome {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  z-index: 20;
  pointer-events: none;
}

.mobile-chrome > * {
  pointer-events: auto;
}

.mobile-sheet {
  display: flex;
  flex-direction: column;
  margin: 0 8px 6px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--rail-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  overflow: hidden;
  box-shadow: var(--shadow-float);
}

.sheet-handle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 34px;
  padding: 0 0.78rem;
  border: 0;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.69rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-secondary);
}

.sheet-handle svg {
  transition: transform 0.18s ease;
}

.sheet-handle svg.is-rotated {
  transform: rotate(180deg);
}

.mobile-sheet-body {
  display: flex;
  flex-direction: column;
  max-height: 36dvh;
  min-height: 0;
  overflow: hidden;
}

@media (max-width: 768px) {
  .util-btn {
    height: 32px;
    min-width: 32px;
    padding: 0 0.42rem;
  }

  .util-kbd {
    display: none;
  }
}
</style>