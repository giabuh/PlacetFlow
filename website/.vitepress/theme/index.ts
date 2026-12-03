// SPDX-License-Identifier: Apache-2.0
import { h, nextTick, onMounted, watch } from 'vue'
import { useRoute, type Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import DocsHome from './DocsHome.vue'
import MermaidDiagram from './MermaidDiagram.vue'
import ReadingProgress from './ReadingProgress.vue'
import './custom.css'

// Deep pages (an ADR) sit far down the sidebar; bring the active link up near the top when it is out of view.
function revealActiveSidebarLink() {
  const bar = document.querySelector<HTMLElement>('.VPSidebar')
  const item = bar?.querySelector<HTMLElement>('.VPSidebarItem.is-active > .item')
  if (!bar || !item) return
  const barBox = bar.getBoundingClientRect()
  const box = item.getBoundingClientRect()
  const navH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 64
  if (box.top >= barBox.top + navH && box.bottom <= barBox.bottom) return
  bar.scrollTop += box.top - barBox.top - navH - 48
}

export default {
  extends: DefaultTheme,
  Layout: {
    setup() {
      const route = useRoute()
      const reveal = () => nextTick(() => requestAnimationFrame(revealActiveSidebarLink))
      onMounted(reveal)
      watch(() => route.path, reveal)
      return () =>
        h(DefaultTheme.Layout, null, {
          'layout-top': () => h(ReadingProgress),
        })
    },
  },
  enhanceApp({ app }) {
    app.component('DocsHome', DocsHome)
    app.component('MermaidDiagram', MermaidDiagram)
  },
} satisfies Theme
