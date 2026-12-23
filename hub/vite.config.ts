// SPDX-License-Identifier: Apache-2.0
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // FlowDiagram.vue and friends come from the core's ui/; they must use this project's single copy of Vue.
  resolve: { dedupe: ['vue'], alias: { '@core-ui': here('../app/web/src/ui') } },
  // Nothing as a data: address: the Content-Security-Policy of the site only takes fonts and pictures from its own files.
  build: { assetsInlineLimit: 0 },
  server: { fs: { allow: [here('..')] } },
})
