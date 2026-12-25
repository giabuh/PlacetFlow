// SPDX-License-Identifier: Apache-2.0
// The assistant's web door and its log. The asker is always the signed-in person: no field of the body names anyone.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { TEXT } from './tro-ly.ts'
import { trangOf, truocOf, nhapOf, docTrang as readPage } from './ngu-canh.ts'
import { docViecCho } from './viec-cho.ts'
import { nhanKhaNang, traLoiKhaNang } from './kha-nang.ts'
import { nhanSuaNhap } from './de-nghi.ts'
import { laCauHoi } from '../ekg/duong-tat.ts'
import { viewerOf } from '../ekg/ban-tin.ts'
import { readsBudget } from '../ekg/concepts.ts'
import { MIN, MAX } from './lenh.ts'
import { thongKe, KENH, KET_QUA } from './nhat-ky.ts'
import type { AppPoster, AppReader, DeNghiDraft, GoiYViecResponse, HoiDapStep, Kenh, KetQua, LiveSources, NganSachRow, NhatKyQuyenResponse, NhatKyResponse, PageContext, PageRef, QuyenKhaNang, SlashCommandBody, TroLyResponse } from './types.ts'

const CODE = /^[a-z0-9_-]{1,40}$/
const NO_VIEW = 'Bạn không có quyền xem nhật ký trợ lý'
const BAD = 'Bộ lọc không hợp lệ'
// The AI queue limits AI questions per person; this bounds everything else per client, including the log rows each call writes.
const ROUTE_LIMIT = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }

// A GET through the app's own routes with someone's authorization: JSON on 200, else null.
// Per-reader memo avoids duplicate /api/tasks and /impact reads within one assistant turn.
export const readAs = (app: FastifyInstance, authorization: string | undefined): AppReader => {
  const cache = new Map<string, Promise<unknown>>()
  return (path: string) => {
    if (!cache.has(path)) {
      cache.set(path, app.inject({ method: 'GET', url: path, headers: { authorization } })
        .then((r) => (r.statusCode === 200 ? r.json() : null)))
    }
    return cache.get(path)!
  }
}
// The asker's live readers for the assistant (hoi-dap.ts `nguon`), the same on the web and in the chat.
export const nguonAs = (app: FastifyInstance, authorization: string | undefined): LiveSources => {
  const read = readAs(app, authorization)
  return {
    viecCho: () => docViecCho(read),
    deNghiCuaToi: async () => { const rows = await read('/api/requests'); return Array.isArray(rows) ? (rows as Array<{ process_instance_id: string; title: string; status: string; process?: string | null }>).map((r) => ({ id: r.process_instance_id, title: r.title, status: r.status, process: r.process })) : null },
    guiDuoc: async () => { const list = await read('/api/processes'); return Array.isArray(list) ? (list as Array<{ name?: string | null }>).flatMap((p) => (p.name ? [p.name] : [])) : null },
  }
}

type DocTrangFn = (page: PageRef, req: FastifyRequest, reader?: AppReader) => Promise<PageContext | null>
type DocQuyenFn = (req: FastifyRequest) => Promise<QuyenKhaNang>
type TroLyRoutesCtx = Omit<Ctx, 'gw' | 'bffToken'> & { gw?: Ctx['gw']; bffToken?: Ctx['bffToken'] }

