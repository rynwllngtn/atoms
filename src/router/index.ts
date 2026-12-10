import { createRouter, createWebHistory } from 'vue-router'
import HelloView from '@/views/HelloView.vue'

const router = createRouter({
    history: createWebHistory(),
    routes: [
        { path: '/', redirect: '/hello' },
        { path: '/hello', component: HelloView },
    ],
})

export default router