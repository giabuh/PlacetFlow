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

// A GET through the app's own routes with someone's authorization: JSON on 200, else null.
export const readAs = (app, authorization) => async (path) => {
  const r = await app.inject({ method: 'GET', url: path, headers: { authorization } })
  return r.statusCode === 200 ? r.json() : null
}
// The asker's live readers for the assistant (hoi-dap.js `nguon`), the same on the web and in the chat.
export const nguonAs = (app, authorization) => ({ viecCho: () => docViecCho(readAs(app, authorization)) })

export function troLyRoutes(app, { troLy, troLyChat, nhatKy, deNghi, lamGiup, log, gw, bffToken, deps = {} }) {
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
    return troLy.hoi({ user: req.user, text: q.trim(), kenh: 'web', nguon: nguonAs(app, req.headers.authorization) })
  })

  // The assistant's reading, live (spec AI làm giúp, K3+K4): each step as an event `buoc` while it runs, then `ket-qua` with the
  // answer (and, for a spending question, the drafted request), or `loi`. The asker's own token reads every row, as on POST.
  // The page is read through the app's own routes with the asker's own authorization: the same figures and rights as the screen.
  const getAs = (req) => readAs(app, req.headers.authorization)
  // A preparer's own POST (the clarification draft) as the asker: JSON on 2xx, else the route's status as an error.
  const postAs = (req) => async (path, body) => {
    const r = await app.inject({ method: 'POST', url: path, headers: { authorization: req.headers.authorization }, payload: body ?? {} })
    if (r.statusCode < 200 || r.statusCode > 299) throw new HttpError(r.statusCode, 'Không chuẩn bị được')
    return r.json()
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
    // A model call can take longer than the gateway waits for a byte (60 s): an SSE comment line keeps the stream open.
    const ping = setInterval(() => { if (!closed) try { raw.write(': ping\n\n') } catch { closed = true } }, deps.pingMs ?? 15_000)
    try {
      const page = trangOf(req.query)
      let nguCanh = null
      if (page) {
        send('buoc', { ma: 'trang', loai: 'trang', trangThai: 'dang', nhan: 'Đọc trang đang mở' })
        nguCanh = await docTrang(page, req).catch((err) => { log.warn({ err }, 'tro ly: the page could not be read'); return null })
        send('buoc', nguCanh ? { ma: 'trang', loai: 'trang', trangThai: 'xong', nhan: 'Đọc trang đang mở', chiTiet: nguCanh.moTa }
          : { ma: 'trang', loai: 'trang', trangThai: 'loi', nhan: 'Đọc trang đang mở', chiTiet: 'Không đọc được trang đang mở' })
      }
      // A request to do something on this page (spec AI làm giúp người duyệt): the card to confirm, and Hỏi đáp is not asked.
      const start = Date.now()
      const lg = page && lamGiup ? await lamGiup.thu({ text: q, trang: page, get: getAs(req), post: postAs(req), user: req.user }) : null
      if (lg) {
        send('buoc', { ma: 'lam-giup', loai: 'lam-giup', trangThai: 'xong', nhan: 'Chuẩn bị việc', chiTiet: lg.hanhDong?.tieuDe ?? lg.answer.text })
        nhatKy.ghi({ username: req.user.username, ho_ten: req.user.name ?? '', roles: req.user.roles ?? [], kenh: 'web', kenh_ten: '', lenh: null,
          cau_hoi: q.slice(0, 2000), cach: lg.aiNgoai ? 'ai' : 'luat', ket_qua: lg.hanhDong ? 'tra-loi' : 'khong-du', tra_loi: lg.answer.text, so_can_cu: 0, ms: Date.now() - start })
        send('ket-qua', { ...lg, citations: [], steps: [], search: null, cach: 'lam-giup', rieng: true, deNghi: null, trang: page, nguCanhLoi: !nguCanh })
        clearInterval(ping)
        if (!closed) raw.end()
        return
      }
      const truoc = truocOf(req.query)
      const nguon = nguonAs(app, req.headers.authorization)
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
    clearInterval(ping)
    if (!closed) raw.end()
  })

  // A hint for Hộp việc ("Có 3 hồ sơ duyệt nhanh được, xem?"); nothing for other pages.
  app.get('/api/tro-ly/goi-y-viec', ROUTE_LIMIT, async (req) => {
    if (req.query?.trang !== 'hop-viec' || !lamGiup) return {}
    return (await lamGiup.goiY({ get: getAs(req) })) ?? {}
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
