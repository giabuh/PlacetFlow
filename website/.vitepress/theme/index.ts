// SPDX-License-Identifier: Apache-2.0
import { h } from 'vue'
import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import DocsHome from './DocsHome.vue'
import MermaidDiagram from './MermaidDiagram.vue'
import ReadingProgress from './ReadingProgress.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'layout-top': () => h(ReadingProgress),
    }),
  enhanceApp({ app }) {
    app.component('DocsHome', DocsHome)
    app.component('MermaidDiagram', MermaidDiagram)
  },
} satisfies Theme
