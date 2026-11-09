// SPDX-License-Identifier: Apache-2.0
// The assistant's web door and its log. The asker is always the signed-in person: no field of the body names anyone.
import { HttpError } from '../errors.js'
import { TEXT } from './tro-ly.js'
import { thongKe, KENH, KET_QUA } from './nhat-ky.js'

const CODE = /^[a-z0-9_-]{1,40}$/
const NO_VIEW = 'Bạn không có quyền xem nhật ký trợ lý'
const BAD = 'Bộ lọc không hợp lệ'
// The AI queue limits AI questions per person; this bounds everything else per client, including the log rows each call writes.
const ROUTE_LIMIT = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }

export function troLyRoutes(app, { troLy, troLyChat, nhatKy, log }) {
  // Mattermost's slash command call (server/tro-ly/chat.js). Outside /api: Mattermost has no Keycloak token; the command token
  // it sends is the check, and the public gateway never forwards /noi-bo.
  app.post('/noi-bo/chat/lenh', async (req, reply) => {
    const out = await troLyChat.lenh(req.body ?? {})
    if (out.status) return reply.code(out.status).send({ message: 'Lệnh không hợp lệ' })
    return out.body
  })

  app.post('/api/tro-ly', ROUTE_LIMIT, async (req) => {
    const q = req.body?.cauHoi
    if (typeof q !== 'string') throw new HttpError(400, TEXT.ngan)
    return troLy.hoi({ user: req.user, text: q.trim(), kenh: 'web' })
  })

  app.get('/api/tro-ly/nhat-ky/quyen', async (req) => {
    try {
      return { xem: await nhatKy.xemDuoc(req.user) }
    } catch (err) {
      log.warn({ err, detail: err.detail }, 'tro ly log permission check failed')
      return { xem: false }
    }
  })

  app.get('/api/tro-ly/nhat-ky', async (req) => {
    const { donVi, kenh, ketQua } = req.query ?? {}
    // A repeated parameter arrives as an array, which the regex would coerce to a string and accept.
    if ((donVi !== undefined && (typeof donVi !== 'string' || !CODE.test(donVi))) || (kenh !== undefined && !KENH.includes(kenh))
      || (ketQua !== undefined && !KET_QUA.includes(ketQua))) throw new HttpError(400, BAD)
    if (!(await nhatKy.xemDuoc(req.user))) throw new HttpError(403, NO_VIEW)
    const [items, tuan] = await Promise.all([nhatKy.doc(req.user, { donVi, kenh, ketQua }), nhatKy.tuan(req.user)])
    return { items, thongKe: thongKe(tuan) }
  })
}
