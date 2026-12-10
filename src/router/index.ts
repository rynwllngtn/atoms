import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { ATOMIC_MODELS, MODEL_META_BY_ID } from '@/data/models'
import type { ModelId } from '@/engine/types'
import AtomModelView from '@/views/AtomModelView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    modelId?: ModelId
  }
}

const modelRoutes: RouteRecordRaw[] = ATOMIC_MODELS.map((model) => ({
  path: model.path,
  name: model.id,
  component: AtomModelView,
  props: { modelId: model.id },
  meta: { modelId: model.id },
}))

const router = createRouter({
  // Hash history guarantees direct links and refreshes work offline and on GitHub Pages without 404 rewrites
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/dalton' },
    ...modelRoutes,
    { path: '/:pathMatch(.*)*', redirect: '/dalton' },
  ],
})

router.afterEach((to) => {
  const modelId = to.meta.modelId
  if (modelId) {
    const meta = MODEL_META_BY_ID[modelId]
    document.title = `${meta.title} (${meta.year}) · Modelos Atômicos 3D`
  } else {
    document.title = 'Modelos Atômicos 3D'
  }
})

export default router