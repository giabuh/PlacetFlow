// SPDX-License-Identifier: Apache-2.0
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
  { path: '/', component: Home, meta: { title: 'Tìm mẫu' } },
  { path: '/plugin/:id', component: PluginDetail, props: true },
  { path: '/goi/:slug', component: PackDetail, props: true },
  { path: '/tin-cay', component: Trust, meta: { title: 'Độ tin cậy' } },
  { path: '/dang-len', component: Upload, meta: { title: 'Đăng mẫu' } },
  { path: '/cua-toi', component: Mine, meta: { title: 'Mẫu của tôi' } },
  { path: '/kiem-duyet', component: Review, meta: { title: 'Kiểm duyệt' } },
  { path: '/:rest(.*)*', component: NotFound, meta: { title: 'Không tìm thấy trang' } },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
})

// A page about one template replaces this with its name once it has it.
export const setTitle = (title: unknown): void => { document.title = [title, 'Kho mẫu PlacetFlow'].filter(Boolean).join(' · ') }
router.afterEach((to, from) => {
  if (to.path !== from.path) setTitle(to.meta.title)
})

// The way back to the list keeps what was searched there.
export const listAddress = (): string => {
  const back = (history.state as { back?: unknown } | null)?.back
  return typeof back === 'string' && /^\/(\?|$)/.test(back) ? back : '/'
}
