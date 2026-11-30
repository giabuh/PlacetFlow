// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { createRouter, createWebHistory } from 'vue-router'
import Home from './pages/Home.vue'
import PluginDetail from './pages/PluginDetail.vue'
import PackDetail from './pages/PackDetail.vue'
import Trust from './pages/Trust.vue'
import Upload from './pages/Upload.vue'
import Mine from './pages/Mine.vue'
import Review from './pages/Review.vue'
import NotFound from './pages/NotFound.vue'

export const routes = [
  { path: '/', component: Home },
  { path: '/plugin/:id', component: PluginDetail, props: true },
  { path: '/goi/:slug', component: PackDetail, props: true },
  { path: '/tin-cay', component: Trust },
  { path: '/dang-len', component: Upload },
  { path: '/cua-toi', component: Mine },
  { path: '/kiem-duyet', component: Review },
  { path: '/:rest(.*)*', component: NotFound },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})
