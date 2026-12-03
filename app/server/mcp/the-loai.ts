// SPDX-License-Identifier: Apache-2.0
// Every kind of web card and the only (method, path pattern) pairs a card of that kind may hold.
import type { RoutePattern, WebCardKind } from './types.ts'

export const KINDS: Record<WebCardKind, readonly RoutePattern[]> = {
  'ban-tin':   [['POST', '/api/ban-tin/giao-tam'], ['POST', '/api/ban-tin/da-kiem-tra']],
  'van-ban':   [['POST', '/api/documents/:id/revoke'], ['POST', '/api/documents/:id/cap-lai']],
  'lien-thong':[['POST', '/api/tasks/:id'], ['PUT', '/api/lien-thong/nguon/:view/ap-ngay'], ['PUT', '/api/admin/lien-thong/nguon/:view/dich'],
                ['POST', '/api/admin/lien-thong/nguon'], ['PUT', '/api/lien-thong/tep/:slug/phu-trach'], ['POST', '/api/admin/lien-thong/csv/:slug/lam-moi'],
                ['PATCH', '/api/admin/lien-thong/nguon/:view'], ['DELETE', '/api/admin/lien-thong/nguon/:view']],
  'quy-che':   [['POST', '/api/quy-che/:ma/lien-ket']],
  'quy-trinh': [['POST', '/api/admin/deadletters/:jobId/retry'], ['POST', '/api/bai-hoc/an'], ['POST', '/api/bai-hoc/luat']],
  'to-chuc':   [['POST', '/api/users'], ['PUT', '/api/users/:id'], ['POST', '/api/users/:id/enabled'], ['POST', '/api/units'],
                ['PUT', '/api/units/:ma'], ['POST', '/api/role-admin'], ['PUT', '/api/role-admin/:ma']],
  'cau-hinh':  [['PUT', '/api/admin/config']],
  'plugin':    [['POST', '/api/admin/plugins/catalog/install'], ['POST', '/api/admin/plugins/:id/enable'],
                ['POST', '/api/admin/plugins/:id/disable'], ['DELETE', '/api/admin/plugins/:id']],
}
// Frozen so the executor's re-check compares against the same table the store checked.
for (const pairs of Object.values(KINDS)) { for (const p of pairs) Object.freeze(p); Object.freeze(pairs) }
Object.freeze(KINDS)
