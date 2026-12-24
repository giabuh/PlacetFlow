// SPDX-License-Identifier: Apache-2.0
// The built web app as files: packed once at build time (vite.config.ts), kept by the browser for as long as their name stands.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, gzip } from 'node:zlib'
import type { FastifyInstance } from 'fastify'
import fastifyStatic from '@fastify/static'
import { servesSample } from '../org/public.ts'

const TEXT = /\.(js|css|html|svg)$/
const WORTH = 1024 // bytes: a smaller one fits in one packet anyway

export async function packWebFiles(root: string): Promise<void> {
  const [pages, assets] = await Promise.all([readdir(root), readdir(join(root, 'assets'))])
  await Promise.all([...pages.map((f) => join(root, f)), ...assets.map((f) => join(root, 'assets', f))].filter((f) => TEXT.test(f)).map(async (file) => {
    const plain = await readFile(file)
    if (plain.length < WORTH) return
    await Promise.all([writeFile(file + '.br', await promisify(brotliCompress)(plain)), writeFile(file + '.gz', await promisify(gzip)(plain, { level: 9 }))])
  }))
}

export function serveWebFiles(app: FastifyInstance, root: string, demoData: boolean): void {
  // The landing's sample content names school words; a clean deployment must not serve it (spec: clean deployments).
  app.register(fastifyStatic, { root, allowedPath: (pathname) => servesSample(pathname, demoData), preCompressed: true,
    // Vite puts a hash of the content into the names under assets/. Everything else keeps its name when it changes.
    setHeaders: (reply, path) => { reply.header('Cache-Control', path.startsWith(join(root, 'assets/')) ? 'public, max-age=31536000, immutable' : 'no-cache') } })
}
