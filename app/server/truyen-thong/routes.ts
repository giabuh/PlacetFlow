// SPDX-License-Identifier: Apache-2.0
// REST & SSE routes for AI Marketing & Facebook workflow (app/server/truyen-thong).
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { chat as defaultChat } from '../ai/agent.ts'
import { loadConfig } from '../org/config.ts'
import { kiemSoatNoiDung, xayMauAnToan } from './kiem-soat.ts'
import { dungLichChamSoc } from './cham-soc.ts'
import { clampInt, docCauHinh, docDanhSachSkill, docQuyCheTruyenThong, docSanPhamTuEkg } from './nguon-tri-thuc.ts'
import { callGeminiText, chuanHoaZoomCues, phanTichVideoVaSinhCaption, sinhHaiBanAb, vePosterHoacFallback } from './ai-media.ts'
import {
  guiAnhMessenger,
  guiTinMessenger,
  guiTrangThaiDangGo,
  laTinNhanVienTuAppFb,
  layBinhLuanMoi,
  layHoiThoaiMessenger,
  layThongKeBaiDang,
  traLoiCongKhai,
  verifyMetaSignature,
} from './facebook.ts'
import { baiKhopSanPham, chonSanPhamPhuHop, xuLyBinhLuan, xuLyTinNhanKhach } from './luong-khach.ts'
import {
  MAU_CHUNG_KEY,
  NHOM_TIEP_KHACH_RE,
  boNhan,
  damBaoHoSo,
  damBaoTroLy,
  kiemTraHopDongDaTrienKhai,
  nguoiGiu,
  nhanViec,
  timDinhNghiaMoiNhat,
  timDonViTroLy,
  timHoSoMo,
  trienKhaiMauChung,
  xoaCacheGiu,
} from './ho-so-khach.ts'
import { laQuanLy, laSenderThat } from './kenh-khach.ts'
import {
  capNhatHoiThoai,
  coQuyenHoSoMo,
  damBaoHoiThoai,
  docNhomTuVan,
  kenhKhachRoutes,
  nhanTuAppFb,
  sauBot,
  truocBot,
  xoaCacheNhomTuVan,
  type KenhKhachDeps,
} from './routes-kenh-khach.ts'
import type { GwFn } from './nguon-tri-thuc.ts'
import type {
  BaiKiemSoatBundle,
  BaiTruyenThongRow,
  CheDoChiaLead,
  GiaiDoanKhach,
  KhachTuKenhRow,
  MediaAttachmentItem,
  NenTangSkill,
  NhanVienTuVanCfg,
  PhuongAnKey,
  SanPhamTriThuc,
  SseBuocEvent,
  TruyenThongCauHinh,
  TruyenThongKpi,
  TruyenThongSkillRow,
  TuongTacFbRow,
  VideoAiMeta,
} from './types.ts'

const enc = encodeURIComponent
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SDT_RE = /^[0-9+\s().-]{8,20}$/
const MEDIA_KEY_RE = /^truyen-thong\/(media\/)?[a-zA-Z0-9._-]+$/
const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const MAX_MEDIA_IMAGE = 10 * 1024 * 1024
const MAX_MEDIA_VIDEO = 25 * 1024 * 1024
const MAX_SESSIONS = 50
const SESSION_TTL_MS = 15 * 60_000

function isValidMediaMagic(mime: string, buf: Buffer): boolean {
  if (buf.length < 12) return false
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  if (mime === 'image/webp') return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP'
  if (mime === 'video/webm') return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3
  if (mime === 'video/mp4' || mime === 'video/quicktime') return buf.subarray(4, 8).toString('ascii') === 'ftyp'
  return false
}

function extFromMime(mime: string): string {
  switch (mime) {
    case 'image/png': return 'png'
    case 'image/jpeg': return 'jpg'
    case 'image/webp': return 'webp'
    case 'video/webm': return 'webm'
    case 'video/quicktime': return 'mov'
    default: return 'mp4'
  }
}

function sanitizeMediaItems(raw: unknown): MediaAttachmentItem[] {
  if (!Array.isArray(raw)) return []
  const out: MediaAttachmentItem[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const key = String(o.key ?? '').trim()
    if (!MEDIA_KEY_RE.test(key) || seen.has(key)) continue
    seen.add(key)
    const loai = o.loai === 'video' ? 'video' : 'anh'
    const mime = String(o.mime ?? (loai === 'video' ? 'video/mp4' : 'image/jpeg')).trim().toLowerCase()
    const ten = String(o.ten ?? key.split('/').pop() ?? 'media').trim().slice(0, 100)
    const nguon = o.nguon === 'ai' ? 'ai' : 'upload'
    const sha256 = String(o.sha256 ?? '').trim().slice(0, 64)
    const kichThuoc = Math.max(0, Number(o.kichThuoc ?? 0) || 0)
    out.push({ key, loai, mime, ten, nguon, sha256, kichThuoc })
    if (out.length >= 10) break
  }
  return out
}

type SessionRecord = {
  owner: string
  createdAt: number
  events: Array<{ event: string; data: unknown }>
  done: boolean
  listeners: Set<(chunk: string) => void>
}

