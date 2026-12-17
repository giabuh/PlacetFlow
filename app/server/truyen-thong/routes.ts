// SPDX-License-Identifier: Apache-2.0
// REST & SSE routes for AI Marketing & Facebook workflow (app/server/truyen-thong).
import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { chat as defaultChat } from '../ai/agent.ts'
import { loadConfig } from '../org/config.ts'
import { kiemSoatNoiDung } from './kiem-soat.ts'
import { docCauHinh, docQuyCheTruyenThong, docSanPhamTuEkg } from './nguon-tri-thuc.ts'
import { sinhHaiBanAb, vePosterHoacFallback } from './ai-media.ts'
import { verifyMetaSignature } from './facebook.ts'
import type {
  BaiKiemSoatBundle,
  BaiTruyenThongRow,
  KhachTuKenhRow,
  PhuongAnKey,
  SanPhamTriThuc,
  SseBuocEvent,
  TruyenThongCauHinh,
  TruyenThongKpi,
  TuongTacFbRow,
} from './types.ts'

const enc = encodeURIComponent
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_SESSIONS = 50
const SESSION_TTL_MS = 15 * 60_000

type SessionRecord = {
  owner: string
  createdAt: number
  events: Array<{ event: string; data: unknown }>
  done: boolean
  listeners: Set<(chunk: string) => void>
}

const canManageConfig = (roles: readonly string[]): boolean =>
  roles.some((r) => r === 'quan-tri-he-thong' || r === 'quan-tri-quy-trinh' || r === 'ban-giam-doc' || r.startsWith('tp-'))

function assertUuid(id: unknown, label = 'Mã bài viết'): string {
  const s = String(id ?? '').trim()
  if (!UUID_RE.test(s)) throw new HttpError(400, `${label} không hợp lệ`)
  return s
}

function buildKiemSoatBundle(
  banA: string,
  banB: string,
  sanPham: readonly SanPhamTriThuc[],
  tuCam: readonly string[],
  quyCheTexts: readonly string[],
): BaiKiemSoatBundle {
  const A = kiemSoatNoiDung(banA, { sanPham, tuCam, quyCheTexts })
  const B = kiemSoatNoiDung(banB, { sanPham, tuCam, quyCheTexts })
  return { A, B, soLoiDaChan: A.loi.length + B.loi.length }
}

