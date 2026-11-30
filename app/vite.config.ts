// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  root: 'web',
  plugins: [vue(), tailwindcss()],
  // `vite --mode mock` swaps the API client for sample data (web/dev/), so the UI runs without Keycloak or the BFF.
  resolve: mode === 'mock' ? { alias: [{ find: /^(\.{1,2}\/)+core\/api\.ts$/, replacement: resolve('web/dev/api.mock.ts') },
    { find: /^node:path$/, replacement: resolve('web/dev/path-shim.ts') },
    { find: /^node:worker_threads$/, replacement: resolve('web/dev/worker-threads-shim.ts') }] } : {},
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: { input: { main: resolve('web/index.html'), verify: resolve('web/verify.html') } },
  },
  server: { port: 5173, proxy: { '/api': 'http://localhost:9080', '/auth': 'http://localhost:9080', '/public': 'http://localhost:9080', '^/v/': 'http://localhost:9080' } },
}))