const canManageConfig = (roles: readonly string[]): boolean =>
  roles.some((r) =>
    r === 'quan-tri-he-thong'
    || r === 'quan-tri-quy-trinh'
    || r === 'ban-giam-doc'
    || r.startsWith('tp-')
    || r.startsWith('truong-'),
  )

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

  const kenhKhachDeps: KenhKhachDeps = {
    gw: gw as unknown as GwFn,
    bffToken,
    idp: deps.idp ?? (env.USERS_CLIENT_SECRET?.trim() ? ctx.idp : undefined),
    startRequest: (svcTok, username, processId, values, log) => app.startRequest(svcTok, username, processId, values, log),
    env,
    fetchFn,
    log: app.log,
    rawXml: ctx.rawXml,
    chat: deps.chat ?? (deps.env && !deps.env.LLM_URL && !deps.env.LLM_PROVIDER ? undefined : chatFn),
    pollDelayMs: typeof deps.kenhKhachPollDelayMs === 'number' ? deps.kenhKhachPollDelayMs : undefined,
  }
  kenhKhachRoutes(app, kenhKhachDeps)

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
    const [nguon, quyChe, skills] = await Promise.all([
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
      docDanhSachSkill(gw, svc),
    ])
    return {
      cauHinh,
      nguon,
      quyChe,
      skills,
      coTokenFacebook: Boolean(env.FB_PAGE_ACCESS_TOKEN?.trim()),
      coGeminiKey: Boolean(env.GEMINI_API_KEY?.trim()),
      coQuyenCauHinh: canManageConfig(req.user.roles),
    }
  })

  app.put('/api/truyen-thong/cau-hinh', async (req: FastifyRequest) => {
    if (!canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ Trưởng phòng, Ban Giám đốc hoặc Quản trị mới được đổi cấu hình kênh truyền thông')
    }
    const body = (req.body ?? {}) as Partial<TruyenThongCauHinh>
    if (body.bat_kenh_khach !== undefined && typeof body.bat_kenh_khach !== 'boolean') {
      throw new HttpError(400, 'Trạng thái bật Kênh khách hàng phải là true hoặc false')
    }
    if (body.nhom_tiep_khach !== undefined) {
      if (typeof body.nhom_tiep_khach !== 'string') {
        throw new HttpError(400, 'Mã nhóm tiếp khách không hợp lệ')
      }
      const trimmedGroup = body.nhom_tiep_khach.trim()
      if (trimmedGroup !== '' && !NHOM_TIEP_KHACH_RE.test(trimmedGroup)) {
        throw new HttpError(400, 'Mã nhóm tiếp khách chỉ gồm chữ thường, số và dấu gạch ngang (1–40 ký tự)')
      }
    }
    const svc = await bffToken()
    const cur = await docCauHinh(gw, svc, env)
    const cheDo = body.che_do === 'facebook' ? 'facebook' : (body.che_do === 'sandbox' ? 'sandbox' : cur.che_do)
    const chiaLead: CheDoChiaLead = body.che_do_chia_lead === 'mac-dinh' || body.che_do_chia_lead === 'xoay-vong' || body.che_do_chia_lead === 'can-bang'
      ? body.che_do_chia_lead
      : (cur.che_do_chia_lead ?? 'can-bang')
    const soTinNho = typeof body.so_tin_nho === 'number' && Number.isFinite(body.so_tin_nho)
      ? Math.max(0, Math.min(20, Math.round(body.so_tin_nho)))
      : (cur.so_tin_nho ?? 8)
    const danhSachTuVan: NhanVienTuVanCfg[] = Array.isArray(body.danh_sach_tu_van)
      ? (body.danh_sach_tu_van as unknown[])
          .map((item: unknown) => {
            if (typeof item === 'string' && item.trim()) return { username: item.trim().slice(0, 80) }
            if (item && typeof item === 'object') {
              const u = String((item as NhanVienTuVanCfg).username ?? '').trim().slice(0, 80)
              if (!u) return null
              const ten = String((item as NhanVienTuVanCfg).ten ?? '').trim().slice(0, 80)
              const chiNhanh = String((item as NhanVienTuVanCfg).chiNhanh ?? '').trim().slice(0, 80)
              return { username: u, ...(ten ? { ten } : {}), ...(chiNhanh ? { chiNhanh } : {}) }
            }
            return null
          })
          .filter((x): x is NhanVienTuVanCfg => Boolean(x))
          .slice(0, 30)
      : (cur.danh_sach_tu_van ?? [])
    const batKenhKhach = typeof body.bat_kenh_khach === 'boolean' ? body.bat_kenh_khach : (cur.bat_kenh_khach !== false)
    const nhomTiepKhach = typeof body.nhom_tiep_khach === 'string' ? body.nhom_tiep_khach.trim() : (cur.nhom_tiep_khach ?? '')
    let quyTrinhKhach = typeof body.quy_trinh_khach === 'string' ? body.quy_trinh_khach.trim().slice(0, 40) : cur.quy_trinh_khach
    const nguoiNhanMacDinh = typeof body.nguoi_nhan_mac_dinh === 'string' ? body.nguoi_nhan_mac_dinh.trim().slice(0, 80) : cur.nguoi_nhan_mac_dinh

    const isEnabling = body.bat_kenh_khach === true
    const changedIntakeWhileOn = batKenhKhach && typeof body.quy_trinh_khach === 'string' && quyTrinhKhach !== cur.quy_trinh_khach
    if (isEnabling || changedIntakeWhileOn) {
      let def = await timDinhNghiaMoiNhat(gw, svc, quyTrinhKhach)
      if (!def) {
        if (!isEnabling) {
          throw new HttpError(422, `Chưa triển khai quy trình tiếp nhận khách "${quyTrinhKhach}"`)
        }
        await trienKhaiMauChung(gw, svc, nhomTiepKhach)
        quyTrinhKhach = MAU_CHUNG_KEY
        def = await timDinhNghiaMoiNhat(gw, svc, quyTrinhKhach)
        if (!def) {
          throw new HttpError(422, `Không tìm thấy định nghĩa quy trình "${quyTrinhKhach}" sau khi triển khai`)
        }
      }
      await kiemTraHopDongDaTrienKhai(gw, svc, def, ctx.rawXml)
      if (isEnabling) {
        const donVi = await timDonViTroLy(gw, svc, nguoiNhanMacDinh)
        await damBaoTroLy(gw, svc, donVi)
      }
    }

    const next = {
      id: true,
      che_do: cheDo,
      page_id: typeof body.page_id === 'string' ? body.page_id.trim().slice(0, 80) : cur.page_id,
      page_name: typeof body.page_name === 'string' ? body.page_name.trim().slice(0, 120) : cur.page_name,
      nguon_slug: typeof body.nguon_slug === 'string' ? body.nguon_slug.trim().slice(0, 40) : cur.nguon_slug,
      quy_che_ma: typeof body.quy_che_ma === 'string' ? body.quy_che_ma.trim().slice(0, 60) : cur.quy_che_ma,
      quy_trinh_duyet: typeof body.quy_trinh_duyet === 'string' ? body.quy_trinh_duyet.trim().slice(0, 40) : cur.quy_trinh_duyet,
      quy_trinh_khach: quyTrinhKhach,
      nguoi_nhan_mac_dinh: nguoiNhanMacDinh,
      giong_van: typeof body.giong_van === 'string' ? body.giong_van.trim().slice(0, 500) : cur.giong_van,
      tu_cam: Array.isArray(body.tu_cam) ? body.tu_cam.map((x) => String(x).trim()).filter(Boolean).slice(0, 50) : cur.tu_cam,
      mau_tra_loi_cong_khai: typeof body.mau_tra_loi_cong_khai === 'string' ? body.mau_tra_loi_cong_khai.trim().slice(0, 500) : cur.mau_tra_loi_cong_khai,
      mau_du_phong: typeof body.mau_du_phong === 'string' ? body.mau_du_phong.trim().slice(0, 500) : cur.mau_du_phong,
      brief_mau: Array.isArray(body.brief_mau) ? body.brief_mau.map((x) => String(x).trim()).filter(Boolean).slice(0, 6) : cur.brief_mau,
      bat_typing: typeof body.bat_typing === 'boolean' ? body.bat_typing : (cur.bat_typing !== false),
      bat_gui_anh_bot: typeof body.bat_gui_anh_bot === 'boolean' ? body.bat_gui_anh_bot : (cur.bat_gui_anh_bot !== false),
      bat_quick_replies: typeof body.bat_quick_replies === 'boolean' ? body.bat_quick_replies : (cur.bat_quick_replies !== false),
      so_tin_nho: soTinNho,
      che_do_chia_lead: chiaLead,
      danh_sach_tu_van: danhSachTuVan,
      gioi_han_khach: clampInt(body.gioi_han_khach, 1, 50, cur.gioi_han_khach ?? 5),
      phut_tu_tra_ve: clampInt(body.phut_tu_tra_ve, 5, 720, cur.phut_tu_tra_ve ?? 30),
      bat_cham_soc: typeof body.bat_cham_soc === 'boolean' ? body.bat_cham_soc : (cur.bat_cham_soc !== false),
      bat_kenh_khach: batKenhKhach,
      nhom_tiep_khach: nhomTiepKhach,
      cap_nhat_luc: new Date().toISOString(),
      cap_nhat_boi: req.user.username,
    }
    await gw(svc, '/data/truyen_thong_cau_hinh', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: next,
    })
    xoaCacheNhomTuVan()
    return { cauHinh: await docCauHinh(gw, svc, env) }
  })

  app.post('/api/truyen-thong/tao', aiLimit, async (req: FastifyRequest) => {
    const body = (req.body ?? {}) as {
      brief?: unknown
      sanPhamIds?: unknown
      nguonSlug?: unknown
      skillMa?: unknown
      mediaItems?: unknown
      kemPosterAi?: unknown
    }
    const brief = typeof body.brief === 'string' ? body.brief.trim() : ''
    if (!brief || brief.length > 600) throw new HttpError(400, 'Vui lòng nhập yêu cầu ngắn gọn (1–600 ký tự)')
    const sanPhamIds = Array.isArray(body.sanPhamIds)
      ? body.sanPhamIds.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
      : []
    const skillMa = typeof body.skillMa === 'string' ? body.skillMa.trim().slice(0, 60) : ''
    const uploadedPhotos = sanitizeMediaItems(body.mediaItems).filter((m) => m.loai === 'anh')
    const kemPosterAi = body.kemPosterAi !== false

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

        // Step 3: Viết 2 bản A/B (theo Skill nền tảng nếu được chọn)
        const skills = await docDanhSachSkill(gw, svc)
        const activeSkill = (skillMa ? skills.find((s) => s.ma === skillMa) : null)
          ?? skills.find((s) => s.mac_dinh)
          ?? null
        emitStep({
          ma: 'viet-bai',
          nhan: 'Viết 2 phương án A/B',
          trangThai: 'dang-chay',
          tomTat: activeSkill
            ? `AI đang áp dụng Skill "${activeSkill.ten}" bám sát số liệu EKG...`
            : 'AI đang biên tập 2 bản đăng bám sát số liệu EKG...',
        })
        const brandName = cauHinh.page_name || orgCfg.orgName || 'PlacetFlow'
        const draft = await sinhHaiBanAb(
          {
            brief,
            sanPham: snapshot,
            quyChe,
            giongVan: cauHinh.giong_van,
            tuCam: cauHinh.tu_cam,
            tenThuongHieu: brandName,
            skill: activeSkill,
          },
          { chat: chatFn, env, fetch: fetchFn, log: req.log, fallbackOnError: true },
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
            orgName: brandName,
            chiNhanh: mainSp?.chiNhanh || '',
            hotline: mainSp?.hotline || '',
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
        const posterMediaItem: MediaAttachmentItem = {
          key: posterKey,
          loai: 'anh',
          mime: 'image/png',
          ten: `${baiId}.png`,
          nguon: 'ai',
          sha256: poster.sha256,
          kichThuoc: poster.buffer.length,
        }
        const mergedMediaItems: MediaAttachmentItem[] = uploadedPhotos.length
          ? (kemPosterAi ? [...uploadedPhotos, posterMediaItem].slice(0, 10) : uploadedPhotos.slice(0, 10))
          : [posterMediaItem]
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
            media_items: mergedMediaItems,
            video_meta: null,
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
    const clipWord = (s: string, max: number) => {
      const clean = s.replace(/\s+/g, ' ').trim()
      if (clean.length <= max) return clean
      const cut = clean.slice(0, max)
      const sp = cut.lastIndexOf(' ')
      return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trim()}…`
    }
    const title = `Duyệt bài truyền thông: ${clipWord(sanPhamTen || bai.brief, 96)}`
    const soLoiQuyChe = bai.kiem_soat?.[chon]?.loi?.length ?? 0
    const coPoster = (bai.poster_key || bai.media_items?.length || bai.video_meta?.mediaKey) ? 'co' : 'khong'

    const created = await app.startRequest(
      svc,
      req.user.username,
      def.id,
      {
        title,
        baiId: bai.id,
        sanPham: sanPhamTen.slice(0, 200),
        tomTat: clipWord(noiDung, 380),
        soLoiQuyChe,
        coPoster,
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
      gw<Array<{ bai_id: string | null; sdt?: string; process_instance_id?: string | null }>>(
        svc,
        '/data/khach_tu_kenh?select=bai_id,sdt,process_instance_id&limit=1000',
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
      if (!row.sdt && !row.process_instance_id) continue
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

  // Unified media stream endpoint (real album photos + AI posters + HTML5 Range-enabled video playback)
  app.get('/api/truyen-thong/media', async (req: FastifyRequest, reply: FastifyReply) => {
    const key = String((req.query as { key?: unknown })?.key ?? '').trim()
    if (!MEDIA_KEY_RE.test(key)) throw new HttpError(400, 'Khóa tệp phương tiện không hợp lệ')
    const fileRes = await getFile(key)
    if (!fileRes.ok) throw new HttpError(404, 'Không tìm thấy tệp phương tiện')
    const buf = Buffer.from(await fileRes.arrayBuffer())
    const ct = fileRes.headers.get('content-type')
      || (key.endsWith('.mp4') ? 'video/mp4' : key.endsWith('.webm') ? 'video/webm' : key.endsWith('.mov') ? 'video/quicktime' : key.endsWith('.webp') ? 'image/webp' : key.endsWith('.jpg') ? 'image/jpeg' : 'image/png')

    reply.header('Content-Type', ct)
    reply.header('Accept-Ranges', 'bytes')
    reply.header('Cache-Control', 'private, max-age=3600')

    const range = req.headers.range
    if (range && range.startsWith('bytes=')) {
      const [sStr, eStr] = range.slice(6).split('-')
      const start = Math.max(0, Number.parseInt(sStr || '0', 10) || 0)
      const end = eStr ? Math.min(buf.length - 1, Number.parseInt(eStr, 10) || (buf.length - 1)) : buf.length - 1
      if (start <= end && start < buf.length) {
        const chunk = buf.subarray(start, end + 1)
        reply.code(206)
        reply.header('Content-Range', `bytes ${start}-${end}/${buf.length}`)
        reply.header('Content-Length', String(chunk.length))
        return reply.send(chunk)
      }
    }
    reply.header('Content-Length', String(buf.length))
    return reply.send(buf)
  })

  // Scoped raw binary media uploader for real photos (up to 10 MB) and marketing videos (up to 25 MB)
  app.register(async function truyenThongMediaScope(scope) {
    for (const mime of IMAGE_MIMES) {
      if (!scope.hasContentTypeParser(mime)) {
        scope.addContentTypeParser(mime, { parseAs: 'buffer', bodyLimit: MAX_MEDIA_IMAGE }, (_req, body: Buffer, done) => {
          done(null, body)
        })
      }
    }
    for (const mime of VIDEO_MIMES) {
      if (!scope.hasContentTypeParser(mime)) {
        scope.addContentTypeParser(mime, { parseAs: 'buffer', bodyLimit: MAX_MEDIA_VIDEO }, (_req, body: Buffer, done) => {
          done(null, body)
        })
      }
    }

    scope.post('/api/truyen-thong/media/upload', async (req: FastifyRequest) => {
      const mime = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      const isImg = IMAGE_MIMES.has(mime)
      const isVid = VIDEO_MIMES.has(mime)
      if (!isImg && !isVid) {
        throw new HttpError(400, 'Chỉ hỗ trợ ảnh PNG/JPEG/WebP (≤10 MB) hoặc video MP4/WebM/MOV (≤25 MB)')
      }
      if (!Buffer.isBuffer(req.body) || !req.body.length) {
        throw new HttpError(400, 'Tệp tải lên rỗng')
      }
      if (!isValidMediaMagic(mime, req.body)) {
        throw new HttpError(400, 'Định dạng tệp thực tế không khớp phần mở rộng ảnh/video')
      }

      let rawName = String(req.headers['x-file-name'] ?? `media.${extFromMime(mime)}`)
      try { rawName = decodeURIComponent(rawName) } catch { /* keep raw */ }
      const cleanName = rawName.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 90) || `media.${extFromMime(mime)}`
      const ext = extFromMime(mime)
      const key = `truyen-thong/media/${randomUUID()}.${ext}`
      const sha256 = createHash('sha256').update(req.body).digest('hex')

      await putFile(key, new Uint8Array(req.body), mime, req.user.username)
      const item: MediaAttachmentItem = {
        key,
        loai: isVid ? 'video' : 'anh',
        mime,
        ten: cleanName,
        nguon: 'upload',
        sha256,
        kichThuoc: req.body.length,
      }

      const baiIdRaw = String((req.query as { baiId?: unknown })?.baiId ?? '').trim()
      if (baiIdRaw && UUID_RE.test(baiIdRaw)) {
        const svc = await bffToken()
        const [bai] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiIdRaw)}&limit=1`)
        if (bai && bai.trang_thai !== 'da-dang') {
          const existing = sanitizeMediaItems(bai.media_items)
          const basePhotos = existing.length
            ? existing.filter((m) => m.loai === 'anh')
            : (bai.poster_key
                ? [{ key: bai.poster_key, loai: 'anh' as const, mime: 'image/png', ten: 'poster-ai.png', nguon: 'ai' as const, sha256: bai.poster_sha256 || '', kichThuoc: 0 }]
                : [])
          const nextMedia = isVid ? [item] : [...basePhotos, item].slice(0, 10)
          const [updated] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiIdRaw)}`, {
            method: 'PATCH',
            prefer: 'return=representation',
            body: {
              media_items: nextMedia,
              ...(isVid ? {} : { video_meta: null }),
              cap_nhat_luc: new Date().toISOString(),
            },
          })
          return { item, bai: updated ?? { ...bai, media_items: nextMedia } }
        }
      }
      return { item }
    })
  })

  // Update album photo order/items or toggle Auto-Zoom cues on an unpublished draft
  app.patch('/api/truyen-thong/bai/:id/media', async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as { mediaItems?: unknown; videoMeta?: unknown }
    const svc = await bffToken()
    const [bai] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`)
    if (!bai) throw new HttpError(404, 'Không tìm thấy bài truyền thông')
    if (bai.trang_thai === 'da-dang') throw new HttpError(400, 'Không thể sửa tệp phương tiện sau khi bài đã đăng')

    const patch: Record<string, unknown> = { cap_nhat_luc: new Date().toISOString() }
    if (body.mediaItems !== undefined) {
      patch.media_items = sanitizeMediaItems(body.mediaItems)
    }
    if (body.videoMeta === null) {
      patch.video_meta = null
    } else if (body.videoMeta && typeof body.videoMeta === 'object') {
      const vm = body.videoMeta as Record<string, unknown>
      const mediaKey = String(vm.mediaKey ?? bai.video_meta?.mediaKey ?? '').trim()
      if (MEDIA_KEY_RE.test(mediaKey)) {
        const sanitizedCues = vm.cues !== undefined ? chuanHoaZoomCues(vm.cues) : (bai.video_meta?.cues ?? [])
        patch.video_meta = {
          mediaKey,
          mime: String(vm.mime ?? bai.video_meta?.mime ?? 'video/mp4'),
          tomTatNoiDung: String(vm.tomTatNoiDung ?? bai.video_meta?.tomTatNoiDung ?? '').slice(0, 600),
          thoiLuongUocTinh: Number(vm.thoiLuongUocTinh ?? bai.video_meta?.thoiLuongUocTinh ?? 0) || undefined,
          cues: sanitizedCues,
          batAutoZoom: vm.batAutoZoom !== false,
          nguonPhanTich: vm.nguonPhanTich === 'gemini' ? 'gemini' : (bai.video_meta?.nguonPhanTich ?? 'fallback'),
        } satisfies VideoAiMeta
      }
    }

    const [updated] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    })
    return { bai: updated ?? { ...bai, ...patch } }
  })

  // Video AI Director: watch uploaded video with Gemini Multimodal -> write EKG-grounded A/B captions + Auto-Zoom cues
  app.post('/api/truyen-thong/bai/tu-video', aiLimit, async (req: FastifyRequest) => {
    const body = (req.body ?? {}) as {
      videoItem?: unknown
      brief?: unknown
      sanPhamIds?: unknown
      skillMa?: unknown
      thoiLuongGiay?: unknown
      baiId?: unknown
    }
    const items = sanitizeMediaItems([body.videoItem]).filter((m) => m.loai === 'video')
    const videoItem = items[0]
    if (!videoItem) throw new HttpError(400, 'Vui lòng tải lên tệp video hợp lệ trước khi phân tích AI')

    const briefRaw = typeof body.brief === 'string' ? body.brief.trim() : ''
    const sanPhamIds = Array.isArray(body.sanPhamIds) ? body.sanPhamIds.map(String).filter(Boolean).slice(0, 20) : []
    const skillMa = typeof body.skillMa === 'string' ? body.skillMa.trim().slice(0, 60) : ''
    const thoiLuongGiay = Number(body.thoiLuongGiay) > 0 ? Number(body.thoiLuongGiay) : undefined

    const svc = await bffToken()
    const [cauHinh, orgCfg, skills, fileRes] = await Promise.all([
      docCauHinh(gw, svc, env),
      loadConfig(gw, svc, req.log).catch(() => ({ orgName: 'PlacetFlow' })),
      docDanhSachSkill(gw, svc),
      getFile(videoItem.key),
    ])
    if (!fileRes.ok) throw new HttpError(404, 'Không đọc được tệp video từ kho lưu trữ')
    const videoBuffer = Buffer.from(await fileRes.arrayBuffer())

    const [nguon, quyChe] = await Promise.all([
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    const selected = sanPhamIds.length
      ? nguon.items.filter((i) => sanPhamIds.includes(i.id))
      : nguon.items.slice(0, 3)
    const snapshot = selected.length ? selected : nguon.items.slice(0, 3)
    const quyCheTexts = quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
    const activeSkill = (skillMa ? skills.find((s) => s.ma === skillMa) : null)
      ?? skills.find((s) => s.mac_dinh)
      ?? null
    const brandName = cauHinh.page_name || orgCfg.orgName || 'PlacetFlow'
    const brief = briefRaw || `Video giới thiệu ${snapshot[0]?.ten || videoItem.ten}`

    const analysis = await phanTichVideoVaSinhCaption(
      {
        brief,
        sanPham: snapshot,
        quyChe,
        giongVan: cauHinh.giong_van,
        tuCam: cauHinh.tu_cam,
        tenThuongHieu: brandName,
        skill: activeSkill,
        videoBuffer,
        mimeType: videoItem.mime,
        fileName: videoItem.ten,
        thoiLuongGiay,
      },
      { env, fetch: fetchFn, log: req.log },
    )

    const kiemSoat = buildKiemSoatBundle(analysis.banA, analysis.banB, snapshot, cauHinh.tu_cam, quyCheTexts)
    const videoMeta: VideoAiMeta = {
      mediaKey: videoItem.key,
      mime: videoItem.mime,
      tomTatNoiDung: analysis.tomTatNoiDung,
      thoiLuongUocTinh: thoiLuongGiay,
      cues: analysis.cues,
      batAutoZoom: true,
      nguonPhanTich: analysis.nguonPhanTich,
    }
    const chon: PhuongAnKey = kiemSoat.A.trangThai === 'hop-le' || kiemSoat.B.trangThai !== 'hop-le' ? 'A' : 'B'

    const existingBaiId = typeof body.baiId === 'string' && UUID_RE.test(body.baiId) ? body.baiId : ''
    if (existingBaiId) {
      const [updated] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(existingBaiId)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          brief,
          san_pham_ids: snapshot.map((s) => s.id),
          san_pham_snapshot: snapshot,
          ban_a: analysis.banA,
          ban_b: analysis.banB,
          phuong_an_chon: chon,
          media_items: [videoItem],
          video_meta: videoMeta,
          kiem_soat: kiemSoat,
          cap_nhat_luc: new Date().toISOString(),
        },
      })
      if (updated) return { bai: updated, videoMeta }
    }

    const baiId = randomUUID()
    const [saved] = await gw<BaiTruyenThongRow[]>(svc, '/data/bai_truyen_thong', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        id: baiId,
        brief,
        nguon_slug: nguon.slug,
        san_pham_ids: snapshot.map((s) => s.id),
        san_pham_snapshot: snapshot,
        ban_a: analysis.banA,
        ban_b: analysis.banB,
        phuong_an_chon: chon,
        poster_key: null,
        poster_nguon: 'ai',
        poster_sha256: videoItem.sha256,
        media_items: [videoItem],
        video_meta: videoMeta,
        kiem_soat: kiemSoat,
        trang_thai: 'nhap',
        che_do: cauHinh.che_do,
        tao_boi: req.user.username,
      },
    })
    return { bai: saved, videoMeta }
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
    const body = (req.body ?? {}) as { gopY?: unknown; veLaiAnh?: unknown; mucTieu?: unknown }
    const mucTieu = body.mucTieu === 'caption' || body.mucTieu === 'anh' || body.mucTieu === 'ca-hai'
      ? body.mucTieu
      : null
    const gopY = typeof body.gopY === 'string' ? body.gopY.trim() : ''
    if (gopY.length > 500) throw new HttpError(400, 'Ghi chú sửa bài tối đa 500 ký tự')
    if (!mucTieu && !gopY) throw new HttpError(400, 'Vui lòng nhập góp ý sửa bài (1–500 ký tự)')

    const suaNoiDung = mucTieu ? mucTieu !== 'anh' : true
    const veLaiAnh = mucTieu ? mucTieu !== 'caption' : body.veLaiAnh === true

    const svc = await bffToken()
    const [bai] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`)
    if (!bai) throw new HttpError(404, 'Không tìm thấy bài truyền thông')
    if (bai.trang_thai === 'da-dang') {
      throw new HttpError(400, 'Bài đã đăng Facebook, không thể tạo lại nội dung hoặc ảnh.')
    }
    if (bai.tao_boi !== req.user.username && !canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ người tạo hoặc cấp duyệt mới được dùng AI sửa bài này')
    }

    const [cauHinh, orgCfg] = await Promise.all([
      docCauHinh(gw, svc, env),
      loadConfig(gw, svc, req.log).catch(() => ({ orgName: 'PlacetFlow' })),
    ])
    const quyChe = await docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma)
    const quyCheTexts = quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
    const brandName = cauHinh.page_name || orgCfg.orgName || 'PlacetFlow'

    let banA = bai.ban_a
    let banB = bai.ban_b
    let kiemSoat = bai.kiem_soat
    let moTaAnh = `Fresh editorial campaign poster for ${bai.san_pham_snapshot[0]?.ten || bai.brief}`
    let tieuDeNgan = bai.san_pham_snapshot[0]?.ten || bai.brief.slice(0, 50)

    if (suaNoiDung) {
      const effectiveGopY = gopY || 'Viết lại 2 phương án caption A/B mới mẻ, cuốn hút và khác góc mở đầu so với bản cũ; giữ nguyên chính xác giá tiền, ưu đãi, chi nhánh và hotline từ dữ liệu đối chiếu.'
      const draft = await sinhHaiBanAb(
        {
          brief: bai.brief,
          sanPham: bai.san_pham_snapshot,
          quyChe,
          giongVan: cauHinh.giong_van,
          tuCam: cauHinh.tu_cam,
          tenThuongHieu: brandName,
          gopY: effectiveGopY,
          banACu: bai.ban_a,
          banBCu: bai.ban_b,
        },
        { chat: chatFn, env, fetch: fetchFn, log: req.log, fallbackOnError: true },
      )
      banA = draft.banA
      banB = draft.banB
      moTaAnh = draft.moTaAnh
      tieuDeNgan = draft.tieuDeNgan || tieuDeNgan
      kiemSoat = buildKiemSoatBundle(banA, banB, bai.san_pham_snapshot, cauHinh.tu_cam, quyCheTexts)
    }

    let posterKey = bai.poster_key
    let posterNguon = bai.poster_nguon
    let posterSha256 = bai.poster_sha256
    if (veLaiAnh) {
      const mainSp = bai.san_pham_snapshot[0]
      const paletteHints = [
        'Deep Emerald Teal (#042F2E -> #115E59 -> #0F766E) with warm gold accent (#FBBF24)',
        'Royal Midnight Indigo (#0F172A -> #312E81 -> #4338CA) with bright cyan accent (#38BDF8)',
        'Rich Slate Burgundy (#1C1917 -> #4C0519 -> #881337) with champagne gold accent (#FCD34D)',
        'Deep Ocean Navy (#082F49 -> #0C4A6E -> #0369A1) with vibrant amber accent (#F59E0B)',
        'Dark Violet Cosmos (#1E1B4B -> #4C1D95 -> #6D28D9) with mint emerald accent (#34D399)',
      ]
      const chosenStyle = paletteHints[Math.floor(Math.random() * paletteHints.length)]
      const visualNote = gopY
        ? `User visual request: ${gopY}`
        : `Generate a distinctly different visual direction using ${chosenStyle}, fresh headline angle and new 3 highlight points.`
      const poster = await vePosterHoacFallback(
        {
          moTaAnh: `${moTaAnh}. ${visualNote}`,
          tieuDe: tieuDeNgan || mainSp?.ten || bai.brief.slice(0, 50),
          phuDe: mainSp?.chiNhanh ? `${mainSp.ten} · ${mainSp.chiNhanh}` : bai.brief.slice(0, 80),
          giaHienThi: mainSp?.giaHienThi || '',
          uuDai: mainSp?.uuDai || '',
          orgName: brandName,
          chiNhanh: mainSp?.chiNhanh || '',
          hotline: mainSp?.hotline || '',
        },
        { env, fetch: fetchFn, log: req.log },
      )
      posterKey = `truyen-thong/${baiId}-${Date.now()}.png`
      await putFile(posterKey, new Uint8Array(poster.buffer), 'image/png', req.user.username)
      posterNguon = poster.nguon
      posterSha256 = poster.sha256
    }

    let nextMediaItems = bai.media_items
    if (veLaiAnh && posterKey) {
      const newAiItem: MediaAttachmentItem = {
        key: posterKey,
        loai: 'anh',
        mime: 'image/png',
        ten: `${baiId}.png`,
        nguon: 'ai',
        sha256: posterSha256 || '',
        kichThuoc: 0,
      }
      const existingList = sanitizeMediaItems(bai.media_items)
      if (existingList.length && existingList.every((m) => m.loai === 'anh')) {
        const hasAi = existingList.some((m) => m.nguon === 'ai')
        nextMediaItems = hasAi
          ? existingList.map((m) => (m.nguon === 'ai' ? newAiItem : m))
          : [...existingList, newAiItem].slice(0, 10)
      } else if (!bai.video_meta) {
        nextMediaItems = [newAiItem]
      }
    }

    const [updated] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        ban_a: banA,
        ban_b: banB,
        poster_key: posterKey,
        poster_nguon: posterNguon,
        poster_sha256: posterSha256,
        ...(nextMediaItems ? { media_items: nextMediaItems } : {}),
        kiem_soat: kiemSoat,
        cap_nhat_luc: new Date().toISOString(),
      },
    })
    if (bai.process_instance_id && bai.trang_thai === 'cho-duyet') {
      const chon = bai.phuong_an_chon === 'B' ? 'B' : 'A'
      const noiDungMoi = chon === 'B' ? banB : banA
      await gw(svc, `/workflow/runtime/process-instances/${enc(bai.process_instance_id)}/variables`, {
        method: 'PUT',
        body: [
          { name: 'tomTat', type: 'string', value: noiDungMoi.slice(0, 400) },
          { name: 'soLoiQuyChe', type: 'long', value: kiemSoat[chon].loi.length },
          { name: 'coPoster', type: 'string', value: posterKey ? 'co' : 'khong' },
        ],
      }).catch(() => {})
    }
    return { bai: updated ?? { ...bai, ban_a: banA, ban_b: banB, poster_key: posterKey, poster_nguon: posterNguon, poster_sha256: posterSha256, kiem_soat: kiemSoat } }
  })

  app.get('/api/truyen-thong/kpi', async (req: FastifyRequest): Promise<TruyenThongKpi> => {
    const rawDays = Number((req.query as { days?: unknown })?.days)
    const days = Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(365, Math.floor(rawDays)) : 30
    const now = Date.now()
    const since = new Date(now - days * 86_400_000).toISOString()
    const since7d = new Date(now - 7 * 86_400_000).toISOString()
    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    const batKenhKhach = cauHinh.bat_kenh_khach !== false

    const [posts, interactions, leads, leads7d, blockedRows7d, choNguoi] = await Promise.all([
      gw<Array<{ trang_thai: string; kiem_soat?: { soLoiDaChan?: number } }>>(
        svc,
        `/data/bai_truyen_thong?tao_luc=gte.${enc(since)}&select=trang_thai,kiem_soat&limit=1000`,
      ).catch(() => []),
      gw<Array<{ loai: string; chieu: string; kiem_soat_ok: boolean }>>(
        svc,
        `/data/tuong_tac_fb?tao_luc=gte.${enc(since)}&select=loai,chieu,kiem_soat_ok&limit=2000`,
      ).catch(() => []),
      gw<Array<{ id: string; sdt?: string; process_instance_id?: string | null }>>(
        svc,
        `/data/khach_tu_kenh?tao_luc=gte.${enc(since)}&select=id,sdt,process_instance_id&limit=1000`,
      ).catch(() => []),
      batKenhKhach
        ? gw<Array<{ id: string }>>(
            svc,
            `/data/khach_tu_kenh?tao_luc=gte.${enc(since7d)}&select=id&limit=1000`,
          ).catch(() => [])
        : Promise.resolve([]),
      batKenhKhach
        ? gw<Array<{ canh_bao?: unknown }>>(
            svc,
            `/data/tuong_tac_fb?tao_luc=gte.${enc(since7d)}&chieu=eq.ra&select=canh_bao&limit=2000`,
          ).catch(() => [])
        : Promise.resolve([]),
      batKenhKhach && cauHinh.quy_trinh_khach
        ? gw<{ total?: number; data?: unknown[] }>(svc, '/workflow/query/tasks', {
            method: 'POST',
            body: {
              processDefinitionKey: cauHinh.quy_trinh_khach,
              unassigned: true,
              withoutCategory: true,
              size: 100,
            },
          })
            .then((res) => (typeof res?.total === 'number' ? res.total : Array.isArray(res?.data) ? res.data.length : 0))
            .catch(() => 0)
        : Promise.resolve(0),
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
    const qualifiedLeads = leads.filter((l) => Boolean(l.sdt || l.process_instance_id))
    const khachMoi7Ngay = Array.isArray(leads7d) ? leads7d.length : 0
    const biChan7Ngay = Array.isArray(blockedRows7d)
      ? blockedRows7d.filter((r) => Array.isArray(r?.canh_bao) && r.canh_bao.length > 0).length
      : 0
    return {
      baiDaDang,
      khachTuFacebook: qualifiedLeads.length,
      loiQuyCheDaChan,
      tongBinhLuan,
      tongTinNhan,
      batKenhKhach,
      khachMoi7Ngay,
      choNguoi,
      biChan7Ngay,
    }
  })

  // --- Platform AI Skill Library ---
  const SKILL_CODE_RE = /^[a-z0-9-]{2,60}$/
  const VALID_PLATFORMS = new Set<NenTangSkill>(['facebook', 'tiktok', 'zalo', 'instagram', 'linkedin'])

  app.get('/api/truyen-thong/skills', async () => {
    const svc = await bffToken()
    return { items: await docDanhSachSkill(gw, svc) }
  })

  app.post('/api/truyen-thong/skills', async (req: FastifyRequest) => {
    if (!canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ Trưởng phòng, Ban Giám đốc hoặc Quản trị mới được quản lý Kho Skill AI')
    }
    const body = (req.body ?? {}) as Partial<TruyenThongSkillRow>
    const ma = String(body.ma ?? '').trim().toLowerCase()
    const ten = String(body.ten ?? '').trim().slice(0, 120)
    const nenTang = String(body.nen_tang ?? 'facebook').trim().toLowerCase() as NenTangSkill
    const huongDanAi = String(body.huong_dan_ai ?? '').trim().slice(0, 2000)
    if (!SKILL_CODE_RE.test(ma)) throw new HttpError(400, 'Mã skill chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang (2–60 ký tự)')
    if (!ten || !huongDanAi) throw new HttpError(400, 'Vui lòng nhập tên skill và hướng dẫn AI')
    if (!VALID_PLATFORMS.has(nenTang)) throw new HttpError(400, 'Nền tảng không hợp lệ')
    const doDai = typeof body.do_dai_toi_da === 'number' && Number.isFinite(body.do_dai_toi_da)
      ? Math.max(100, Math.min(5000, Math.round(body.do_dai_toi_da)))
      : 1200

    const svc = await bffToken()
    const row = {
      ma,
      ten,
      nen_tang: nenTang,
      mo_ta: String(body.mo_ta ?? '').trim().slice(0, 300),
      huong_dan_ai: huongDanAi,
      cau_truc: String(body.cau_truc ?? '').trim().slice(0, 500),
      cta_mac_dinh: String(body.cta_mac_dinh ?? '').trim().slice(0, 300),
      do_dai_toi_da: doDai,
      mac_dinh: Boolean(body.mac_dinh),
      hoat_dong: true,
      cap_nhat_luc: new Date().toISOString(),
    }
    if (row.mac_dinh) {
      await gw(svc, '/data/truyen_thong_skill?mac_dinh=eq.true', { method: 'PATCH', body: { mac_dinh: false } }).catch(() => {})
    }
    const [saved] = await gw<TruyenThongSkillRow[]>(svc, '/data/truyen_thong_skill', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: row,
    })
    return { skill: saved ?? row, items: await docDanhSachSkill(gw, svc) }
  })

  app.delete('/api/truyen-thong/skills/:ma', async (req: FastifyRequest) => {
    if (!canManageConfig(req.user.roles)) {
      throw new HttpError(403, 'Chỉ Trưởng phòng, Ban Giám đốc hoặc Quản trị mới được xóa Skill AI')
    }
    const ma = String((req.params as { ma?: string }).ma ?? '').trim().toLowerCase()
    if (!SKILL_CODE_RE.test(ma)) throw new HttpError(400, 'Mã skill không hợp lệ')
    const svc = await bffToken()
    await gw(svc, `/data/truyen_thong_skill?ma=eq.${enc(ma)}`, {
      method: 'PATCH',
      body: { hoat_dong: false, mac_dinh: false, cap_nhat_luc: new Date().toISOString() },
    })
    return { ok: true, items: await docDanhSachSkill(gw, svc) }
  })

  // --- Lead Funnel, Consultant Distribution, Follow-up & Remarketing Insights ---
  const VALID_STAGES = new Set<GiaiDoanKhach>(['moi-hoi', 'da-bao-gia', 'cho-sdt', 'da-mo-ho-so', 'da-chot', 'ngung'])

  const assertTuVanHoacQuanLy = async (
    req: FastifyRequest,
    svc: string,
    cauHinh: TruyenThongCauHinh,
    message: string,
  ): Promise<void> => {
    if (laQuanLy(req.user.roles)) return
    const nhomTuVan = await docNhomTuVan(kenhKhachDeps, svc, cauHinh)
    if (!req.user.roles.some((r) => nhomTuVan.has(r))) {
      throw new HttpError(403, message)
    }
  }

  app.get('/api/truyen-thong/khach', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const g = gw as unknown as GwFn
    const cauHinh = await docCauHinh(g, svc, env)
    if (cauHinh.bat_kenh_khach === false) {
      throw new HttpError(403, 'Kênh khách hàng đang tắt')
    }
    await assertTuVanHoacQuanLy(req, svc, cauHinh, 'Bạn không thuộc nhóm tư vấn hoặc quản lý để xem danh sách khách hàng')
    const rows = await gw<KhachTuKenhRow[]>(
      svc,
      '/data/khach_tu_kenh?order=lan_tuong_tac_cuoi.desc,tao_luc.desc&limit=100',
    ).catch(() => [])

    const thongKeGiaiDoan: Record<GiaiDoanKhach, number> = {
      'moi-hoi': 0,
      'da-bao-gia': 0,
      'cho-sdt': 0,
      'da-mo-ho-so': 0,
      'da-chot': 0,
      'ngung': 0,
    }
    const loadMap = new Map<string, { username: string; dangMo: number; daChot: number; tong: number }>()
    const interestMap = new Map<string, { sanPham: string; soQuanTam: number; soCoSdt: number; soDaChot: number }>()

    for (const r of rows) {
      const stage: GiaiDoanKhach = VALID_STAGES.has((r.giai_doan ?? '') as GiaiDoanKhach)
        ? (r.giai_doan as GiaiDoanKhach)
        : (r.sdt || r.process_instance_id ? 'da-mo-ho-so' : 'da-bao-gia')
      thongKeGiaiDoan[stage]++

      const owner = (r.nguoi_phu_trach || '').trim()
      if (owner) {
        const cur = loadMap.get(owner) ?? { username: owner, dangMo: 0, daChot: 0, tong: 0 }
        cur.tong++
        if (stage === 'da-chot') cur.daChot++
        else if (stage !== 'ngung') cur.dangMo++
        loadMap.set(owner, cur)
      }

      const sp = (r.san_pham || '').trim()
      if (sp) {
        const cur = interestMap.get(sp) ?? { sanPham: sp, soQuanTam: 0, soCoSdt: 0, soDaChot: 0 }
        cur.soQuanTam++
        if (r.sdt || r.process_instance_id) cur.soCoSdt++
        if (stage === 'da-chot') cur.soDaChot++
        interestMap.set(sp, cur)
      }
    }

    return {
      items: rows,
      thongKeGiaiDoan,
      taiNhanVien: [...loadMap.values()].sort((a, b) => b.dangMo - a.dangMo),
      nhomQuanTam: [...interestMap.values()].sort((a, b) => b.soQuanTam - a.soQuanTam).slice(0, 6),
    }
  })

  app.patch('/api/truyen-thong/khach/:id', async (req: FastifyRequest) => {
    const id = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as { giaiDoan?: unknown; nguoiPhuTrach?: unknown; ghiChuNho?: unknown; botTamDung?: unknown; sdt?: unknown }
    const svc = await bffToken()
    const g = gw as unknown as GwFn
    const cauHinh = await docCauHinh(g, svc, env)
    if (cauHinh.bat_kenh_khach === false) {
      throw new HttpError(403, 'Kênh khách hàng đang tắt')
    }
    const [lead] = await gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?id=eq.${enc(id)}&limit=1`)
    if (!lead) throw new HttpError(404, 'Không tìm thấy khách hàng trong phễu')

    if (!laQuanLy(req.user.roles)) {
      const hoSo = lead.sender_id ? await timHoSoMo(g, svc, lead.sender_id) : null
      if (hoSo) {
        if (!(await coQuyenHoSoMo(g, svc, req.user, hoSo))) {
          throw new HttpError(403, 'Bạn không thuộc nhóm tư vấn của khách này')
        }
        if (hoSo.nguoiGiu && hoSo.nguoiGiu !== req.user.username) {
          throw new HttpError(403, 'Chỉ người đang giữ khách hoặc quản lý mới được cập nhật thông tin khách này')
        }
      } else {
        const nhomTuVan = await docNhomTuVan(kenhKhachDeps, svc, cauHinh)
        if (!req.user.roles.some((r) => nhomTuVan.has(r))) {
          throw new HttpError(403, 'Bạn không thuộc nhóm tư vấn hoặc quản lý để cập nhật thông tin khách hàng')
        }
      }
    }

    const patch: Record<string, unknown> = { lan_tuong_tac_cuoi: new Date().toISOString() }
    if (typeof body.giaiDoan === 'string' && VALID_STAGES.has(body.giaiDoan as GiaiDoanKhach)) {
      patch.giai_doan = body.giaiDoan
    }
    if (typeof body.nguoiPhuTrach === 'string') {
      patch.nguoi_phu_trach = body.nguoiPhuTrach.trim().slice(0, 80)
    }
    if (typeof body.ghiChuNho === 'string') {
      patch.ghi_chu_nho = body.ghiChuNho.trim().slice(0, 400)
    }
    if (typeof body.botTamDung === 'boolean') {
      patch.bot_tam_dung = body.botTamDung
    }
    if (body.sdt !== undefined) {
      if (typeof body.sdt !== 'string') {
        throw new HttpError(400, 'Số điện thoại không hợp lệ (8–20 ký tự số)')
      }
      const trimmed = body.sdt.trim()
      if (trimmed !== '' && (!SDT_RE.test(trimmed) || trimmed.replace(/\D/g, '').length < 8)) {
        throw new HttpError(400, 'Số điện thoại không hợp lệ (8–20 ký tự số)')
      }
      patch.sdt = trimmed
    }

    const [updated] = await gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?id=eq.${enc(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    })
    if (!updated) throw new HttpError(404, 'Không tìm thấy khách hàng trong phễu')
    if (updated.sender_id && (patch.giai_doan === 'da-chot' || patch.giai_doan === 'ngung')) {
      await dungLichChamSoc(
        g,
        svc,
        updated.sender_id,
        patch.giai_doan === 'da-chot' ? 'Khách đã chốt' : 'Không tiếp tục tư vấn',
      )
    }
    return { khach: updated }
  })

  app.post('/api/truyen-thong/khach/:id/bam-duoi', aiLimit, async (req: FastifyRequest) => {
    const id = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as { noiDungTuyChinh?: unknown }
    const svc = await bffToken()
    const g = gw as unknown as GwFn
    const cauHinh = await docCauHinh(g, svc, env)
    if (cauHinh.bat_kenh_khach === false) {
      throw new HttpError(403, 'Kênh khách hàng đang tắt')
    }
    await assertTuVanHoacQuanLy(req, svc, cauHinh, 'Bạn không thuộc nhóm tư vấn hoặc quản lý để gửi tin bám đuôi')

    const [khach] = await gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?id=eq.${enc(id)}&limit=1`)
    if (!khach) throw new HttpError(404, 'Không tìm thấy khách hàng để bám đuôi')

    if (khach.sender_id) {
      const hoSo = await timHoSoMo(g, svc, khach.sender_id)
      if (hoSo) {
        if (!(await coQuyenHoSoMo(g, svc, req.user, hoSo))) {
          throw new HttpError(403, 'Bạn không thuộc nhóm tư vấn của khách này')
        }
        if (hoSo.nguoiGiu && hoSo.nguoiGiu !== req.user.username) {
          throw new HttpError(409, `${hoSo.nguoiGiu} đang tư vấn khách này.`)
        }
      }
    }

    const [nguon, quyChe] = await Promise.all([
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    const matched = chonSanPhamPhuHop(khach.san_pham || khach.nhu_cau || '', nguon.items)
    const quyCheTexts = quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)

    let draftMsg = typeof body.noiDungTuyChinh === 'string' ? body.noiDungTuyChinh.trim() : ''
    if (!draftMsg) {
      const sp = matched[0]
      const fallbackMsg = sp
        ? `Chào ${khach.ho_ten || 'bạn'}, ${cauHinh.page_name || 'trung tâm'} gửi nhắc nhẹ ưu đãi ${sp.uuDai || 'mới nhất'} cho ${sp.ten} (${sp.giaHienThi || 'liên hệ'}). Bạn nhắn lại SĐT hoặc bấm nút bên dưới để chuyên viên giữ suất cho bạn nhé!`
        : xayMauAnToan(matched, cauHinh)
      if (env.GEMINI_API_KEY?.trim()) {
        try {
          const sys = [
            `Bạn là chuyên viên chăm sóc khách hàng của ${cauHinh.page_name || 'thương hiệu'}.`,
            'Viết 1 tin nhắn bám đuôi (follow-up) ngắn 2–3 câu lịch sự, thân thiện, KHÔNG thúc ép, KHÔNG bịa giá/ưu đãi ngoài dữ liệu chính thức, KHÔNG dùng từ cấm, mời khách để lại SĐT hoặc xác nhận lịch học.',
            `Từ cấm: ${cauHinh.tu_cam.join(', ') || 'Không'}`,
            sp ? `Mục quan tâm: ${sp.ten} | Giá: ${sp.giaHienThi} | Ưu đãi: ${sp.uuDai} | Chi nhánh: ${sp.chiNhanh} | Hotline: ${sp.hotline}` : '',
          ].filter(Boolean).join('\n')
          const usr = `Khách: ${khach.ho_ten || 'Khách hàng'} · Giai đoạn: ${khach.giai_doan || 'da-bao-gia'} · Ghi chú nhớ: ${khach.ghi_chu_nho || khach.nhu_cau || khach.san_pham}`
          const gem = await callGeminiText(sys, usr, { env, fetch: fetchFn, temperature: 0.55, timeoutMs: 18_000 })
          draftMsg = gem || fallbackMsg
        } catch {
          draftMsg = fallbackMsg
        }
      } else {
        draftMsg = fallbackMsg
      }
    }

    const check = kiemSoatNoiDung(draftMsg, { sanPham: nguon.items, tuCam: cauHinh.tu_cam, quyCheTexts })
    const finalMsg = check.trangThai === 'hop-le' ? draftMsg : xayMauAnToan(matched, cauHinh)

    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''
    let daGuiMessenger = false
    let ghiChuGui = 'Đã lưu tin bám đuôi (chế độ Sandbox).'

    if (cauHinh.che_do === 'facebook' && token && pageId && khach.sender_id && laSenderThat(khach.sender_id)) {
      try {
        await guiTinMessenger(pageId, khach.sender_id, finalMsg, token, fetchFn, {
          quickReplies: cauHinh.bat_quick_replies !== false
            ? [
                { title: 'Đăng ký giữ chỗ', payload: 'QR_DANG_KY' },
                { title: 'Xem lại ưu đãi', payload: 'QR_UU_DAI' },
              ]
            : undefined,
        })
        daGuiMessenger = true
        ghiChuGui = 'Đã gửi tin bám đuôi trực tiếp tới Messenger khách hàng.'
      } catch (err) {
        ghiChuGui = `Chưa gửi được Messenger (có thể ngoài cửa sổ 24h của Meta): ${(err as Error).message.slice(0, 120)}`
      }
    }

    const nowIso = new Date().toISOString()
    const [updated] = await gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?id=eq.${enc(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        so_lan_bam_duoi: Number(khach.so_lan_bam_duoi ?? 0) + 1,
        lan_tuong_tac_cuoi: nowIso,
      },
    }).catch(() => [])

    await gw(svc, '/data/tuong_tac_fb', {
      method: 'POST',
      body: {
        bai_id: khach.bai_id ?? null,
        external_id: `followup_${id}_${Date.now()}`,
        loai: 'messenger',
        chieu: 'ra',
        che_do: cauHinh.che_do,
        sender_id: khach.sender_id,
        sender_name: khach.ho_ten || 'Khách hàng',
        noi_dung: finalMsg,
        phan_hoi: null,
        kiem_soat_ok: check.trangThai === 'hop-le',
        canh_bao: check.loi,
        da_xu_ly: true,
      },
    }).catch(() => null)

    return { khach: updated ?? khach, tinNhan: finalMsg, daGuiMessenger, thongBao: ghiChuGui }
  })

  app.get('/api/truyen-thong/bai/:id/tuong-tac', async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const svc = await bffToken()
    const [[bai], tuongTac, khach] = await Promise.all([
      gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`).catch(() => []),
      gw<TuongTacFbRow[]>(svc, `/data/tuong_tac_fb?bai_id=eq.${enc(baiId)}&order=tao_luc.asc&limit=200`).catch(() => []),
      gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?bai_id=eq.${enc(baiId)}&order=tao_luc.desc&limit=100`).catch(() => []),
    ])
    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const fbStats = bai?.fb_post_id && !bai.fb_post_id.startsWith('sbx_') && token
      ? await layThongKeBaiDang(bai.fb_post_id, token, fetchFn)
      : null
    const cmtCountDb = tuongTac.filter((t) => t.loai === 'binh-luan' && t.chieu === 'vao').length
    const thongKeFb = fbStats ?? {
      luotThich: 0,
      luotBinhLuan: cmtCountDb,
      luotChiaSe: 0,
      nguon: 'sandbox' as const,
    }
    // Also fetch per-sender bot pause state for anyone who interacted on this post
    const senderIds = Array.from(new Set(tuongTac.map((t) => t.sender_id).filter(Boolean)))
    const pausedSenders: string[] = []
    if (senderIds.length) {
      const kBySender = await gw<Array<{ sender_id: string; bot_tam_dung?: boolean }>>(
        svc,
        `/data/khach_tu_kenh?bot_tam_dung=eq.true&select=sender_id,bot_tam_dung&limit=200`,
      ).catch(() => [])
      for (const row of kBySender) {
        if (row.bot_tam_dung && senderIds.includes(row.sender_id)) pausedSenders.push(row.sender_id)
      }
    }
    return { bai: bai ?? null, thongKeFb, tuongTac, khach, pausedSenders }
  })

  // Toggle AI Bot auto-reply ON/OFF for a specific published post
  app.patch('/api/truyen-thong/bai/:id/bot', async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as { botHoatDong?: unknown }
    if (typeof body.botHoatDong !== 'boolean') throw new HttpError(400, 'Thiếu trạng thái botHoatDong')
    const svc = await bffToken()
    const [updated] = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { bot_hoat_dong: body.botHoatDong, cap_nhat_luc: new Date().toISOString() },
    })
    if (!updated) throw new HttpError(404, 'Không tìm thấy bài đăng')
    return { bai: updated }
  })

  // Toggle per-customer Human Takeover (pause/resume AI Bot for a specific Messenger sender)
  app.patch('/api/truyen-thong/khach/theo-sender/:senderId/bot', async (req: FastifyRequest) => {
    const senderId = String((req.params as { senderId?: string }).senderId ?? '').trim()
    if (!senderId || senderId.length > 120) throw new HttpError(400, 'senderId không hợp lệ')
    const body = (req.body ?? {}) as { botTamDung?: unknown; baiId?: unknown; senderName?: unknown }
    if (typeof body.botTamDung !== 'boolean') throw new HttpError(400, 'Thiếu trạng thái botTamDung')
    const svc = await bffToken()
    const g = gw as unknown as GwFn
    const cauHinh = await docCauHinh(g, svc, env)
    if (cauHinh.bat_kenh_khach === false) throw new HttpError(403, 'Kênh khách hàng đang tắt')
    await assertTuVanHoacQuanLy(req, svc, cauHinh, 'Bạn không thuộc nhóm tư vấn hoặc quản lý để điều khiển trả lời tự động')
    const hoSo = await timHoSoMo(g, svc, senderId)
    if (hoSo) {
      if (hoSo.nguoiGiu && hoSo.nguoiGiu !== req.user.username && !laQuanLy(req.user.roles)) {
        throw new HttpError(409, `${hoSo.nguoiGiu} đang tư vấn khách này.`)
      }
      if (!(await coQuyenHoSoMo(g, svc, req.user, hoSo))) {
        throw new HttpError(403, 'Bạn không thuộc nhóm tư vấn của khách này')
      }
    }
    if (body.botTamDung) {
      await damBaoHoiThoai(g, svc, { senderId, hoTen: typeof body.senderName === 'string' ? body.senderName : '' })
      if (hoSo?.taskId) {
        const claimed = await nhanViec(g, svc, hoSo.taskId, req.user.username, senderId)
        if (claimed === 'da-co-nguoi') throw new HttpError(409, 'Khách này đã có người nhận')
      } else {
        const def = await timDinhNghiaMoiNhat(g, svc, cauHinh.quy_trinh_khach).catch(() => null)
        if (def) {
          const ensured = await damBaoHoSo(
            { gw: g, svc, cauHinh, startRequest: kenhKhachDeps.startRequest, log: req.log },
            {
              senderId,
              hoTen: typeof body.senderName === 'string' ? body.senderName : '',
              sdt: '',
              sanPham: '',
              chiNhanh: '',
              nhuCau: 'Nhân viên tạm dừng trả lời tự động',
              nguonKenh: laSenderThat(senderId) && cauHinh.che_do === 'facebook' ? 'messenger' : 'sandbox-chat',
              baiId: typeof body.baiId === 'string' && UUID_RE.test(body.baiId) ? body.baiId : null,
              lyDo: { lyDo: 'nhan-vien-nhan', moTa: `${req.user.name || req.user.username} nhận khách` },
            },
          )
          if (ensured.hoSo.taskId) {
            const claimed = await nhanViec(g, svc, ensured.hoSo.taskId, req.user.username, senderId)
            if (claimed === 'da-co-nguoi') throw new HttpError(409, 'Khách này đã có người nhận')
          }
        }
      }
    } else {
      if (hoSo?.taskId && (hoSo.nguoiGiu === req.user.username || laQuanLy(req.user.roles))) {
        await boNhan(g, svc, hoSo.taskId, senderId)
      }
      await capNhatHoiThoai(g, svc, senderId, { nhan_tu_app_fb: false })
      xoaCacheGiu(senderId)
    }
    const existing = await gw<KhachTuKenhRow[]>(
      svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=lan_tuong_tac_cuoi.desc&limit=1`,
    ).catch(() => [])
    if (existing?.[0]) {
      await gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}`, {
        method: 'PATCH',
        body: { bot_tam_dung: body.botTamDung, lan_tuong_tac_cuoi: new Date().toISOString() },
      })
    } else {
      const baiId = typeof body.baiId === 'string' && UUID_RE.test(body.baiId) ? body.baiId : null
      await gw(svc, '/data/khach_tu_kenh', {
        method: 'POST',
        body: {
          bai_id: baiId,
          sender_id: senderId,
          ho_ten: typeof body.senderName === 'string' && body.senderName.trim() ? body.senderName.trim().slice(0, 80) : 'Khách Messenger',
          sdt: '',
          san_pham: '',
          nhu_cau: '',
          che_do: 'facebook',
          quy_trinh: '',
          giai_doan: 'da-bao-gia',
          nguoi_phu_trach: req.user.username,
          bot_tam_dung: body.botTamDung,
          lan_tuong_tac_cuoi: new Date().toISOString(),
        },
      })
    }
    return { senderId, botTamDung: body.botTamDung }
  })

  // Manual human takeover reply to a Facebook comment or Messenger customer right from Post Detail
  app.post('/api/truyen-thong/bai/:id/phan-hoi-thu-cong', async (req: FastifyRequest) => {
    const baiId = assertUuid((req.params as { id?: string }).id)
    const body = (req.body ?? {}) as {
      loai?: unknown
      commentId?: unknown
      senderId?: unknown
      senderName?: unknown
      noiDung?: unknown
      tamDungBot?: unknown
    }
    const loai = body.loai === 'binh-luan' ? 'binh-luan' : 'messenger'
    const noiDung = typeof body.noiDung === 'string' ? body.noiDung.trim() : ''
    if (!noiDung || noiDung.length > 1000) throw new HttpError(400, 'Vui lòng nhập nội dung phản hồi (1–1000 ký tự)')
    const senderId = typeof body.senderId === 'string' ? body.senderId.trim() : ''
    const senderName = typeof body.senderName === 'string' && body.senderName.trim() ? body.senderName.trim().slice(0, 80) : 'Khách hàng'
    const commentId = typeof body.commentId === 'string' ? body.commentId.trim() : ''

    const svc = await bffToken()
    const g = gw as unknown as GwFn
    const [cauHinh, [bai]] = await Promise.all([
      docCauHinh(g, svc, env),
      gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`),
    ])
    if (cauHinh.bat_kenh_khach === false) throw new HttpError(403, 'Kênh khách hàng đang tắt')
    await assertTuVanHoacQuanLy(req, svc, cauHinh, 'Bạn không thuộc nhóm tư vấn hoặc quản lý để phản hồi khách hàng')
    if (!bai) throw new HttpError(404, 'Không tìm thấy bài đăng')

    // Messenger replies respect the Flowable single-holder & Spec 4.8 rules so two staff never answer the same customer.
    if (loai === 'messenger' && senderId) {
      const hoSo = await timHoSoMo(g, svc, senderId)
      if (hoSo) {
        if (hoSo.nguoiGiu && hoSo.nguoiGiu !== req.user.username) {
          throw new HttpError(409, `${hoSo.nguoiGiu} đang tư vấn khách này.`)
        }
        if (!(await coQuyenHoSoMo(g, svc, req.user, hoSo))) {
          throw new HttpError(403, 'Bạn không thuộc nhóm tư vấn của khách này')
        }
        if (body.tamDungBot !== true && hoSo.nguoiGiu !== req.user.username) {
          throw new HttpError(403, 'Vui lòng nhận việc trước khi nhắn cho khách đang có hồ sơ mở')
        }
      }
      if (body.tamDungBot === true) {
        await damBaoHoiThoai(g, svc, { senderId, hoTen: senderName, baiId, cheDo: bai.che_do })
        if (hoSo?.taskId) {
          const claimed = await nhanViec(g, svc, hoSo.taskId, req.user.username, senderId)
          if (claimed === 'da-co-nguoi') throw new HttpError(409, 'Khách này đã có người nhận')
        } else {
          const def = await timDinhNghiaMoiNhat(g, svc, cauHinh.quy_trinh_khach).catch(() => null)
          if (def) {
            const ensured = await damBaoHoSo(
              { gw: g, svc, cauHinh, startRequest: kenhKhachDeps.startRequest, log: req.log },
              {
                senderId,
                hoTen: senderName,
                sdt: '',
                sanPham: bai.san_pham_snapshot?.[0]?.ten || '',
                chiNhanh: '',
                nhuCau: noiDung.slice(0, 400),
                nguonKenh: laSenderThat(senderId) && bai.che_do === 'facebook' ? 'messenger' : 'sandbox-chat',
                baiId,
                lyDo: { lyDo: 'nhan-vien-nhan', moTa: `${req.user.name || req.user.username} trả lời khách từ bài đăng` },
              },
            )
            if (ensured.hoSo.taskId) {
              const claimed = await nhanViec(g, svc, ensured.hoSo.taskId, req.user.username, senderId)
              if (claimed === 'da-co-nguoi') throw new HttpError(409, 'Khách này đã có người nhận')
            }
          }
        }
      }
      if (hoSo?.nguoiGiu === req.user.username || body.tamDungBot === true) {
        await capNhatHoiThoai(g, svc, senderId, { nv_tra_loi_cuoi: new Date().toISOString(), nhan_tu_app_fb: false })
      }
    }
    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''
    let daGuiFb = false
    let thongBao = 'Đã ghi nhận phản hồi thủ công (Sandbox).'

    if (bai.che_do === 'facebook' && token && pageId) {
      if (loai === 'binh-luan' && commentId && !commentId.startsWith('sbx_')) {
        await traLoiCongKhai(commentId, noiDung, token, fetchFn)
        daGuiFb = true
        thongBao = 'Đã gửi trả lời thủ công lên bình luận Facebook.'
      } else if (loai === 'messenger' && senderId && laSenderThat(senderId)) {
        await guiTinMessenger(pageId, senderId, noiDung, token, fetchFn)
        daGuiFb = true
        thongBao = 'Đã gửi tin nhắn trực tiếp tới Messenger khách hàng.'
      }
    }

    await gw(svc, '/data/tuong_tac_fb', {
      method: 'POST',
      body: {
        bai_id: baiId,
        external_id: `manual_${req.user.username}_${Date.now()}`,
        loai,
        chieu: 'ra',
        che_do: bai.che_do,
        sender_id: senderId || `manual_${baiId}`,
        sender_name: `${req.user.name || req.user.username} (Nhân viên)`,
        noi_dung: noiDung,
        phan_hoi: null,
        kiem_soat_ok: true,
        canh_bao: [],
        da_xu_ly: true,
      },
    }).catch(() => null)

    // Optionally pause AI bot for this customer when human takes over
    if (body.tamDungBot === true && senderId) {
      const ex = await gw<KhachTuKenhRow[]>(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&limit=1`).catch(() => [])
      if (ex?.[0]) {
        await gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}`, {
          method: 'PATCH',
          body: { bot_tam_dung: true, nguoi_phu_trach: req.user.username, lan_tuong_tac_cuoi: new Date().toISOString() },
        }).catch(() => null)
      } else {
        await gw(svc, '/data/khach_tu_kenh', {
          method: 'POST',
          body: {
            bai_id: baiId,
            sender_id: senderId,
            ho_ten: senderName,
            sdt: '',
            san_pham: bai.san_pham_snapshot?.[0]?.ten || '',
            nhu_cau: '',
            che_do: bai.che_do,
            quy_trinh: '',
            giai_doan: 'da-bao-gia',
            nguoi_phu_trach: req.user.username,
            bot_tam_dung: true,
            lan_tuong_tac_cuoi: new Date().toISOString(),
          },
        }).catch(() => null)
      }
    }

    return { ok: true, daGuiFb, thongBao }
  })

  function gopSanPham(bai: BaiTruyenThongRow | null | undefined, catalog: readonly SanPhamTriThuc[]): SanPhamTriThuc[] {
    const out: SanPhamTriThuc[] = []
    const seen = new Set<string>()
    for (const sp of [...(bai?.san_pham_snapshot ?? []), ...catalog]) {
      const key = sp.id || sp.ten
      if (seen.has(key)) continue
      seen.add(key)
      out.push(sp)
    }
    return out
  }

  app.post('/api/truyen-thong/sandbox/binh-luan', async (req: FastifyRequest) => {
    const body = (req.body ?? {}) as { baiId?: unknown; message?: unknown; senderName?: unknown; senderId?: unknown }
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (!message || message.length > 500) throw new HttpError(400, 'Vui lòng nhập nội dung bình luận (1–500 ký tự)')

    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    let bai: BaiTruyenThongRow | null = null
    if (typeof body.baiId === 'string' && body.baiId.trim()) {
      const id = assertUuid(body.baiId)
      const rows = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(id)}&limit=1`)
      bai = rows?.[0] ?? null
      if (!bai) throw new HttpError(404, 'Không tìm thấy bài truyền thông')
    } else {
      const rows = await gw<BaiTruyenThongRow[]>(svc, '/data/bai_truyen_thong?order=dang_luc.desc.nullslast,tao_luc.desc&limit=1').catch(() => [])
      bai = rows?.[0] ?? null
    }

    const [nguon, quyChe] = await Promise.all([
      docSanPhamTuEkg(gw, svc, bai?.nguon_slug || cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    const sanPham = gopSanPham(bai, nguon.items)
    const commentId = `sbx_cmt_${randomUUID().replace(/-/g, '').slice(0, 12)}`
    const senderName = typeof body.senderName === 'string' && body.senderName.trim()
      ? body.senderName.trim().slice(0, 80)
      : 'Khách quan tâm'
    const senderId = typeof body.senderId === 'string' && body.senderId.trim()
      ? body.senderId.trim().slice(0, 80)
      : `sbx_user_${req.user.username}`

    const holder = await nguoiGiu(gw as unknown as GwFn, svc, senderId, { log: req.log })
    const res = await xuLyBinhLuan(
      {
        bai,
        cauHinh,
        sanPham,
        quyChe,
        commentId,
        senderId,
        senderName,
        message,
        cheDo: 'sandbox',
        nguoiGiu: holder.nguoiGiu,
        coHoSoMo: holder.coHoSoMo,
      },
      { gw, svc, chat: chatFn, env, fetchFn, log: req.log },
    )
    return { baiId: bai?.id ?? null, commentId, ...res }
  })

  app.post('/api/truyen-thong/chat-thu', aiLimit, async (req: FastifyRequest) => {
    const body = (req.body ?? {}) as { baiId?: unknown; message?: unknown; senderId?: unknown; senderName?: unknown }
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (!message || message.length > 800) throw new HttpError(400, 'Vui lòng nhập tin nhắn cần thử (1–800 ký tự)')

    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    if (cauHinh.bat_kenh_khach === false) throw new HttpError(403, 'Kênh khách hàng đang tắt')
    let bai: BaiTruyenThongRow | null = null
    if (typeof body.baiId === 'string' && body.baiId.trim()) {
      const id = assertUuid(body.baiId)
      const rows = await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?id=eq.${enc(id)}&limit=1`)
      bai = rows?.[0] ?? null
    }
    const [nguon, quyChe] = await Promise.all([
      docSanPhamTuEkg(gw, svc, bai?.nguon_slug || cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    const sanPham = gopSanPham(bai, nguon.items)
    const senderId = typeof body.senderId === 'string' && body.senderId.trim()
      ? body.senderId.trim().slice(0, 80)
      : `sandbox_${req.user.username}`
    const senderName = typeof body.senderName === 'string' && body.senderName.trim()
      ? body.senderName.trim().slice(0, 80)
      : 'Khách thử chat'
    const payload = typeof (body as { payload?: unknown }).payload === 'string' ? String((body as { payload?: unknown }).payload) : undefined

    const truoc = await truocBot(kenhKhachDeps, {
      senderId,
      tinNhan: message,
      cheDo: 'sandbox',
      hoTen: senderName,
      payload,
      baiId: bai?.id ?? null,
      svc,
      cauHinh,
    })
    if (truoc.xuLy === 'im-lang') {
      return {
        traLoi: truoc.traLoi ?? '',
        imLang: !truoc.traLoi,
        lyDoImLang: truoc.traLoi ? '' : (truoc.lyDoImLang ?? ''),
        cheDo: truoc.cheDo,
        hoSoMoi: false,
        kiemSoat: { trangThai: 'hop-le' as const, loi: [] },
        lead: null,
        daTaoMoiLead: false,
        quickReplies: [],
      }
    }

    const res = await xuLyTinNhanKhach(
      {
        bai,
        cauHinh,
        sanPham,
        quyChe,
        messageId: `sbx_msg_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        senderId,
        senderName,
        message,
        payload,
        nguonKenh: 'sandbox-chat',
        cheDo: 'sandbox',
        coHoSoMo: truoc.cheDo === 'trong-gioi-han',
      },
      { gw, svc, chat: chatFn, env, fetchFn, log: req.log },
    )
    const sau = await sauBot(kenhKhachDeps, {
      senderId,
      hoTen: res.hoTen || senderName,
      tinNhan: message,
      traLoi: res.traLoi,
      sdt: res.sdt,
      sanPham: res.sanPham,
      chiNhanh: res.chiNhanh,
      baiId: bai?.id ?? null,
      biChan: res.kiemSoat.loi.length > 0,
      lyDoChan: res.kiemSoat.loi[0]?.lyDo ?? '',
      nguonKenh: 'sandbox-chat',
      tuLichDayDu: truoc.tuLichDayDu,
      svc,
      cauHinh,
      sanPhamCatalog: sanPham,
    }).catch((err) => {
      req.log.warn({ err }, 'truyen-thong: after-bot hook failed')
      return null
    })
    const traLoi = sau?.hoSoMoi && !/chuyển tư vấn viên|tiếp nhận/i.test(res.traLoi)
      ? `${res.traLoi}\nEm đã chuyển thông tin cho tư vấn viên, bạn sẽ nhắn hỗ trợ anh/chị ngay ạ!`
      : res.traLoi
    const quickReplies = (sau?.hoSoMoi || truoc.cheDo === 'trong-gioi-han') ? [] : (res.quickReplies ?? [])
    const anhBaiId = bai && res.anhBaiId && baiKhopSanPham(bai, res.sanPham) ? res.anhBaiId : null
    return {
      ...res,
      traLoi,
      quickReplies,
      anhBaiId,
      imLang: false,
      lyDoImLang: '',
      cheDo: truoc.cheDo,
      hoSoMoi: Boolean(sau?.hoSoMoi),
    }
  })

  app.post('/api/truyen-thong/dong-bo', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    if (cauHinh.bat_kenh_khach === false) throw new HttpError(403, 'Kênh khách hàng đang tắt')
    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''

    if (cauHinh.che_do !== 'facebook' || !token || !pageId) {
      return {
        cheDo: 'sandbox' as const,
        binhLuanMoi: 0,
        tinNhanMoi: 0,
        khachMoi: 0,
        thongBao: 'Đang chạy ở chế độ Mô phỏng (Sandbox). Dùng nút Giả lập bình luận hoặc Thử chat với bot để kiểm thử tức thì.',
      }
    }

    const [nguon, quyChe, posts, seenRows] = await Promise.all([
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
      gw<BaiTruyenThongRow[]>(svc, '/data/bai_truyen_thong?trang_thai=eq.da-dang&order=dang_luc.desc&limit=20').catch(() => []),
      gw<Array<{ external_id: string | null }>>(svc, '/data/tuong_tac_fb?select=external_id&limit=2000').catch(() => []),
    ])
    const seen = new Set(seenRows.map((r) => r.external_id).filter(Boolean) as string[])
    let binhLuanMoi = 0
    let tinNhanMoi = 0
    let khachMoi = 0

    for (const bai of posts) {
      if (!bai.fb_post_id || bai.fb_post_id.startsWith('sbx_')) continue
      const comments = await layBinhLuanMoi(bai.fb_post_id, pageId, token, fetchFn).catch((err) => {
        req.log.warn({ err, fbPostId: bai.fb_post_id }, 'truyen-thong: sync comments failed')
        return []
      })
      const sanPham = gopSanPham(bai, nguon.items)
      for (const c of comments) {
        if (seen.has(c.id)) continue
        seen.add(c.id)
        if (bai.bot_hoat_dong === false) {
          await gw(svc, '/data/tuong_tac_fb', {
            method: 'POST',
            body: {
              bai_id: bai.id,
              external_id: c.id,
              loai: 'binh-luan',
              chieu: 'vao',
              che_do: 'facebook',
              sender_id: c.fromId,
              sender_name: c.fromName,
              noi_dung: c.message,
              phan_hoi: null,
              kiem_soat_ok: true,
              canh_bao: [],
              da_xu_ly: false,
            },
          }).catch(() => null)
          binhLuanMoi++
          continue
        }
        const cmtHolder = await nguoiGiu(gw as unknown as GwFn, svc, c.fromId, { log: req.log })
        await xuLyBinhLuan(
          {
            bai,
            cauHinh,
            sanPham,
            quyChe,
            commentId: c.id,
            senderId: c.fromId,
            senderName: c.fromName,
            message: c.message,
            cheDo: 'facebook',
            token,
            pageId,
            nguoiGiu: cmtHolder.nguoiGiu,
            coHoSoMo: cmtHolder.coHoSoMo,
          },
          { gw, svc, chat: chatFn, env, fetchFn, log: req.log },
        )
        binhLuanMoi++
      }
    }

    const messages = await layHoiThoaiMessenger(pageId, token, fetchFn).catch((err) => {
      req.log.warn({ err }, 'truyen-thong: sync messenger conversations failed')
      return []
    })
    const latestPost = posts[0] ?? null
    const allSanPham = gopSanPham(latestPost, nguon.items)
    const nowMs = Date.now()
    for (const m of messages) {
      if (seen.has(m.id)) continue
      const ts = Date.parse(m.createdTime)
      if (Number.isFinite(ts) && nowMs - ts > 23 * 3600_000) continue
      seen.add(m.id)
      const truoc = await truocBot(kenhKhachDeps, {
        senderId: m.senderId,
        tinNhan: m.message,
        cheDo: 'facebook',
        hoTen: m.senderName,
        messageId: m.id,
        baiId: latestPost?.id ?? null,
        token,
        pageId,
        svc,
        cauHinh,
      })
      if (truoc.xuLy === 'im-lang') {
        if (truoc.traLoi && laSenderThat(m.senderId)) {
          await guiTinMessenger(pageId, m.senderId, truoc.traLoi, token, fetchFn).catch((err) => {
            req.log.warn({ err, senderId: m.senderId }, 'truyen-thong: send sync special reply failed')
          })
        }
        tinNhanMoi++
        continue
      }
      const res = await xuLyTinNhanKhach(
        {
          bai: latestPost,
          cauHinh,
          sanPham: allSanPham,
          quyChe,
          messageId: m.id,
          senderId: m.senderId,
          senderName: m.senderName,
          message: m.message,
          nguonKenh: 'messenger',
          cheDo: 'facebook',
          coHoSoMo: truoc.cheDo === 'trong-gioi-han',
        },
        { gw, svc, chat: chatFn, env, fetchFn, log: req.log },
      )
      if (!res.daXuLyTruocDo) {
        const sau = await sauBot(kenhKhachDeps, {
          senderId: m.senderId,
          hoTen: res.hoTen || m.senderName,
          tinNhan: m.message,
          traLoi: res.traLoi,
          sdt: res.sdt,
          sanPham: res.sanPham,
          chiNhanh: res.chiNhanh,
          baiId: latestPost?.id ?? null,
          biChan: res.kiemSoat.loi.length > 0,
          lyDoChan: res.kiemSoat.loi[0]?.lyDo ?? '',
          nguonKenh: 'messenger',
          tuLichDayDu: truoc.tuLichDayDu,
          svc,
          cauHinh,
          sanPhamCatalog: allSanPham,
        }).catch((err) => {
          req.log.warn({ err, senderId: m.senderId }, 'truyen-thong: sync after-bot hook failed')
          return null
        })
        const replyText = sau?.hoSoMoi && !/chuyển tư vấn viên|tiếp nhận/i.test(res.traLoi)
          ? `${res.traLoi}\nEm đã chuyển thông tin cho tư vấn viên, bạn sẽ nhắn hỗ trợ anh/chị ngay ạ!`
          : res.traLoi
        const qr = (sau?.hoSoMoi || truoc.cheDo === 'trong-gioi-han') ? [] : res.quickReplies
        if (laSenderThat(m.senderId)) {
          await guiTinMessenger(pageId, m.senderId, replyText, token, fetchFn, {
            quickReplies: cauHinh.bat_quick_replies !== false && qr?.length ? qr : undefined,
          }).catch((err) => {
            req.log.warn({ err, senderId: m.senderId }, 'truyen-thong: send messenger reply failed')
          })
        }
        if (sau?.hoSoMoi) khachMoi++
      }
      tinNhanMoi++
    }

    return {
      cheDo: 'facebook' as const,
      binhLuanMoi,
      tinNhanMoi,
      khachMoi,
      thongBao: `Đã đồng bộ ${binhLuanMoi} bình luận mới, ${tinNhanMoi} tin nhắn mới và mở ${khachMoi} hồ sơ khách hàng.`,
    }
  })

  type WebhookPayload = {
    entry?: Array<{
      id?: string
      changes?: Array<{
        field?: string
        value?: {
          item?: string
          verb?: string
          post_id?: string
          comment_id?: string
          message?: string
          from?: { id?: string; name?: string }
        }
      }>
      messaging?: Array<{
        sender?: { id?: string }
        recipient?: { id?: string }
        message?: { mid?: string; text?: string; is_echo?: boolean; app_id?: number | string; quick_reply?: { payload?: string } }
        postback?: { mid?: string; title?: string; payload?: string }
        optin?: { type?: string; payload?: string; notification_messages_token?: string }
      }>
    }>
  }

  async function guiPosterNeuBat(
    bai: BaiTruyenThongRow | null,
    cauHinh: TruyenThongCauHinh,
    pageId: string,
    senderId: string,
    token: string,
    log: FastifyRequest['log'],
  ): Promise<void> {
    if (cauHinh.bat_gui_anh_bot === false || !bai?.poster_key) return
    try {
      const resp = await getFile(bai.poster_key)
      if (!resp.ok) return
      const buf = Buffer.from(await resp.arrayBuffer())
      if (buf.length > 100) {
        await guiAnhMessenger(pageId, senderId, buf, token, fetchFn)
      }
    } catch (err) {
      log.warn({ err, senderId, posterKey: bai.poster_key }, 'truyen-thong: messenger poster attachment failed')
    }
  }

  async function processWebhookPayload(payload: WebhookPayload, log: FastifyRequest['log']): Promise<void> {
    const entries = Array.isArray(payload.entry) ? payload.entry : []
    if (!entries.length) return
    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    if (cauHinh.bat_kenh_khach === false) return
    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''
    const [nguon, quyChe] = await Promise.all([
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])

    for (const entry of entries) {
      for (const ch of entry.changes ?? []) {
        const val = ch.value
        if (ch.field !== 'feed' || val?.item !== 'comment' || val?.verb !== 'add') continue
        const commentId = String(val.comment_id ?? '').trim()
        const message = String(val.message ?? '').trim()
        const fromId = String(val.from?.id ?? '').trim()
        if (!commentId || !message || (pageId && fromId === pageId)) continue
        const postId = String(val.post_id ?? '').trim()
        let posts = postId
          ? await gw<BaiTruyenThongRow[]>(svc, `/data/bai_truyen_thong?fb_post_id=eq.${enc(postId)}&limit=1`).catch(() => [])
          : []
        if (!posts.length) {
          posts = await gw<BaiTruyenThongRow[]>(
            svc,
            '/data/bai_truyen_thong?trang_thai=eq.da-dang&order=dang_luc.desc&limit=1',
          ).catch(() => [])
        }
        const bai = posts[0] ?? null
        if (bai && bai.bot_hoat_dong === false) {
          // Per-post Bot Kill Switch is active: record incoming comment for human review without auto-replying
          await gw(svc, '/data/tuong_tac_fb', {
            method: 'POST',
            body: {
              bai_id: bai.id,
              external_id: commentId,
              loai: 'binh-luan',
              chieu: 'vao',
              che_do: cauHinh.che_do,
              sender_id: fromId || `fb_${commentId}`,
              sender_name: String(val.from?.name ?? 'Khách Facebook'),
              noi_dung: message,
              phan_hoi: null,
              kiem_soat_ok: true,
              canh_bao: [],
              da_xu_ly: false,
            },
          }).catch(() => null)
          continue
        }
        const cmtSenderId = fromId || `fb_${commentId}`
        const cmtHolder = await nguoiGiu(gw as unknown as GwFn, svc, cmtSenderId, { log })
        await xuLyBinhLuan(
          {
            bai,
            cauHinh,
            sanPham: gopSanPham(bai, nguon.items),
            quyChe,
            commentId,
            senderId: cmtSenderId,
            senderName: String(val.from?.name ?? 'Khách Facebook'),
            message,
            cheDo: cauHinh.che_do,
            token,
            pageId,
            nguoiGiu: cmtHolder.nguoiGiu,
            coHoSoMo: cmtHolder.coHoSoMo,
          },
          { gw, svc, chat: chatFn, env, fetchFn, log },
        )
      }

      for (const ev of entry.messaging ?? []) {
        const senderId = String(ev.sender?.id ?? '').trim()
        const cheDoKenh = cauHinh.che_do

        // Customer accepted the promotional follow-up opt-in: keep Facebook's token for later sends.
        if (ev.optin?.notification_messages_token && senderId) {
          await damBaoHoiThoai(kenhKhachDeps.gw, svc, { senderId, cheDo: cheDoKenh })
          await capNhatHoiThoai(kenhKhachDeps.gw, svc, senderId, {
            dong_y_uu_dai: true,
            tu_choi_cham_soc: false,
            uu_dai_token: ev.optin.notification_messages_token.slice(0, 500),
          })
          continue
        }

        // Echo of a message sent by the Page: a staff reply typed in the Facebook app pauses auto-reply for 30 min (no case).
        if (ev.message?.is_echo) {
          const customerId = String(ev.recipient?.id ?? '').trim()
          const echoText = String(ev.message.text ?? '').trim()
          if (customerId && echoText && laTinNhanVienTuAppFb({ mid: ev.message.mid, app_id: ev.message.app_id }, env.FB_APP_ID)) {
            await nhanTuAppFb(kenhKhachDeps, customerId, { text: echoText, mid: ev.message.mid, cheDo: cheDoKenh, svc })
              .catch((err) => log.warn({ err }, 'truyen-thong: staff echo handling failed'))
          }
          continue
        }

        const rawText = String(ev.message?.text ?? ev.postback?.title ?? ev.postback?.payload ?? '').trim()
        const qrPayload = ev.message?.quick_reply?.payload ?? ev.postback?.payload
        const msgId = ev.message?.mid ?? ev.postback?.mid ?? (ev.postback?.payload ? `pb_${senderId}_${Date.now()}` : undefined)
        if (!senderId || !rawText || (pageId && senderId === pageId)) continue

        const liveFb = cauHinh.che_do === 'facebook' && Boolean(token && pageId)
        const latestForHook = await gw<BaiTruyenThongRow[]>(
          svc,
          '/data/bai_truyen_thong?trang_thai=eq.da-dang&order=dang_luc.desc&limit=1',
        ).catch(() => [])
        const truoc = await truocBot(kenhKhachDeps, {
          senderId,
          tinNhan: rawText,
          cheDo: cheDoKenh,
          hoTen: 'Khách Messenger',
          payload: qrPayload,
          messageId: msgId,
          baiId: latestForHook[0]?.id ?? null,
          token,
          pageId,
          svc,
          cauHinh,
        }).catch((err) => {
          log.warn({ err, senderId }, 'truyen-thong: before-bot hook failed, failing closed')
          return { xuLy: 'im-lang' as const, cheDo: 'im-lang' as const, traLoi: undefined, tuLichDayDu: false }
        })
        if (truoc.xuLy === 'im-lang') {
          if (truoc.traLoi && liveFb && laSenderThat(senderId)) {
            await guiTinMessenger(pageId, senderId, truoc.traLoi, token, fetchFn).catch((err) => {
              log.warn({ err, senderId }, 'truyen-thong: webhook special reply failed')
            })
          }
          continue
        }

        if (liveFb && cauHinh.bat_typing !== false && laSenderThat(senderId)) {
          void guiTrangThaiDangGo(pageId, senderId, 'mark_seen', token, fetchFn)
          void guiTrangThaiDangGo(pageId, senderId, 'typing_on', token, fetchFn)
        }
        try {
          const bai = latestForHook[0] ?? null
          const sanPhamList = gopSanPham(bai, nguon.items)
          const res = await xuLyTinNhanKhach(
            {
              bai,
              cauHinh,
              sanPham: sanPhamList,
              quyChe,
              messageId: msgId,
              senderId,
              senderName: 'Khách Messenger',
              message: rawText,
              payload: qrPayload,
              nguonKenh: 'messenger',
              cheDo: cauHinh.che_do,
              coHoSoMo: truoc.cheDo === 'trong-gioi-han',
            },
            { gw, svc, chat: chatFn, env, fetchFn, log },
          )
          if (!res.daXuLyTruocDo) {
            const sau = await sauBot(kenhKhachDeps, {
              senderId,
              hoTen: res.hoTen || 'Khách Messenger',
              tinNhan: rawText,
              traLoi: res.traLoi,
              sdt: res.sdt,
              sanPham: res.sanPham,
              chiNhanh: res.chiNhanh,
              baiId: bai?.id ?? null,
              biChan: res.kiemSoat.loi.length > 0,
              lyDoChan: res.kiemSoat.loi[0]?.lyDo ?? '',
              nguonKenh: 'messenger',
              tuLichDayDu: truoc.tuLichDayDu,
              svc,
              cauHinh,
              sanPhamCatalog: sanPhamList,
            }).catch((err) => {
              log.warn({ err }, 'truyen-thong: after-bot hook failed')
              return null
            })
            const replyText = sau?.hoSoMoi && !/chuyển tư vấn viên|tiếp nhận/i.test(res.traLoi)
              ? `${res.traLoi}\nEm đã chuyển thông tin cho tư vấn viên, bạn sẽ nhắn hỗ trợ anh/chị ngay ạ!`
              : res.traLoi
            const qr = (sau?.hoSoMoi || truoc.cheDo === 'trong-gioi-han') ? [] : res.quickReplies
            if (liveFb && laSenderThat(senderId)) {
              await guiTinMessenger(pageId, senderId, replyText, token, fetchFn, {
                quickReplies: cauHinh.bat_quick_replies !== false && qr?.length ? qr : undefined,
              }).catch((err) => {
                log.warn({ err, senderId }, 'truyen-thong: webhook messenger reply failed')
              })
              if (res.anhBaiId && bai && baiKhopSanPham(bai, res.sanPham)) {
                await guiPosterNeuBat(bai, cauHinh, pageId, senderId, token, log)
              }
            }
          }
        } finally {
          if (liveFb && cauHinh.bat_typing !== false && laSenderThat(senderId)) {
            void guiTrangThaiDangGo(pageId, senderId, 'typing_off', token, fetchFn)
          }
        }
      }
    }
  }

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
      const svc = await bffToken()
      const cauHinh = await docCauHinh(gw, svc, env)
      if (cauHinh.bat_kenh_khach === false) {
        req.log.info({ ignored: 'kenh-khach-tat' }, 'facebook webhook ignored while module is disabled')
        return { ok: true, ignored: 'kenh-khach-tat' }
      }
      const payload = (req.body ?? {}) as WebhookPayload
      const entryCount = Array.isArray(payload.entry) ? payload.entry.length : 0
      req.log.info({ entryCount }, 'facebook webhook verified')
      if (entryCount > 0) {
        void processWebhookPayload(payload, req.log).catch((err) => {
          req.log.error({ err }, 'facebook webhook processing failed')
        })
      }
      return { ok: true, received: entryCount }
    })
  })
}