export function truyenThongRoutes(app: FastifyInstance, ctx: Ctx): void {
  const { gw, bffToken, putFile, getFile, aiLimit, deps } = ctx
  const env = deps.env ?? process.env
  const chatFn = deps.chat ?? defaultChat
  const fetchFn = (deps.fetch as typeof fetch | undefined) ?? fetch
  const sessions = new Map<string, SessionRecord>()

  const pruneSessions = (): void => {
    const cutoff = Date.now() - SESSION_TTL_MS
    for (const [id, s] of sessions) {
      if (s.createdAt < cutoff) sessions.delete(id)
    }
    while (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value
      if (!oldest) break
      sessions.delete(oldest)
    }
  }

  const cleanupTimer = setInterval(pruneSessions, 60_000)
  cleanupTimer.unref?.()
  app.addHook('onClose', async () => { clearInterval(cleanupTimer) })

  const pushEvent = (session: SessionRecord, event: string, data: unknown): void => {
    session.events.push({ event, data })
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const listener of session.listeners) listener(payload)
    if (event === 'hoan-tat' || event === 'loi-phien') {
      session.done = true
    }
  }

  app.get('/api/truyen-thong/cau-hinh', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    const [nguon, quyChe] = await Promise.all([
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    return {
      cauHinh,
      nguon,
      quyChe,
      coTokenFacebook: Boolean(env.FB_PAGE_ACCESS_TOKEN?.trim()),
      coQuyenCauHinh: canManageConfig(req.user.roles),
    }
  })

  app.put('/api/truyen-thong/cau-hinh', async (req: FastifyRequest) => {
    if (!canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ Trưởng phòng, Ban Giám đốc hoặc Quản trị mới được đổi cấu hình kênh truyền thông')
    }
    const body = (req.body ?? {}) as Partial<TruyenThongCauHinh>
    const svc = await bffToken()
    const cur = await docCauHinh(gw, svc, env)
    const cheDo = body.che_do === 'facebook' ? 'facebook' : (body.che_do === 'sandbox' ? 'sandbox' : cur.che_do)
    const next = {
      id: true,
      che_do: cheDo,
      page_id: typeof body.page_id === 'string' ? body.page_id.trim().slice(0, 80) : cur.page_id,
      page_name: typeof body.page_name === 'string' ? body.page_name.trim().slice(0, 120) : cur.page_name,
      nguon_slug: typeof body.nguon_slug === 'string' ? body.nguon_slug.trim().slice(0, 40) : cur.nguon_slug,
      quy_che_ma: typeof body.quy_che_ma === 'string' ? body.quy_che_ma.trim().slice(0, 60) : cur.quy_che_ma,
      quy_trinh_duyet: typeof body.quy_trinh_duyet === 'string' ? body.quy_trinh_duyet.trim().slice(0, 40) : cur.quy_trinh_duyet,
      quy_trinh_khach: typeof body.quy_trinh_khach === 'string' ? body.quy_trinh_khach.trim().slice(0, 40) : cur.quy_trinh_khach,
      nguoi_nhan_mac_dinh: typeof body.nguoi_nhan_mac_dinh === 'string' ? body.nguoi_nhan_mac_dinh.trim().slice(0, 80) : cur.nguoi_nhan_mac_dinh,
      giong_van: typeof body.giong_van === 'string' ? body.giong_van.trim().slice(0, 500) : cur.giong_van,
      tu_cam: Array.isArray(body.tu_cam) ? body.tu_cam.map((x) => String(x).trim()).filter(Boolean).slice(0, 50) : cur.tu_cam,
      mau_tra_loi_cong_khai: typeof body.mau_tra_loi_cong_khai === 'string' ? body.mau_tra_loi_cong_khai.trim().slice(0, 500) : cur.mau_tra_loi_cong_khai,
      mau_du_phong: typeof body.mau_du_phong === 'string' ? body.mau_du_phong.trim().slice(0, 500) : cur.mau_du_phong,
      brief_mau: Array.isArray(body.brief_mau) ? body.brief_mau.map((x) => String(x).trim()).filter(Boolean).slice(0, 6) : cur.brief_mau,
      cap_nhat_luc: new Date().toISOString(),
      cap_nhat_boi: req.user.username,
    }
    await gw(svc, '/data/truyen_thong_cau_hinh', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: next,
    })
    return { cauHinh: await docCauHinh(gw, svc, env) }
  })

  app.post('/api/truyen-thong/tao', aiLimit, async (req: FastifyRequest) => {
    const body = (req.body ?? {}) as { brief?: unknown; sanPhamIds?: unknown; nguonSlug?: unknown }
    const brief = typeof body.brief === 'string' ? body.brief.trim() : ''
    if (!brief || brief.length > 600) throw new HttpError(400, 'Vui lòng nhập yêu cầu ngắn gọn (1–600 ký tự)')
    const sanPhamIds = Array.isArray(body.sanPhamIds)
      ? body.sanPhamIds.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
      : []

    pruneSessions()
    const phienId = randomUUID()
    const baiId = randomUUID()
    const session: SessionRecord = {
      owner: req.user.username,
      createdAt: Date.now(),
      events: [],
      done: false,
      listeners: new Set(),
    }
    sessions.set(phienId, session)

    const emitStep = (ev: SseBuocEvent): void => pushEvent(session, 'buoc', ev)

    const runPipeline = async (): Promise<void> => {
      try {
        const svc = await bffToken()
        const [cauHinh, orgCfg] = await Promise.all([
          docCauHinh(gw, svc, env),
          loadConfig(gw, svc, req.log).catch(() => ({ orgName: 'PlacetFlow' })),
        ])
        const slugInput = typeof body.nguonSlug === 'string' && body.nguonSlug.trim() ? body.nguonSlug.trim() : cauHinh.nguon_slug

        // Step 1: EKG
        emitStep({ ma: 'ekg', nhan: 'Đọc dữ liệu EKG', trangThai: 'dang-chay', tomTat: 'Đang lấy danh mục giá và ưu đãi chính thức...' })
        const nguon = await docSanPhamTuEkg(gw, svc, slugInput)
        const selected = sanPhamIds.length
          ? nguon.items.filter((i) => sanPhamIds.includes(i.id))
          : nguon.items.slice(0, 3)
        const snapshot = selected.length ? selected : nguon.items.slice(0, 3)
        emitStep({
          ma: 'ekg',
          nhan: 'Đọc dữ liệu EKG',
          trangThai: 'xong',
          tomTat: snapshot.length ? `Đã đọc ${snapshot.length} mục từ nguồn ${nguon.slug || 'mặc định'}` : 'Chưa có danh mục CSV, chạy theo brief tổng quát',
          chiTiet: { slug: nguon.slug, daXacNhanEkg: nguon.daXacNhanEkg, soMuc: snapshot.length },
        })

        // Step 2: Quy chế
        emitStep({ ma: 'quy-che', nhan: 'Soi Quy chế & Từ cấm', trangThai: 'dang-chay', tomTat: 'Đang nạp điều khoản quy chế truyền thông...' })
        const quyChe = await docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma)
        const quyCheTexts = quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
        emitStep({
          ma: 'quy-che',
          nhan: 'Soi Quy chế & Từ cấm',
          trangThai: 'xong',
          tomTat: `Áp dụng ${quyChe.length} điều quy chế và ${cauHinh.tu_cam.length} cụm từ cấm`,
        })

        // Step 3: Viết 2 bản A/B
        emitStep({ ma: 'viet-bai', nhan: 'Viết 2 phương án A/B', trangThai: 'dang-chay', tomTat: 'AI đang biên tập 2 bản đăng Facebook bám sát số liệu EKG...' })
        const draft = await sinhHaiBanAb(
          { brief, sanPham: snapshot, quyChe, giongVan: cauHinh.giong_van, tuCam: cauHinh.tu_cam },
          { chat: chatFn, log: req.log, fallbackOnError: true },
        )
        emitStep({ ma: 'viet-bai', nhan: 'Viết 2 phương án A/B', trangThai: 'xong', tomTat: `Hoàn tất bản A và bản B (${draft.tieuDeNgan})` })

        // Step 4: Vẽ poster AI / fallback SVG->PNG
        emitStep({ ma: 've-anh', nhan: 'Vẽ Poster AI', trangThai: 'dang-chay', tomTat: 'Đang tạo ảnh poster thương hiệu (tự dự phòng SVG→PNG nếu API bận)...' })
        const mainSp = snapshot[0]
        const poster = await vePosterHoacFallback(
          {
            moTaAnh: draft.moTaAnh,
            tieuDe: draft.tieuDeNgan || mainSp?.ten || brief.slice(0, 50),
            phuDe: mainSp?.chiNhanh ? `${mainSp.ten} · ${mainSp.chiNhanh}` : brief.slice(0, 80),
            giaHienThi: mainSp?.giaHienThi || '',
            uuDai: mainSp?.uuDai || '',
            orgName: orgCfg.orgName || cauHinh.page_name || 'PlacetFlow',
          },
          { env, fetch: fetchFn, log: req.log },
        )
        const posterKey = `truyen-thong/${baiId}.png`
        await putFile(posterKey, new Uint8Array(poster.buffer), 'image/png', req.user.username)
        emitStep({
          ma: 've-anh',
          nhan: 'Vẽ Poster AI',
          trangThai: 'xong',
          tomTat: poster.nguon === 'ai' ? 'Đã vẽ poster bằng Image AI và lưu kho tệp' : 'Đã dựng banner chuẩn thương hiệu (SVG→PNG) và lưu kho tệp',
          chiTiet: { posterNguon: poster.nguon, posterSha256: poster.sha256.slice(0, 16) },
        })

        // Step 5: Kiểm soát chống bịa số
        emitStep({ ma: 'kiem-soat', nhan: 'Kiểm soát chống bịa số', trangThai: 'dang-chay', tomTat: 'Đang đối chiếu từng số tiền, %, SĐT, link và từ cấm...' })
        const kiemSoat = buildKiemSoatBundle(draft.banA, draft.banB, snapshot, cauHinh.tu_cam, quyCheTexts)
        emitStep({
          ma: 'kiem-soat',
          nhan: 'Kiểm soát chống bịa số',
          trangThai: 'xong',
          tomTat: kiemSoat.soLoiDaChan === 0
            ? 'Đạt chuẩn 100% — Không phát hiện sai số liệu hay từ cấm'
            : `Phát hiện ${kiemSoat.soLoiDaChan} cảnh báo cần kiểm tra trước khi đăng`,
          chiTiet: { soLoiDaChan: kiemSoat.soLoiDaChan },
        })

        // Step 6: Lưu bài nháp sẵn sàng trình duyệt
        emitStep({ ma: 'trinh-duyet', nhan: 'Lưu bản thảo & sẵn sàng trình duyệt', trangThai: 'dang-chay', tomTat: 'Đang lưu bài truyền thông...' })
        const [saved] = await gw<BaiTruyenThongRow[]>(svc, '/data/bai_truyen_thong', {
          method: 'POST',
          body: {
            id: baiId,
            brief,
            nguon_slug: nguon.slug,
            san_pham_ids: snapshot.map((s) => s.id),
            san_pham_snapshot: snapshot,
            ban_a: draft.banA,
            ban_b: draft.banB,
            phuong_an_chon: kiemSoat.A.trangThai === 'hop-le' || kiemSoat.B.trangThai !== 'hop-le' ? 'A' : 'B',
            poster_key: posterKey,
            poster_nguon: poster.nguon,
            poster_sha256: poster.sha256,
            kiem_soat: kiemSoat,
            trang_thai: 'nhap',
            che_do: cauHinh.che_do,
            tao_boi: req.user.username,
          },
        })
        emitStep({ ma: 'trinh-duyet', nhan: 'Lưu bản thảo & sẵn sàng trình duyệt', trangThai: 'xong', tomTat: 'Đã lưu xong! Chọn phương án A/B rồi bấm Trình Trưởng phòng duyệt.' })
        pushEvent(session, 'hoan-tat', { bai: saved })
      } catch (err) {
        req.log.error({ err, phienId }, 'truyen-thong pipeline failed')
        emitStep({ ma: 'trinh-duyet', nhan: 'Xử lý bài truyền thông', trangThai: 'loi', tomTat: 'Không thể hoàn tất phiên tạo bài, vui lòng thử lại' })
        pushEvent(session, 'loi-phien', { message: 'Không thể hoàn tất phiên tạo bài, vui lòng thử lại' })
      }
    }

    void runPipeline()
    return { phienId, baiId }
  })

  app.get('/api/truyen-thong/phien/:phienId/stream', async (req: FastifyRequest, reply: FastifyReply) => {
    const phienId = String((req.params as { phienId?: string }).phienId ?? '')
    const session = sessions.get(phienId)
    if (!session) throw new HttpError(404, 'Không tìm thấy phiên tạo bài')
    if (session.owner !== req.user.username && !canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Bạn không có quyền xem phiên này')
    }

    const raw = reply.raw
    let closed = false
    let heartbeat: ReturnType<typeof setInterval> | null = null
    let ender: ReturnType<typeof setTimeout> | null = null

    const write = (text: string): void => {
      if (closed) return
      try { raw.write(text) } catch { cleanup() }
    }

    const onChunk = (chunk: string): void => {
      write(chunk)
      if (session.done) finish()
    }

    const cleanup = (): void => {
      closed = true
      session.listeners.delete(onChunk)
      if (heartbeat) clearInterval(heartbeat)
      if (ender) clearTimeout(ender)
    }

    const finish = (): void => {
      cleanup()
      try { raw.end() } catch { /* already closed */ }
    }

    req.raw.once('close', cleanup)
    raw.once('close', cleanup)

    reply.hijack()
    try {
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      raw.flushHeaders()
    } catch {
      cleanup()
      return raw.destroy()
    }

    for (const ev of session.events) {
      write(`event: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`)
    }
    if (session.done) return finish()

    session.listeners.add(onChunk)
    heartbeat = setInterval(() => write(': ping\n\n'), 15_000)
    heartbeat.unref?.()
    ender = setTimeout(finish, 180_000)
    ender.unref?.()
  })

  app.post('/api/truyen-thong/bai/:id/trinh-duyet', async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as { phuongAnChon?: unknown }
    const svc = await bffToken()
    const [bai] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`)
    if (!bai) throw new HttpError(404, 'Không tìm thấy bài truyền thông')
    if (bai.tao_boi !== req.user.username && !canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ người tạo hoặc quản lý mới được trình duyệt bài này')
    }
    if (bai.process_instance_id && bai.trang_thai === 'cho-duyet') {
      return { baiId, processInstanceId: bai.process_instance_id }
    }

    const cauHinh = await docCauHinh(gw, svc, env)
    const defs = await gw<{ data: Array<{ id: string; key: string }> }>(
      svc,
      `/workflow/repository/process-definitions?key=${enc(cauHinh.quy_trinh_duyet)}&latest=true`,
    )
    const def = defs?.data?.[0]
    if (!def) throw new HttpError(409, `Chưa triển khai quy trình "${cauHinh.quy_trinh_duyet}"`)

    const chon: PhuongAnKey = body.phuongAnChon === 'B' ? 'B' : (body.phuongAnChon === 'A' ? 'A' : bai.phuong_an_chon)
    const sanPhamTen = bai.san_pham_snapshot.map((s) => s.ten).join(', ') || bai.nguon_slug || 'Truyền thông'
    const noiDung = chon === 'B' ? bai.ban_b : bai.ban_a
    const title = `Duyệt bài truyền thông: ${bai.brief.slice(0, 80)}`

    const created = await app.startRequest(
      svc,
      req.user.username,
      def.id,
      {
        title,
        baiId: bai.id,
        sanPham: sanPhamTen.slice(0, 200),
        tomTat: noiDung.slice(0, 400),
      },
      req.log,
    )

    await gw(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
      method: 'PATCH',
      body: {
        phuong_an_chon: chon,
        trang_thai: 'cho-duyet',
        process_instance_id: created.process_instance_id,
        cap_nhat_luc: new Date().toISOString(),
      },
    })
    return { baiId, processInstanceId: created.process_instance_id }
  })

  app.get('/api/truyen-thong/bai', async () => {
    const svc = await bffToken()
    const [posts, interactions, leads] = await Promise.all([
      gw<BaiTruyenThongRow[]>(svc, '/data/bai_truyen_thong?order=tao_luc.desc&limit=50'),
      gw<Array<{ bai_id: string | null; loai: string; chieu: string }>>(
        svc,
        '/data/tuong_tac_fb?chieu=eq.vao&select=bai_id,loai,chieu&limit=1000',
      ).catch(() => []),
      gw<Array<{ bai_id: string | null }>>(
        svc,
        '/data/khach_tu_kenh?select=bai_id&limit=1000',
      ).catch(() => []),
    ])

    const counts = new Map<string, { soBinhLuan: number; soTinNhan: number; soKhach: number }>()
    const ensure = (id: string) => {
      let c = counts.get(id)
      if (!c) { c = { soBinhLuan: 0, soTinNhan: 0, soKhach: 0 }; counts.set(id, c) }
      return c
    }
    for (const row of interactions) {
      if (!row.bai_id) continue
      const c = ensure(row.bai_id)
      if (row.loai === 'binh-luan') c.soBinhLuan++
      else c.soTinNhan++
    }
    for (const row of leads) {
      if (!row.bai_id) continue
      ensure(row.bai_id).soKhach++
    }

    return (posts ?? []).map((p) => ({
      ...p,
      ...(counts.get(p.id) ?? { soBinhLuan: 0, soTinNhan: 0, soKhach: 0 }),
    }))
  })

  app.get('/api/truyen-thong/bai/:id/anh', async (req: FastifyRequest, reply: FastifyReply) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const svc = await bffToken()
    const [bai] = await gw<Array<{ poster_key: string | null }>>(
      svc,
      `/data/bai_truyen_thong?id=eq.${enc(baiId)}&select=poster_key&limit=1`,
    )
    if (!bai?.poster_key) throw new HttpError(404, 'Bài viết chưa có ảnh poster')
    const fileRes = await getFile(bai.poster_key)
    const buf = Buffer.from(await fileRes.arrayBuffer())
    reply.header('Content-Type', 'image/png')
    reply.header('Cache-Control', 'private, max-age=60')
    return reply.send(buf)
  })

  app.get('/api/truyen-thong/theo-ho-so/:pid', async (req: FastifyRequest) => {
    const pid = String((req.params as { pid?: string }).pid ?? '').trim()
    if (!pid) throw new HttpError(400, 'Thiếu mã hồ sơ')
    const svc = await bffToken()
    const [bai] = await gw<BaiTruyenThongRow[]>(
      svc,
      `/data/bai_truyen_thong?process_instance_id=eq.${enc(pid)}&limit=1`,
    )
    if (!bai) throw new HttpError(404, 'Không tìm thấy bài truyền thông gắn với hồ sơ này')
    const cauHinh = await docCauHinh(gw, svc, env)
    return { bai, cauHinh }
  })

  app.post('/api/truyen-thong/bai/:id/sua-ai', aiLimit, async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as { gopY?: unknown; veLaiAnh?: unknown }
    const gopY = typeof body.gopY === 'string' ? body.gopY.trim() : ''
    if (!gopY || gopY.length > 500) throw new HttpError(400, 'Vui lòng nhập góp ý sửa bài (1–500 ký tự)')

    const svc = await bffToken()
    const [bai] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`)
    if (!bai) throw new HttpError(404, 'Không tìm thấy bài truyền thông')
    if (bai.tao_boi !== req.user.username && !canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ người tạo hoặc cấp duyệt mới được dùng AI sửa bài này')
    }

    const [cauHinh, orgCfg] = await Promise.all([
      docCauHinh(gw, svc, env),
      loadConfig(gw, svc, req.log).catch(() => ({ orgName: 'PlacetFlow' })),
    ])
    const quyChe = await docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma)
    const quyCheTexts = quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)

    const draft = await sinhHaiBanAb(
      {
        brief: bai.brief,
        sanPham: bai.san_pham_snapshot,
        quyChe,
        giongVan: cauHinh.giong_van,
        tuCam: cauHinh.tu_cam,
        gopY,
        banACu: bai.ban_a,
        banBCu: bai.ban_b,
      },
      { chat: chatFn, log: req.log, fallbackOnError: true },
    )

    let posterKey = bai.poster_key
    let posterNguon = bai.poster_nguon
    let posterSha256 = bai.poster_sha256
    if (body.veLaiAnh === true) {
      const mainSp = bai.san_pham_snapshot[0]
      const poster = await vePosterHoacFallback(
        {
          moTaAnh: `${draft.moTaAnh}. Adjustment: ${gopY}`,
          tieuDe: draft.tieuDeNgan || mainSp?.ten || bai.brief.slice(0, 50),
          phuDe: mainSp?.chiNhanh ? `${mainSp.ten} · ${mainSp.chiNhanh}` : bai.brief.slice(0, 80),
          giaHienThi: mainSp?.giaHienThi || '',
          uuDai: mainSp?.uuDai || '',
          orgName: orgCfg.orgName || cauHinh.page_name || 'PlacetFlow',
        },
        { env, fetch: fetchFn, log: req.log },
      )
      posterKey = `truyen-thong/${baiId}-${Date.now()}.png`
      await putFile(posterKey, new Uint8Array(poster.buffer), 'image/png', req.user.username)
      posterNguon = poster.nguon
      posterSha256 = poster.sha256
    }

    const kiemSoat = buildKiemSoatBundle(draft.banA, draft.banB, bai.san_pham_snapshot, cauHinh.tu_cam, quyCheTexts)
    const [updated] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        ban_a: draft.banA,
        ban_b: draft.banB,
        poster_key: posterKey,
        poster_nguon: posterNguon,
        poster_sha256: posterSha256,
        kiem_soat: kiemSoat,
        cap_nhat_luc: new Date().toISOString(),
      },
    })
    return { bai: updated ?? { ...bai, ban_a: draft.banA, ban_b: draft.banB, poster_key: posterKey, poster_nguon: posterNguon, poster_sha256: posterSha256, kiem_soat: kiemSoat } }
  })

  app.get('/api/truyen-thong/kpi', async (req: FastifyRequest): Promise<TruyenThongKpi> => {
    const rawDays = Number((req.query as { days?: unknown })?.days)
    const days = Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(365, Math.floor(rawDays)) : 30
    const since = new Date(Date.now() - days * 86_400_000).toISOString()
    const svc = await bffToken()

    const [posts, interactions, leads] = await Promise.all([
      gw<Array<{ trang_thai: string; kiem_soat?: { soLoiDaChan?: number } }>>(
        svc,
        `/data/bai_truyen_thong?tao_luc=gte.${enc(since)}&select=trang_thai,kiem_soat&limit=1000`,
      ).catch(() => []),
      gw<Array<{ loai: string; chieu: string; kiem_soat_ok: boolean }>>(
        svc,
        `/data/tuong_tac_fb?tao_luc=gte.${enc(since)}&select=loai,chieu,kiem_soat_ok&limit=2000`,
      ).catch(() => []),
      gw<Array<{ id: string }>>(
        svc,
        `/data/khach_tu_kenh?tao_luc=gte.${enc(since)}&select=id&limit=1000`,
      ).catch(() => []),
    ])

    let baiDaDang = 0
    let loiQuyCheDaChan = 0
    for (const p of posts) {
      if (p.trang_thai === 'da-dang') baiDaDang++
      loiQuyCheDaChan += Number(p.kiem_soat?.soLoiDaChan ?? 0)
    }
    let tongBinhLuan = 0
    let tongTinNhan = 0
    for (const row of interactions) {
      if (row.chieu === 'vao') {
        if (row.loai === 'binh-luan') tongBinhLuan++
        else tongTinNhan++
      }
      if (!row.kiem_soat_ok) loiQuyCheDaChan++
    }
    return {
      baiDaDang,
      khachTuFacebook: leads.length,
      loiQuyCheDaChan,
      tongBinhLuan,
      tongTinNhan,
    }
  })

  app.get('/api/truyen-thong/bai/:id/tuong-tac', async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const svc = await bffToken()
    const [tuongTac, khach] = await Promise.all([
      gw<TuongTacFbRow[]>(svc, `/data/tuong_tac_fb?bai_id=eq.${enc(baiId)}&order=tao_luc.asc&limit=200`).catch(() => []),
      gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?bai_id=eq.${enc(baiId)}&order=tao_luc.desc&limit=100`).catch(() => []),
    ])
    return { tuongTac, khach }
  })

  // Meta Webhook (outside /api/* so Keycloak JWT is not required; authenticated via verify_token + HMAC sha256).
  app.register(async function facebookWebhookScope(scope) {
    scope.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => {
      const raw = Buffer.isBuffer(body) ? body : Buffer.from(body)
      ;(req as FastifyRequest & { rawBody?: Buffer }).rawBody = raw
      try {
        done(null, raw.length ? JSON.parse(raw.toString('utf8')) : {})
      } catch {
        done(new HttpError(400, 'JSON webhook không hợp lệ'))
      }
    })

    scope.get('/webhook/facebook', async (req: FastifyRequest, reply: FastifyReply) => {
      const q = (req.query ?? {}) as Record<string, string | undefined>
      const expected = env.FB_VERIFY_TOKEN?.trim() || ''
      const mode = q['hub.mode']
      const token = q['hub.verify_token'] ?? ''
      const challenge = q['hub.challenge'] ?? ''
      const match = expected.length > 0
        && token.length === expected.length
        && timingSafeEqual(Buffer.from(token, 'utf8'), Buffer.from(expected, 'utf8'))
      if (mode === 'subscribe' && match) {
        return reply.type('text/plain').send(challenge)
      }
      throw new HttpError(403, 'Xác minh webhook Facebook không hợp lệ')
    })

    scope.post('/webhook/facebook', async (req: FastifyRequest) => {
      const rawBody = (req as FastifyRequest & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8')
      const sig = typeof req.headers['x-hub-signature-256'] === 'string' ? req.headers['x-hub-signature-256'] : undefined
      const secret = env.FB_APP_SECRET?.trim() || ''
      if (!verifyMetaSignature(rawBody, sig, secret)) {
        throw new HttpError(401, 'Chữ ký X-Hub-Signature-256 không hợp lệ')
      }
      const payload = (req.body ?? {}) as { entry?: Array<{ id?: string; changes?: unknown[]; messaging?: unknown[] }> }
      const entryCount = Array.isArray(payload.entry) ? payload.entry.length : 0
      req.log.info({ entryCount }, 'facebook webhook verified')
      return { ok: true, received: entryCount }
    })
  })
}