export function troLyRoutes(app: FastifyInstance, { troLy, troLyWeb = troLy, troLyChat, nhatKy, deNghi, lamGiup, log, gw, bffToken, internalWebSurfaceToken, deps = {} }: TroLyRoutesCtx): void {
  // Mattermost's slash command call (server/tro-ly/chat.ts). Outside /api: Mattermost has no Keycloak token; the command token
  // it sends is the check, and the public gateway never forwards /noi-bo.
  app.post('/noi-bo/chat/lenh', async (req, reply) => {
    const out = await troLyChat.lenh(req.body as SlashCommandBody ?? {})
    if (out.status) return reply.code(out.status).send({ message: 'Lệnh không hợp lệ' })
    return out.body
  })

  app.post('/api/tro-ly', ROUTE_LIMIT, async (req): Promise<TroLyResponse> => {
    const q = (req.body as { cauHoi?: unknown } | undefined)?.cauHoi
    if (typeof q !== 'string') throw new HttpError(400, TEXT.ngan)
    return troLyWeb.hoi({ user: req.user, text: q.trim(), kenh: 'web', nguon: nguonAs(app, req.headers.authorization) })
  })

  // The assistant's reading, live (spec AI làm giúp, K3+K4): each step as an event `buoc` while it runs, then `ket-qua` with the
  // answer (and, for a spending question, the drafted request), or `loi`. The asker's own token reads every row, as on POST.
  // The page is read through the app's own routes with the asker's own authorization: the same figures and rights as the screen.
  const getAs = (req: FastifyRequest): AppReader => readAs(app, req.headers.authorization)
  // A preparer's own POST (the clarification draft) as the asker: JSON on 2xx, else the route's status as an error.
  // Carries an unforgeable per-app internal token so /api/tasks/:id/clarification routes to the web assistant provider
  // without changing the standalone review page button or weakening any permission check.
  const postAs = (req: FastifyRequest): AppPoster => async (path, body) => {
    const r = await app.inject({
      method: 'POST',
      url: path,
      headers: {
        authorization: req.headers.authorization,
        ...(internalWebSurfaceToken && { 'x-placetflow-internal-surface': internalWebSurfaceToken }),
      },
      payload: body as Record<string, unknown> ?? {},
    })
    if (r.statusCode < 200 || r.statusCode > 299) throw new HttpError(r.statusCode, 'Không chuẩn bị được')
    return r.json()
  }
  const docNganSach = gw && bffToken ? async (): Promise<NganSachRow[]> => gw(await bffToken(), '/data/ekg_ngan_sach') as Promise<NganSachRow[]> : null
  const docTrang: DocTrangFn = (deps.docTrang as DocTrangFn | undefined) ?? ((page, req, reader) => readPage(page, reader ?? getAs(req), { docNganSach }))
  // Capability permissions come strictly from existing product mechanisms (processCatalog, vai_tro.phong_ban, ns_don_vi.nhom_truong),
  // never hard-coded role names, never scanning /api/tasks, never calling an LLM.
  const docQuyenKhaNang: DocQuyenFn = (deps.docQuyenKhaNang as DocQuyenFn | undefined) ?? (async (req) => {
    const roles = req.user?.roles ?? []
    const svc = bffToken ? await bffToken().catch(() => null) : null
    const [processes, roleRows, unitRows] = await Promise.all([
      app.processCatalog ? app.processCatalog(req.user, req.log).catch(() => []) : Promise.resolve([]),
      gw && svc ? gw(svc, '/data/vai_tro?select=ma,phong_ban').catch(() => []) : Promise.resolve([]),
      gw && svc ? gw(svc, '/data/ns_don_vi?select=ma_dv,nhom_truong').catch(() => []) : Promise.resolve([]),
    ]) as [unknown[], Array<{ ma: string; phong_ban?: string }>, Array<{ ma_dv: string; nhom_truong?: string }>]
    const reviewing = new Set((Array.isArray(roleRows) ? roleRows : []).filter((r) => r?.phong_ban).map((r) => r.ma))
    const viewer = viewerOf(roles, Array.isArray(unitRows) ? unitRows : [])
    return {
      coGui: Array.isArray(processes) && processes.length > 0,
      coDuyet: roles.some((r) => reviewing.has(r)),
      coNhac: viewer.leader || viewer.heads.length > 0,
      coGiaoTam: viewer.leader,
      coNganSach: viewer.heads.length > 0 || readsBudget(roles),
    }
  })

  // A POST, so the question, the answer before it and the draft stay out of every log of addresses.
  app.post('/api/tro-ly/suy-luan', ROUTE_LIMIT, async (req, reply) => {
    const body = req.body as Record<string, unknown> | null | undefined
    const q = typeof body?.cau === 'string' ? body.cau.trim() : ''
    if (q.length < MIN || q.length > MAX) throw new HttpError(400, TEXT.ngan)
    const raw = reply.raw
    let closed = false
    raw.on('close', () => { closed = true })
    const send = (event: string, data: unknown): void => {
      if (closed) return
      try { raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) } catch { closed = true }
    }
    reply.hijack()
    raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    raw.flushHeaders()
    // A model call can take longer than the gateway waits for a byte (60 s): an SSE comment line keeps the stream open.
    const ping = setInterval(() => { if (!closed) try { raw.write(': ping\n\n') } catch { closed = true } }, (deps.pingMs as number | undefined) ?? 15_000)
    try {
      const page = trangOf(body)
      const truoc = truocOf(body)
      const nhap = nhapOf(body)
      const soanMoi = body?.soan === true
      // Capability & quick-approval condition questions answer deterministically before docTrang, lamGiup, or any LLM call.
      const kn = nhanKhaNang(q, page)
      if (kn) {
        const start = Date.now()
        const quyen = await docQuyenKhaNang(req)
        const out = traLoiKhaNang(kn, { quyen, trang: page })
        send('buoc', { ma: 'kha-nang', loai: 'hieu', trangThai: 'xong', nhan: 'Xem khả năng hỗ trợ' })
        nhatKy.ghi({ username: req.user.username, ho_ten: req.user.name ?? '', roles: req.user.roles ?? [], kenh: 'web', kenh_ten: '', lenh: null,
          cau_hoi: q.slice(0, 2000), cach: 'luat', ket_qua: 'tra-loi', tra_loi: out.answer.text || (out.khaNang?.danhSach ?? []).map((x) => x.ten).join(', '), so_can_cu: 0, ms: Date.now() - start })
        send('ket-qua', { ...out, citations: [], steps: [], search: null, cach: 'kha-nang', rieng: false, deNghi: null, trang: page, nguCanhLoi: false })
        clearInterval(ping)
        if (!closed) raw.end()
        return
      }
      // Follow-up edit on an active draft (Chặng 2): updates only the requested field(s) before docTrang/lamGiup so "Bổ sung lý do..." is never misread as a review action.
      if (nhap && deNghi?.sua && nhanSuaNhap(q, nhap, truoc)) {
        const start = Date.now()
        send('buoc', { ma: 'sua-nhap', loai: 'de-nghi', trangThai: 'dang', nhan: 'Cập nhật bản nháp' })
        const out = await deNghi.sua(req.user, nhap, q)
        send('buoc', { ma: 'sua-nhap', loai: 'de-nghi', trangThai: 'xong', nhan: 'Cập nhật bản nháp', chiTiet: out.deNghi?.name ?? 'Cần làm rõ mục cần sửa' })
        nhatKy.ghi({ username: req.user.username, ho_ten: req.user.name ?? '', roles: req.user.roles ?? [], kenh: 'web', kenh_ten: '', lenh: null,
          cau_hoi: q.slice(0, 2000), cach: out.aiNgoai ? 'ai' : 'luat', ket_qua: 'tra-loi', tra_loi: out.answer.text, so_can_cu: 0, ms: Date.now() - start })
        send('ket-qua', { ...out, citations: [], steps: [], search: null, cach: 'sua-nhap', rieng: false, trang: null, nguCanhLoi: false })
        clearInterval(ping)
        if (!closed) raw.end()
        return
      }
      const reqGet = getAs(req)
      let nguCanh: PageContext | null = null
      if (page) {
        send('buoc', { ma: 'trang', loai: 'trang', trangThai: 'dang', nhan: 'Đọc trang đang mở' })
        nguCanh = await docTrang(page, req, reqGet).catch((err) => { log.warn({ err }, 'tro ly: the page could not be read'); return null })
        send('buoc', nguCanh ? { ma: 'trang', loai: 'trang', trangThai: 'xong', nhan: 'Đọc trang đang mở', chiTiet: nguCanh.moTa }
          : { ma: 'trang', loai: 'trang', trangThai: 'loi', nhan: 'Đọc trang đang mở', chiTiet: 'Không đọc được trang đang mở' })
      }
      // A request to do something on this page (spec AI làm giúp người duyệt): the card to confirm, and Hỏi đáp is not asked.
      if (closed) return clearInterval(ping) // whoever left while the page was read is owed no answer
      const start = Date.now()
      const lg = page && lamGiup && !soanMoi ? await lamGiup.thu({ text: q, trang: page, get: reqGet, post: postAs(req), user: req.user, quyen: () => docQuyenKhaNang(req) }) : null
      if (lg) {
        send('buoc', { ma: 'lam-giup', loai: 'lam-giup', trangThai: 'xong', nhan: 'Chuẩn bị việc', chiTiet: lg.hanhDong?.tieuDe ?? lg.answer.text })
        nhatKy.ghi({ username: req.user.username, ho_ten: req.user.name ?? '', roles: req.user.roles ?? [], kenh: 'web', kenh_ten: '', lenh: null,
          cau_hoi: q.slice(0, 2000), cach: lg.aiNgoai ? 'ai' : 'luat', ket_qua: lg.hanhDong ? 'tra-loi' : 'khong-du', tra_loi: lg.answer.text, so_can_cu: 0, ms: Date.now() - start })
        send('ket-qua', { ...lg, citations: [], steps: [], search: null, cach: 'lam-giup', rieng: true, deNghi: null, trang: page, nguCanhLoi: !nguCanh })
        clearInterval(ping)
        if (!closed) raw.end()
        return
      }
      const nguon = nguonAs(app, req.headers.authorization)
      const out = await troLyWeb.hoi({ user: req.user, text: q, kenh: 'web', onStep: (e: HoiDapStep) => send('buoc', e), nguCanh, truoc, nguon })
      let draft: DeNghiDraft | null = null
      if (((out.chi && !laCauHoi(q)) || soanMoi) && deNghi && !closed) {
        send('buoc', { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'dang', nhan: 'Soạn sẵn đề nghị' })
        draft = await deNghi.soan(req.user, q).catch((err: unknown) => {
          log.warn({ err }, 'tro ly: the request could not be drafted')
          return null
        })
        send('buoc', draft
          ? { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'xong', nhan: 'Soạn sẵn đề nghị', chiTiet: draft.name, nut: [{ key: `Process:${draft.key}`, kind: 'Process', nhan: draft.name },
            ...draft.dieu.map((d) => ({ key: `Clause:${d.ma}#${d.ref}`, kind: 'Clause', nhan: [d.ref, d.tieuDe].filter(Boolean).join(': ') }))] }
          : { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'loi', nhan: 'Soạn sẵn đề nghị', chiTiet: 'Không có quy trình phù hợp mà bạn được gửi' })
      }
      const answer = soanMoi && !out.chi && draft
        ? { text: `Đã soạn bản nháp "${draft.name}". Bạn kiểm tra lại, nhắn thêm để sửa hoặc mở bản nháp để gửi.`, by: 'tro-ly' }
        : out.chi && !soanMoi && laCauHoi(q) ? { ...out.answer, text: `${out.answer.text} Muốn gửi thì mở Tạo đề nghị, hoặc nhắn “Tôi muốn mua…” kèm số tiền để trợ lý soạn sẵn.` } : out.answer
      send('ket-qua', { ...out, answer, ...(draft?.aiNgoai && { aiNgoai: true }), deNghi: draft, trang: nguCanh ? page : null, nguCanhLoi: Boolean(page && !nguCanh) })
    } catch (err) {
      if (!(err instanceof HttpError)) log.error({ err }, 'tro ly stream failed')
      send('loi', { message: err instanceof HttpError ? err.message : 'Trợ lý chưa trả lời được, hãy thử lại' })
    }
    clearInterval(ping)
    if (!closed) raw.end()
  })

  // A hint for Việc cần làm ("Có 3 hồ sơ duyệt nhanh được, xem?"); nothing for other pages.
  app.get('/api/tro-ly/goi-y-viec', ROUTE_LIMIT, async (req): Promise<GoiYViecResponse> => {
    if ((req.query as Record<string, unknown> | undefined)?.trang !== 'hop-viec' || !lamGiup) return {}
    return (await lamGiup.goiY({ get: getAs(req) })) ?? {}
  })

  app.get('/api/tro-ly/nhat-ky/quyen', async (req): Promise<NhatKyQuyenResponse> => {
    try {
      return { xem: await nhatKy.xemDuoc(req.user) }
    } catch (err) {
      log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'tro ly log permission check failed')
      return { xem: false }
    }
  })

  app.get('/api/tro-ly/nhat-ky', async (req): Promise<NhatKyResponse> => {
    const { donVi, kenh, ketQua } = req.query as { donVi?: string; kenh?: Kenh; ketQua?: KetQua } ?? {}
    // A repeated parameter arrives as an array, which the regex would coerce to a string and accept.
    if ((donVi !== undefined && (typeof donVi !== 'string' || !CODE.test(donVi))) || (kenh !== undefined && !KENH.includes(kenh))
      || (ketQua !== undefined && !KET_QUA.includes(ketQua))) throw new HttpError(400, BAD)
    if (!(await nhatKy.xemDuoc(req.user))) throw new HttpError(403, NO_VIEW)
    const [items, tuan] = await Promise.all([nhatKy.doc(req.user, { donVi, kenh, ketQua }), nhatKy.tuan(req.user)])
    return { items, thongKe: thongKe(tuan) }
  })
}
