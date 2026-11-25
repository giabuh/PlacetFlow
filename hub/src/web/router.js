// SPDX-License-Identifier: Apache-2.0
import { createRouter, createWebHistory } from 'vue-router'
import Home from './pages/Home.vue'
import PluginDetail from './pages/PluginDetail.vue'
import PackDetail from './pages/PackDetail.vue'
import Trust from './pages/Trust.vue'
import Soon from './pages/Soon.vue'

export const routes = [
  { path: '/', component: Home },
  { path: '/plugin/:id', component: PluginDetail, props: true },
  { path: '/goi/:slug', component: PackDetail, props: true },
  { path: '/tin-cay', component: Trust },
  // Task 8 replaces Soon with the real pages.
  { path: '/dang-len', component: Soon },
  { path: '/cua-toi', component: Soon },
  { path: '/kiem-duyet', component: Soon },
  { path: '/:rest(.*)*', component: Soon, props: { missing: true } },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})
