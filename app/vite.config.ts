// SPDX-License-Identifier: Apache-2.0
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { packWebFiles } from './server/infra/web-files.ts'

// The signed-out pages have real paths (the BFF sends their HTML: server/dich-vu/routes.ts); the dev server does the same.
const trangCongKhai = (mock: boolean): Plugin => ({
  name: 'trang-cong-khai',
  configureServer(server) {
    if (mock) server.middlewares.use('/public', async (req, res) => {
      const { publicAnswer } = await server.ssrLoadModule('/dev/public.mock.ts') as typeof import('./web/dev/public.mock.ts')
      const { status, body } = publicAnswer((req.originalUrl ?? '').split('?')[0], new URL(req.headers.referer ?? 'http://localhost/').searchParams)
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    })
    server.middlewares.use((req, _res, next) => {
      const [path, query] = (req.url ?? '').split('?')
      const file = /^\/ghi-danh\/[^./]+$/.test(path) ? '/ghi-danh.html' : /^\/(dich-vu|phieu)(\/[^./]*)?$/.test(path) ? '/dich-vu.html' : path === '/man-hinh' ? '/man-hinh.html' : /^\/v\/[^./]*$/.test(path) ? '/verify.html' : null
      if (file) req.url = file + (query ? `?${query}` : '')
      next()
    })
  },
})

// The server sends these packed files (server/infra/web-files.ts).
const pack = (): Plugin => {
  let out = ''
  return { name: 'pack-web-files', apply: 'build', configResolved(c) { out = resolve(c.root, c.build.outDir) }, closeBundle: () => packWebFiles(out) }
}

export default defineConfig(({ mode }) => ({
  root: 'web',
  plugins: [vue(), tailwindcss(), trangCongKhai(mode === 'mock'), pack()],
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
  server: { port: 5173, proxy: { '/api': 'http://localhost:9080', '/auth': 'http://localhost:9080', '/public': 'http://localhost:9080' } },
}))
