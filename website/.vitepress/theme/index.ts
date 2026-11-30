// SPDX-License-Identifier: Apache-2.0
import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import DocsHome from './DocsHome.vue'
import MermaidDiagram from './MermaidDiagram.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('DocsHome', DocsHome)
    app.component('MermaidDiagram', MermaidDiagram)
  },
} satisfies Theme
