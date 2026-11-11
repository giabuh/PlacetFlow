// SPDX-License-Identifier: Apache-2.0
// The assistant's web door and its log. The asker is always the signed-in person: no field of the body names anyone.
import { HttpError } from '../errors.js'
import { TEXT } from './tro-ly.js'
import { trangOf, truocOf, docTrang as readPage } from './ngu-canh.js'
import { docViecCho } from './viec-cho.js'
import { MIN, MAX } from './lenh.js'
import { thongKe, KENH, KET_QUA } from './nhat-ky.js'

const CODE = /^[a-z0-9_-]{1,40}$/
const NO_VIEW = 'Bạn không có quyền xem nhật ký trợ lý'
const BAD = 'Bộ lọc không hợp lệ'
// The AI queue limits AI questions per person; this bounds everything else per client, including the log rows each call writes.
const ROUTE_LIMIT = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }

export function troLyRoutes(app, { troLy, troLyChat, nhatKy, deNghi, log, gw, bffToken, deps = {} }) {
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

  // The assistant's reading, live (spec AI làm giúp, K3+K4): each step as an event `buoc` while it runs, then `ket-qua` with the
  // answer (and, for a spending question, the drafted request), or `loi`. The asker's own token reads every row, as on POST.
  // The page is read through the app's own routes with the asker's own authorization: the same figures and rights as the screen.
  const getAs = (req) => async (path) => {
    const r = await app.inject({ method: 'GET', url: path, headers: { authorization: req.headers.authorization } })
    return r.statusCode === 200 ? r.json() : null
  }
  const docNganSach = gw && bffToken ? async () => gw(await bffToken(), '/data/ekg_ngan_sach') : null
  const docTrang = deps.docTrang ?? ((page, req) => readPage(page, getAs(req), { docNganSach }))

  app.get('/api/tro-ly/suy-luan', ROUTE_LIMIT, async (req, reply) => {
    const q = typeof req.query?.cau === 'string' ? req.query.cau.trim() : ''
    if (q.length < MIN || q.length > MAX) throw new HttpError(400, TEXT.ngan)
    const raw = reply.raw
    let closed = false
    raw.on('close', () => { closed = true })
    const send = (event, data) => {
      if (closed) return
      try { raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) } catch { closed = true }
    }
    reply.hijack()
    raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    raw.flushHeaders()
    try {
      const page = trangOf(req.query)
      let nguCanh = null
      if (page) {
        send('buoc', { ma: 'trang', loai: 'trang', trangThai: 'dang', nhan: 'Đọc trang đang mở' })
        nguCanh = await docTrang(page, req).catch((err) => { log.warn({ err }, 'tro ly: the page could not be read'); return null })
        send('buoc', nguCanh ? { ma: 'trang', loai: 'trang', trangThai: 'xong', nhan: 'Đọc trang đang mở', chiTiet: nguCanh.moTa }
          : { ma: 'trang', loai: 'trang', trangThai: 'loi', nhan: 'Đọc trang đang mở', chiTiet: 'Không đọc được trang đang mở' })
      }
      const truoc = truocOf(req.query)
      const nguon = { viecCho: () => docViecCho(getAs(req)) }
      const out = await troLy.hoi({ user: req.user, text: q, kenh: 'web', onStep: (e) => send('buoc', e), nguCanh, truoc, nguon })
      let draft = null
      if (out.chi && deNghi) {
        send('buoc', { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'dang', nhan: 'Soạn sẵn đề nghị' })
        draft = await deNghi.soan(req.user, q).catch((err) => {
          log.warn({ err }, 'tro ly: the request could not be drafted')
          return null
        })
        send('buoc', draft
          ? { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'xong', nhan: 'Soạn sẵn đề nghị', chiTiet: draft.name, nut: [{ key: `Process:${draft.key}`, kind: 'Process', nhan: draft.name },
            ...draft.dieu.map((d) => ({ key: `Clause:${d.ma}#${d.ref}`, kind: 'Clause', nhan: [d.ref, d.tieuDe].filter(Boolean).join(': ') }))] }
          : { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'loi', nhan: 'Soạn sẵn đề nghị', chiTiet: 'Không có quy trình phù hợp mà bạn được gửi' })
      }
      send('ket-qua', { ...out, ...(draft?.aiNgoai && { aiNgoai: true }), deNghi: draft, trang: nguCanh ? page : null, nguCanhLoi: Boolean(page && !nguCanh) })
    } catch (err) {
      if (!(err instanceof HttpError)) log.error({ err }, 'tro ly stream failed')
      send('loi', { message: err instanceof HttpError ? err.message : 'Trợ lý chưa trả lời được, hãy thử lại' })
    }
    if (!closed) raw.end()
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
