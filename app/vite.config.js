// SPDX-License-Identifier: Apache-2.0
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  root: 'web',
  plugins: [vue(), tailwindcss()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: { input: { main: resolve('web/index.html'), verify: resolve('web/verify.html') } },
  },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8000' } },
})
