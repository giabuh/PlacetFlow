// SPDX-License-Identifier: Apache-2.0
// Which app routes a tool may inject. A tool declares them; c.get/post/put/del refuse the rest.
import { KINDS } from './the-loai.ts'
import type { RoutePattern } from './types.ts'

export class ReachError extends Error {}
// ':x' is one non-empty segment; '.' and '..' (also percent-encoded) never match, so an id cannot climb out of its route.
const dots = /^(\.|%2e){1,2}$/i
export const match = (pattern: string, path: string): boolean => {
  const a = pattern.split('/'), b = path.split('/')
  return a.length === b.length && a.every((s, i) => (s.startsWith(':') ? b[i] !== '' && !dots.test(b[i]) : s === b[i]))
}
// app.inject sends new URL(path).pathname, which turns '\\' into '/', drops tab/CR/LF and cuts at '#': refuse any path it would rewrite.
const sent = (path: string): string | null => { const raw = path.split('?')[0]; try { return new URL(raw, 'http://localhost').pathname === raw ? raw : null } catch { return null } }
export const allowed = (routes: readonly RoutePattern[], method: string, path: string): boolean => { const p = sent(path); return p !== null && routes.some(([m, r]) => m === method && match(r, p)) }
export const NEVER: readonly RoutePattern[] = [   // verified against tool-catalog.md section 6 (dev routes)
  ['POST', '/api/users/:id/password'], ['POST', '/api/admin/plugins/:id/secret'], ['POST', '/api/admin/plugins'],
  ['POST', '/api/admin/plugins/url/preview'], ['POST', '/api/admin/plugins/url/install'], ['POST', '/api/admin/plugins/catalog/import'],
  ['POST', '/api/admin/plugins/catalog/refresh'], ['POST', '/api/admin/lien-thong/goi-y'], ['POST', '/api/admin/lien-thong/csv'],
  ['POST', '/api/lien-thong/tep/xem-truoc'], ['POST', '/api/lien-thong/tep/goi-y'], ['POST', '/api/lien-thong/tep'], ['GET', '/api/lien-thong/tep/:slug/mau'],
  ['GET', '/api/lien-thong/tep/:slug/du-lieu'], // the rows of a unit's file, kept to its head and whoever sent it
  ['GET', '/api/lien-thong/nguon/:view/du-lieu'], // the rows of a unit's own software, kept to its head
  ['POST', '/api/quy-che/:ma/de-xuat'], ['GET', '/api/documents/:id/pdf'], ['POST', '/api/admin/ban-tin/gui'],
  ['POST', '/api/plugin/jobs/acquire'], ['POST', '/api/plugin/jobs/:jobId/complete'], ['POST', '/api/plugin/jobs/:jobId/fail'],
  ['POST', '/api/admin/goi/xem-truoc'], ['POST', '/api/admin/goi/cai'], ['POST', '/api/admin/goi/de-xuat'], ['POST', '/api/admin/processes/preview'],
  ['POST', '/api/agent/draft'], ['POST', '/api/tasks/:id/clarification'], ['POST', '/api/files'], ['POST', '/api/quy-che'],
  ['POST', '/api/tro-ly'], ['POST', '/api/admin/builder/suggest'], ['POST', '/api/admin/canvas/export'], ['POST', '/api/admin/canvas/import'],
  ['POST', '/api/bai-hoc/de-xuat'], ['POST', '/api/admin/processes'],
]   // raw deploy included: tool 22 deploys only by linking to the canvas
export const CONSEQUENTIAL: RoutePattern[] = Object.values(KINDS).flat()
