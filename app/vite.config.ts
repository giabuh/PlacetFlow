// SPDX-License-Identifier: Apache-2.0
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// The signed-out pages have real paths (the BFF sends their HTML: server/dich-vu/routes.ts); the dev server does the same.
const trangCongKhai = (): Plugin => ({
  name: 'trang-cong-khai',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [path, query] = (req.url ?? '').split('?')
      const file = /^\/ghi-danh\/[^./]+$/.test(path) ? '/ghi-danh.html' : /^\/(dich-vu|phieu)(\/[^./]*)?$/.test(path) ? '/dich-vu.html' : path === '/man-hinh' ? '/man-hinh.html' : null
      if (file) req.url = file + (query ? `?${query}` : '')
      next()
    })
  },
})

export default defineConfig(({ mode }) => ({
  root: 'web',
  plugins: [vue(), tailwindcss(), trangCongKhai()],
  // `vite --mode mock` swaps the API client for sample data (web/dev/), so the UI runs without Keycloak or the BFF.
  resolve: mode === 'mock' ? { alias: [{ find: /^(\.{1,2}\/)+core\/api\.ts$/, replacement: resolve('web/dev/api.mock.ts') },
    { find: /^node:path$/, replacement: resolve('web/dev/path-shim.ts') },
    { find: /^node:worker_threads$/, replacement: resolve('web/dev/worker-threads-shim.ts') }] } : {},
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: { input: { guest: resolve('web/ghi-danh.html'), main: resolve('web/index.html'), verify: resolve('web/verify.html'), dichVu: resolve('web/dich-vu.html'), manHinh: resolve('web/man-hinh.html') } },
  },
  server: { port: 5173, proxy: { '/api': 'http://localhost:9080', '/auth': 'http://localhost:9080', '/public': 'http://localhost:9080', '^/v/': 'http://localhost:9080' } },
}))
