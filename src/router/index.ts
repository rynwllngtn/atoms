import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { ATOMIC_MODELS, MODEL_META_BY_ID } from '@/data/models'
import type { ModelId } from '@/engine/types'
import AtomModelView from '@/views/AtomModelView.vue'
import HomeView from '@/views/HomeView.vue'
import ModelDetailsView from '@/views/ModelDetailsView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    modelId?: ModelId
    isHome?: boolean
    isDetails?: boolean
  }
}

const modelRoutes: RouteRecordRaw[] = ATOMIC_MODELS.flatMap((model) => [
  {
    path: model.path,
    name: model.id,
    component: AtomModelView,
    props: { modelId: model.id },
    meta: { modelId: model.id },
  },
  {
    path: `${model.path}/detalhes`,
    name: `${model.id}-details`,
    component: ModelDetailsView,
    props: { modelId: model.id },
    meta: { modelId: model.id, isDetails: true },
  },
])

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { isHome: true },
      beforeEnter: (to) => (to.hash.startsWith('#/') ? to.hash.slice(1) : true),
    },
    ...modelRoutes,
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.afterEach((to) => {
  const modelId = to.meta.modelId
  if (modelId) {
    const meta = MODEL_META_BY_ID[modelId]
    document.title = to.meta.isDetails
      ? `${meta.title} · Detalhes · Modelos Atômicos 3D`
      : `${meta.title} (${meta.year}) · Modelos Atômicos 3D`
  } else {
    document.title = 'Modelos Atômicos 3D'
  }
})

export default router