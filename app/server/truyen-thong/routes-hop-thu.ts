// SPDX-License-Identifier: Apache-2.0
// Staff inbox (one holder per customer), manager dispatch board, takeover notifications and the nurture worker.
import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import type { GwFn } from './nguon-tri-thuc.ts'
import { docCauHinh, docQuyCheTruyenThong, docSanPhamTuEkg } from './nguon-tri-thuc.ts'
import { kiemSoatNoiDung, xayMauAnToan } from './kiem-soat.ts'
import { callGeminiText } from './ai-media.ts'
import { guiTinMessenger, guiTinUuDaiDaDongY, guiYeuCauNhanUuDai } from './facebook.ts'
import { chonSanPhamPhuHop } from './luong-khach.ts'
import {
  canGapNguoi,
  capNhatHoiThoai,
  chuyenNguoiGiu,
  damBaoHoiThoai,
  demDangGiu,
  docHoiThoai,
  docSanSang,
  dongBoTamDung,
  giaoChoNguoi,
  hetHanGiu,
  laDongYUuDai,
  laQuanLy,
  laTuChoiChamSoc,
  nhanKhach,
  quyenGuiTin,
  traVeTuDong,
} from './tiep-quan.ts'
import {
  NUT_UU_DAI,
  damBaoLichChamSoc,
  dungLichChamSoc,
  quyetDinhBuoc,
  tamDungLichChamSoc,
} from './cham-soc.ts'
import type {
  BaiTruyenThongRow,
  ChamSocBuocRow,
  HoiThoaiRow,
  KhachTuKenhRow,
  QuickReplyOption,
  SanPhamTriThuc,
  TruyenThongCauHinh,
  TuongTacFbRow,
} from './types.ts'

const enc = encodeURIComponent
const SENDER_RE = /^[A-Za-z0-9._:-]{1,120}$/
const CHO_QUA_LAU_MS = 3 * 60_000

type Log = Pick<FastifyBaseLogger, 'warn' | 'error' | 'info'>

export type HopThuDeps = {
  gw: GwFn
  bffToken: () => Promise<string>
  env: NodeJS.ProcessEnv
  fetchFn: typeof fetch
  log: Log
}

// A real Messenger PSID is numeric; sandbox/thử chat ids (sandbox_, sbx_, manual_, thu-…) never reach Graph API.
const laSenderThat = (senderId: string): boolean => /^\d{5,32}$/.test(senderId)

function assertSender(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!SENDER_RE.test(s)) throw new HttpError(400, 'Mã khách không hợp lệ')
  return s
}

async function ghiTuongTac(gw: GwFn, svc: string, row: Partial<TuongTacFbRow>): Promise<void> {
  await gw(svc, '/data/tuong_tac_fb', {
    method: 'POST',
    body: {
      bai_id: row.bai_id ?? null,
      external_id: row.external_id ?? null,
      loai: row.loai ?? 'messenger',
      chieu: row.chieu ?? 'ra',
      che_do: row.che_do ?? 'sandbox',
      sender_id: row.sender_id,
      sender_name: row.sender_name ?? '',
      noi_dung: row.noi_dung ?? '',
      phan_hoi: row.phan_hoi ?? null,
      kiem_soat_ok: row.kiem_soat_ok ?? true,
      canh_bao: row.canh_bao ?? [],
      da_xu_ly: row.da_xu_ly ?? true,
    },
  }).catch(() => null)
}

// ---------------- Hooks used by the Messenger webhook and the sandbox chat ----------------

export type TruocBotKetQua =
  | { xuLy: 'bot' }
  | { xuLy: 'im-lang'; lyDo: string }
  | { xuLy: 'tra-loi'; traLoi: string; quickReplies?: QuickReplyOption[] }

export async function xuLyTruocBot(
  deps: HopThuDeps,
  svc: string,
  input: {
    senderId: string
    senderName: string
    text: string
    payload?: string
    messageId?: string
    bai: BaiTruyenThongRow | null
    cauHinh: TruyenThongCauHinh
    cheDo: 'sandbox' | 'facebook'
    token?: string
    pageId?: string
  },
): Promise<TruocBotKetQua> {
  const { gw } = deps
  const ht = await damBaoHoiThoai(gw, svc, {
    senderId: input.senderId,
    hoTen: input.senderName,
    baiId: input.bai?.id ?? null,
    cheDo: input.cheDo,
  })
  const nowIso = new Date().toISOString()
  await capNhatHoiThoai(gw, svc, input.senderId, {
    khach_nhan_cuoi: nowIso,
    ...(ht && !ht.ho_ten && input.senderName ? { ho_ten: input.senderName.slice(0, 80) } : {}),
  })

  const logIn = (daXuLy: boolean, phanHoi: string | null = null) => ghiTuongTac(gw, svc, {
    bai_id: input.bai?.id ?? null,
    external_id: input.messageId ?? null,
    chieu: 'vao',
    che_do: input.cheDo,
    sender_id: input.senderId,
    sender_name: input.senderName,
    noi_dung: input.text,
    phan_hoi: phanHoi,
    da_xu_ly: daXuLy,
  })
  const logOut = (text: string, name: string) => ghiTuongTac(gw, svc, {
    bai_id: input.bai?.id ?? null,
    external_id: input.messageId ? `reply_${input.messageId}` : null,
    chieu: 'ra',
    che_do: input.cheDo,
    sender_id: input.senderId,
    sender_name: name,
    noi_dung: text,
  })

  if (laTuChoiChamSoc(input.text, input.payload)) {
    await capNhatHoiThoai(gw, svc, input.senderId, { tu_choi_cham_soc: true, dong_y_uu_dai: false })
    await dungLichChamSoc(gw, svc, input.senderId, 'Khách yêu cầu dừng nhận tin')
    const traLoi = 'Dạ em đã dừng gửi tin chăm sóc cho anh/chị. Khi cần tư vấn, anh/chị cứ nhắn lại là có người hỗ trợ ngay ạ!'
    await logIn(true, traLoi)
    await logOut(traLoi, 'Trả lời tự động')
    return { xuLy: 'tra-loi', traLoi }
  }

  if (laDongYUuDai(input.text, input.payload)) {
    await capNhatHoiThoai(gw, svc, input.senderId, { dong_y_uu_dai: true, tu_choi_cham_soc: false })
    if (input.cheDo === 'facebook' && input.token && input.pageId && laSenderThat(input.senderId)) {
      await guiYeuCauNhanUuDai(input.pageId, input.senderId, `Ưu đãi & lịch khai giảng từ ${input.cauHinh.page_name || 'trang'}`, input.token, deps.fetchFn)
        .catch((err) => deps.log.warn({ err: (err as Error).message }, 'truyen-thong: opt-in template failed'))
    }
    const traLoi = 'Dạ em đã ghi nhận! Em sẽ báo anh/chị khi có lịch khai giảng hoặc ưu đãi mới. Anh/chị nhắn "dừng" bất cứ lúc nào để ngừng nhận tin ạ.'
    await logIn(true, traLoi)
    await logOut(traLoi, 'Trả lời tự động')
    return { xuLy: 'tra-loi', traLoi }
  }

  if (ht && (ht.trang_thai === 'nhan-vien' || ht.trang_thai === 'cho-nguoi')) {
    await logIn(false)
    return { xuLy: 'im-lang', lyDo: ht.nguoi_giu ? `${ht.nguoi_giu} đang giữ cuộc trò chuyện` : 'Đang chờ nhân viên nhận' }
  }

  // The customer engaged again: pending follow-ups are no longer needed (a new schedule starts after the reply).
  await dungLichChamSoc(gw, svc, input.senderId, 'Khách đã nhắn lại')

  const lyDo = canGapNguoi(input.text)
  if (lyDo) {
    const { nguoiGiu } = await giaoChoNguoi(gw, svc, input.cauHinh, input.senderId, lyDo, { chiNhanh: ht?.chi_nhanh })
    const traLoi = nguoiGiu
      ? 'Dạ em đã chuyển anh/chị cho bạn tư vấn, bạn sẽ nhắn ngay trong ít phút nữa ạ!'
      : 'Dạ em đã báo đội tư vấn, sẽ có người nhắn anh/chị ngay khi rảnh tay ạ!'
    await logIn(true, traLoi)
    await logOut(traLoi, 'Trả lời tự động')
    return { xuLy: 'tra-loi', traLoi }
  }

  return { xuLy: 'bot' }
}

export async function xuLySauBot(
  deps: HopThuDeps,
  svc: string,
  input: {
    senderId: string
    cauHinh: TruyenThongCauHinh
    sanPham: readonly SanPhamTriThuc[]
    bai: BaiTruyenThongRow | null
    res: {
      lead: KhachTuKenhRow | null
      daTaoMoiLead: boolean
      boNho?: { sanPham: string; chiNhanh: string; hoTen: string; sdt: string }
    }
  },
): Promise<void> {
  const { gw } = deps
  const nho = input.res.boNho
  await capNhatHoiThoai(gw, svc, input.senderId, {
    ...(nho?.hoTen ? { ho_ten: nho.hoTen.slice(0, 80) } : {}),
    ...(nho?.sanPham ? { san_pham: nho.sanPham.slice(0, 200) } : {}),
    ...(nho?.chiNhanh ? { chi_nhanh: nho.chiNhanh.slice(0, 80) } : {}),
    ...(input.bai?.id ? { bai_id: input.bai.id } : {}),
  })
  if (input.res.lead && input.res.daTaoMoiLead) {
    await giaoChoNguoi(gw, svc, input.cauHinh, input.senderId, 'Khách để lại SĐT', {
      chiNhanh: input.res.lead.chi_nhanh || nho?.chiNhanh,
      nguoiUuTien: input.res.lead.nguoi_phu_trach,
    })
    return
  }
  if (input.cauHinh.bat_cham_soc === false || nho?.sdt) return
  const ht = await docHoiThoai(gw, svc, input.senderId)
  if (!ht || ht.tu_choi_cham_soc || ht.trang_thai !== 'tu-dong') return
  const sp = chonSanPhamPhuHop(nho?.sanPham || ht.san_pham || '', input.sanPham)[0] ?? null
  await damBaoLichChamSoc(gw, svc, input.senderId, {
    hoTen: ht.ho_ten,
    sp,
    pageName: input.cauHinh.page_name,
  })
}

// Echo of a message the Page sent from the Facebook app / Business Suite (not from this server): a staff takeover.
export async function xuLyNhanVienTuAppFb(
  deps: HopThuDeps,
  svc: string,
  input: { customerId: string; text: string; mid?: string; cheDo: 'sandbox' | 'facebook' },
): Promise<void> {
  const { gw } = deps
  await damBaoHoiThoai(gw, svc, { senderId: input.customerId, cheDo: input.cheDo })
  const ht = await docHoiThoai(gw, svc, input.customerId)
  await capNhatHoiThoai(gw, svc, input.customerId, {
    trang_thai: 'nhan-vien',
    nhan_tu_app_fb: true,
    nv_tra_loi_cuoi: new Date().toISOString(),
    ...(ht?.giao_luc ? {} : { giao_luc: new Date().toISOString() }),
  })
  await dongBoTamDung(gw, svc, input.customerId, true)
  await ghiTuongTac(gw, svc, {
    external_id: input.mid ? `echo_${input.mid}` : null,
    chieu: 'ra',
    che_do: input.cheDo,
    sender_id: input.customerId,
    sender_name: ht?.nguoi_giu ? `${ht.nguoi_giu} (Nhân viên · app Facebook)` : 'Nhân viên (app Facebook)',
    noi_dung: input.text,
  })
}

// ---------------- Routes ----------------

type ThreadItem = {
  senderId: string
  hoTen: string
  trangThai: HoiThoaiRow['trang_thai']
  nguoiGiu: string
  lyDoCho: string
  giaoLuc: string | null
  choQuaLau: boolean
  nhanTuAppFb: boolean
  xinNhanBoi: string
  sanPham: string
  chiNhanh: string
  tinCuoi: string
  tinCuoiLuc: string | null
  chieuCuoi: 'vao' | 'ra' | null
  lichTiepTheo: { tieuDe: string; guiLuc: string } | null
  viecCanLam: number
  coLichChamSoc: boolean
}

async function docDanhSachHoiThoai(gw: GwFn, svc: string): Promise<ThreadItem[]> {
  const recent = await gw(
    svc,
    '/data/tuong_tac_fb?loai=eq.messenger&order=tao_luc.desc&limit=800&select=sender_id,sender_name,noi_dung,chieu,tao_luc,bai_id,che_do',
  ).catch(() => []) as Array<Pick<TuongTacFbRow, 'sender_id' | 'sender_name' | 'noi_dung' | 'chieu' | 'tao_luc' | 'bai_id' | 'che_do'>>
  const last = new Map<string, (typeof recent)[number]>()
  const firstName = new Map<string, string>()
  for (const r of Array.isArray(recent) ? recent : []) {
    if (!r.sender_id || r.sender_id.startsWith('manual_')) continue
    if (!last.has(r.sender_id)) last.set(r.sender_id, r)
    if (r.chieu === 'vao' && r.sender_name && !firstName.has(r.sender_id)) firstName.set(r.sender_id, r.sender_name)
  }

  let rows = await gw(svc, '/data/hoi_thoai?order=cap_nhat_luc.desc&limit=300').catch(() => []) as HoiThoaiRow[]
  rows = Array.isArray(rows) ? rows : []
  const known = new Set(rows.map((r) => r.sender_id))
  const missing = [...last.keys()].filter((s) => !known.has(s)).slice(0, 100)
  if (missing.length) {
    await gw(svc, '/data/hoi_thoai', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates',
      body: missing.map((s) => ({
        sender_id: s,
        ho_ten: (firstName.get(s) ?? '').slice(0, 80),
        bai_id: last.get(s)?.bai_id ?? null,
        che_do: last.get(s)?.che_do === 'facebook' ? 'facebook' : 'sandbox',
      })),
    }).catch(() => null)
    rows = await gw(svc, '/data/hoi_thoai?order=cap_nhat_luc.desc&limit=300').catch(() => rows) as HoiThoaiRow[]
  }

  const steps = await gw(
    svc,
    '/data/cham_soc_buoc?trang_thai=in.(cho,tam-dung,viec)&order=gui_luc.asc&limit=1000&select=sender_id,tieu_de,gui_luc,trang_thai',
  ).catch(() => []) as Array<Pick<ChamSocBuocRow, 'sender_id' | 'tieu_de' | 'gui_luc' | 'trang_thai'>>
  const nextStep = new Map<string, { tieuDe: string; guiLuc: string }>()
  const tasks = new Map<string, number>()
  const hasPlan = new Set<string>()
  for (const s of Array.isArray(steps) ? steps : []) {
    if (s.trang_thai === 'viec') tasks.set(s.sender_id, (tasks.get(s.sender_id) ?? 0) + 1)
    else {
      hasPlan.add(s.sender_id)
      if (s.trang_thai === 'cho' && !nextStep.has(s.sender_id)) nextStep.set(s.sender_id, { tieuDe: s.tieu_de, guiLuc: s.gui_luc })
    }
  }

  const now = Date.now()
  return rows.map((r) => {
    const m = last.get(r.sender_id)
    const giao = Date.parse(r.giao_luc ?? '')
    return {
      senderId: r.sender_id,
      hoTen: r.ho_ten || firstName.get(r.sender_id) || 'Khách Messenger',
      trangThai: r.trang_thai,
      nguoiGiu: r.nguoi_giu,
      lyDoCho: r.ly_do_cho,
      giaoLuc: r.giao_luc,
      choQuaLau: r.trang_thai === 'cho-nguoi' && Number.isFinite(giao) && now - giao > CHO_QUA_LAU_MS,
      nhanTuAppFb: r.nhan_tu_app_fb,
      xinNhanBoi: r.xin_nhan_boi,
      sanPham: r.san_pham,
      chiNhanh: r.chi_nhanh,
      tinCuoi: String(m?.noi_dung ?? '').slice(0, 160),
      tinCuoiLuc: m?.tao_luc ?? r.cap_nhat_luc,
      chieuCuoi: (m?.chieu as 'vao' | 'ra' | undefined) ?? null,
      lichTiepTheo: nextStep.get(r.sender_id) ?? null,
      viecCanLam: tasks.get(r.sender_id) ?? 0,
      coLichChamSoc: hasPlan.has(r.sender_id),
    }
  }).sort((a, b) => Date.parse(b.tinCuoiLuc ?? '') - Date.parse(a.tinCuoiLuc ?? ''))
}

export function hopThuRoutes(app: FastifyInstance, deps: HopThuDeps): void {
  const { gw, bffToken, env, fetchFn } = deps

  const loadCtx = async (svc: string) => {
    const cauHinh = await docCauHinh(gw, svc, env)
    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''
    return { cauHinh, token, pageId, live: cauHinh.che_do === 'facebook' && Boolean(token && pageId) }
  }

  const tenNguoi = (req: FastifyRequest) => req.user.name || req.user.username

  app.get('/api/truyen-thong/hop-thu', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const [cauHinh, items, sanSang] = await Promise.all([docCauHinh(gw, svc, env), docDanhSachHoiThoai(gw, svc), docSanSang(gw, svc)])
    return {
      toi: req.user.username,
      laQuanLy: laQuanLy(req.user.roles),
      sanSang: sanSang.has(req.user.username),
      gioiHan: cauHinh.gioi_han_khach ?? 5,
      phutTuTraVe: cauHinh.phut_tu_tra_ve ?? 30,
      dangGiuCuaToi: items.filter((i) => i.nguoiGiu === req.user.username && (i.trangThai === 'nhan-vien' || i.trangThai === 'cho-nguoi')).length,
      items,
    }
  })

  app.get('/api/truyen-thong/hop-thu/:senderId', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const [ht, messages, leads, lich] = await Promise.all([
      docHoiThoai(gw, svc, senderId),
      gw(svc, `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&loai=eq.messenger&order=tao_luc.asc&limit=300`).catch(() => []) as Promise<TuongTacFbRow[]>,
      gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=lan_tuong_tac_cuoi.desc&limit=1`).catch(() => []) as Promise<KhachTuKenhRow[]>,
      gw(svc, `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&order=buoc.asc,tao_luc.desc&limit=30`).catch(() => []) as Promise<ChamSocBuocRow[]>,
    ])
    if (!ht) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện')
    const seen = new Set<number>()
    const lichGon = (Array.isArray(lich) ? lich : []).filter((s) => (seen.has(s.buoc) ? false : (seen.add(s.buoc), true)))
    return {
      hoiThoai: ht,
      messages: Array.isArray(messages) ? messages : [],
      khach: Array.isArray(leads) ? leads[0] ?? null : null,
      lich: lichGon,
      quyen: quyenGuiTin(ht, req.user.username),
      laQuanLy: laQuanLy(req.user.roles),
    }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/nhan', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    await damBaoHoiThoai(gw, svc, { senderId })
    const row = await nhanKhach(gw, svc, senderId, req.user.username)
    if (!row) {
      const cur = await docHoiThoai(gw, svc, senderId)
      throw new HttpError(409, cur?.nguoi_giu ? `${cur.nguoi_giu} vừa nhận khách này` : 'Không nhận được khách này lúc này')
    }
    return { hoiThoai: row }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/gui', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const noiDung = String((req.body as { noiDung?: unknown } | null)?.noiDung ?? '').trim()
    if (!noiDung || noiDung.length > 1000) throw new HttpError(400, 'Vui lòng nhập tin nhắn (1–1000 ký tự)')
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    const quyen = quyenGuiTin(ht, req.user.username)
    if (!quyen.duocGui) throw new HttpError(403, quyen.lyDo)
    const { live, token, pageId } = await loadCtx(svc)
    let daGuiFb = false
    if (live && laSenderThat(senderId)) {
      await guiTinMessenger(pageId, senderId, noiDung, token, fetchFn)
      daGuiFb = true
    }
    await ghiTuongTac(gw, svc, {
      bai_id: ht?.bai_id ?? null,
      external_id: `nv_${req.user.username}_${Date.now()}`,
      chieu: 'ra',
      che_do: live ? 'facebook' : 'sandbox',
      sender_id: senderId,
      sender_name: `${tenNguoi(req)} (Nhân viên)`,
      noi_dung: noiDung,
    })
    const [row] = await capNhatHoiThoai(gw, svc, senderId, {
      nv_tra_loi_cuoi: new Date().toISOString(),
      ...(ht?.trang_thai === 'cho-nguoi' ? { trang_thai: 'nhan-vien' as const } : {}),
    })
    return { ok: true, daGuiFb, hoiThoai: row ?? ht }
  })

  const giuHoacQuanLy = (ht: HoiThoaiRow | null, req: FastifyRequest): void => {
    if (!ht) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện')
    if (ht.nguoi_giu !== req.user.username && !laQuanLy(req.user.roles)) {
      throw new HttpError(403, 'Chỉ người đang giữ khách hoặc Trưởng phòng mới làm được thao tác này')
    }
  }

  app.post('/api/truyen-thong/hop-thu/:senderId/tra-ve', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    if (ht?.nguoi_giu) giuHoacQuanLy(ht, req)
    return { hoiThoai: await traVeTuDong(gw, svc, senderId) }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/chuyen', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const toUser = String((req.body as { toUser?: unknown } | null)?.toUser ?? '').trim().slice(0, 80)
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    giuHoacQuanLy(ht, req)
    if (!toUser) return { hoiThoai: await traVeTuDong(gw, svc, senderId) }
    return { hoiThoai: await chuyenNguoiGiu(gw, svc, senderId, toUser) }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/xin-nhan', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    if (!ht?.nguoi_giu || ht.nguoi_giu === req.user.username) throw new HttpError(400, 'Khách này không do người khác giữ')
    const [row] = await capNhatHoiThoai(gw, svc, senderId, { xin_nhan_boi: req.user.username })
    return { hoiThoai: row ?? ht }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/xin-nhan/tra-loi', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const dongY = (req.body as { dongY?: unknown } | null)?.dongY === true
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    if (!ht || ht.nguoi_giu !== req.user.username) throw new HttpError(403, 'Chỉ người đang giữ khách mới trả lời đề nghị này')
    if (!ht.xin_nhan_boi) throw new HttpError(400, 'Không có đề nghị nhận lại nào')
    if (!dongY) {
      const [row] = await capNhatHoiThoai(gw, svc, senderId, { xin_nhan_boi: '' })
      return { hoiThoai: row ?? ht }
    }
    const [row] = await capNhatHoiThoai(gw, svc, senderId, {
      trang_thai: 'nhan-vien',
      nguoi_giu: ht.xin_nhan_boi,
      xin_nhan_boi: '',
      giao_luc: new Date().toISOString(),
    })
    await dongBoTamDung(gw, svc, senderId, true, ht.xin_nhan_boi)
    return { hoiThoai: row ?? ht }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/chot', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    if (ht?.nguoi_giu) giuHoacQuanLy(ht, req)
    const [row] = await capNhatHoiThoai(gw, svc, senderId, {
      trang_thai: 'da-chot',
      nguoi_giu: ht?.nguoi_giu || req.user.username,
      xin_nhan_boi: '',
    })
    await dungLichChamSoc(gw, svc, senderId, 'Khách đã chốt')
    await gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}`, {
      method: 'PATCH',
      body: { giai_doan: 'da-chot', lan_tuong_tac_cuoi: new Date().toISOString() },
    }).catch(() => null)
    await dongBoTamDung(gw, svc, senderId, false)
    return { hoiThoai: row ?? ht }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/cham-soc', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const hanhDong = String((req.body as { hanhDong?: unknown } | null)?.hanhDong ?? '')
    const svc = await bffToken()
    const ht = await docHoiThoai(gw, svc, senderId)
    if (!ht) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện')
    if (hanhDong === 'tam-dung' || hanhDong === 'tiep-tuc') {
      await tamDungLichChamSoc(gw, svc, senderId, hanhDong === 'tam-dung')
    } else if (hanhDong === 'dung') {
      await dungLichChamSoc(gw, svc, senderId, `Dừng bởi ${req.user.username}`)
    } else if (hanhDong === 'tao') {
      const { cauHinh } = await loadCtx(svc)
      const nguon = await docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug)
      const sp = chonSanPhamPhuHop(ht.san_pham, nguon.items)[0] ?? null
      await capNhatHoiThoai(gw, svc, senderId, { tu_choi_cham_soc: false })
      await damBaoLichChamSoc(gw, svc, senderId, { hoTen: ht.ho_ten, sp, pageName: cauHinh.page_name, nguoiPhuTrach: ht.nguoi_giu })
    } else {
      throw new HttpError(400, 'Thao tác không hợp lệ')
    }
    const lich = await gw(svc, `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&order=buoc.asc,tao_luc.desc&limit=30`).catch(() => [])
    return { lich }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/viec/:id/xong', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const id = String((req.params as { id?: string }).id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Mã việc không hợp lệ')
    const ketQua = String((req.body as { ketQua?: unknown } | null)?.ketQua ?? 'Đã liên hệ').trim().slice(0, 200)
    const svc = await bffToken()
    await gw(svc, `/data/cham_soc_buoc?id=eq.${enc(id)}&sender_id=eq.${enc(senderId)}&trang_thai=eq.viec`, {
      method: 'PATCH',
      body: { trang_thai: 'da-gui', ket_qua: `${ketQua} · ${req.user.username}`, xu_ly_luc: new Date().toISOString() },
    })
    return { ok: true }
  })

  app.post('/api/truyen-thong/hop-thu/:senderId/goi-y', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh } = await loadCtx(svc)
    const [ht, turns, nguon, quyChe] = await Promise.all([
      docHoiThoai(gw, svc, senderId),
      gw(svc, `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&loai=eq.messenger&order=tao_luc.desc&limit=12`).catch(() => []) as Promise<TuongTacFbRow[]>,
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    const history = [...(Array.isArray(turns) ? turns : [])].reverse()
    const lastIn = [...history].reverse().find((t) => t.chieu === 'vao')?.noi_dung ?? ''
    const matched = chonSanPhamPhuHop(`${lastIn} ${ht?.san_pham ?? ''}`, nguon.items)
    let goiY = xayMauAnToan(matched, cauHinh)
    if (env.GEMINI_API_KEY?.trim()) {
      const sys = [
        `Bạn soạn NHÁP câu trả lời Messenger cho nhân viên tư vấn của ${cauHinh.page_name || 'trung tâm'}. Nhân viên sẽ đọc lại rồi mới gửi.`,
        'Chỉ dùng đúng giá, ưu đãi, chi nhánh, hotline trong dữ liệu dưới đây; không bịa số; 1–3 câu, lịch sự, xưng "em", gọi khách "anh/chị".',
        `Từ cấm: ${cauHinh.tu_cam.join(', ') || 'Không'}`,
        ...matched.map((sp) => `- ${sp.ten} | Giá: ${sp.giaHienThi || 'Liên hệ'} | Ưu đãi: ${sp.uuDai || 'Không'} | Chi nhánh: ${sp.chiNhanh || '-'} | Hotline: ${sp.hotline || '-'}`),
      ].join('\n')
      const usr = `Đoạn chat gần đây:\n${history.map((t) => `${t.chieu === 'vao' ? 'Khách' : 'Trang'}: ${t.noi_dung.slice(0, 240)}`).join('\n')}\n\nViết câu trả lời tiếp theo cho khách.`
      try {
        const text = await callGeminiText(sys, usr, { env, fetch: fetchFn, temperature: 0.4, timeoutMs: 15_000 })
        if (text) {
          const check = kiemSoatNoiDung(text, { sanPham: nguon.items, tuCam: cauHinh.tu_cam, quyCheTexts: quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`) })
          if (check.trangThai === 'hop-le') goiY = text.trim()
        }
      } catch { /* keep safe template */ }
    }
    return { goiY }
  })

  app.get('/api/truyen-thong/truc', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const sanSang = await docSanSang(gw, svc)
    return { sanSang: sanSang.has(req.user.username) }
  })

  app.put('/api/truyen-thong/truc', async (req: FastifyRequest) => {
    const sanSang = (req.body as { sanSang?: unknown } | null)?.sanSang === true
    const svc = await bffToken()
    await gw(svc, '/data/tu_van_vien', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: { username: req.user.username, san_sang: sanSang, cap_nhat_luc: new Date().toISOString() },
    })
    let daChiaLai = 0
    if (!sanSang) {
      const mine = await gw(
        svc,
        `/data/hoi_thoai?nguoi_giu=eq.${enc(req.user.username)}&trang_thai=in.(cho-nguoi,nhan-vien)&select=sender_id,chi_nhanh`,
      ).catch(() => []) as Array<Pick<HoiThoaiRow, 'sender_id' | 'chi_nhanh'>>
      const { cauHinh } = await loadCtx(svc)
      for (const r of Array.isArray(mine) ? mine : []) {
        await capNhatHoiThoai(gw, svc, r.sender_id, { nguoi_giu: '' })
        await giaoChoNguoi(gw, svc, cauHinh, r.sender_id, `${req.user.username} tạm nghỉ, chia lại khách`, {
          chiNhanh: r.chi_nhanh,
          nguoiUuTien: '__none__',
        })
        daChiaLai++
      }
    }
    return { sanSang, daChiaLai }
  })

  app.get('/api/truyen-thong/dieu-phoi', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const [cauHinh, items, sanSang, dangGiu, chotHomNay] = await Promise.all([
      docCauHinh(gw, svc, env),
      docDanhSachHoiThoai(gw, svc),
      docSanSang(gw, svc),
      demDangGiu(gw, svc),
      gw(svc, `/data/hoi_thoai?trang_thai=eq.da-chot&cap_nhat_luc=gte.${enc(new Date(Date.now() - 86_400_000).toISOString())}&select=sender_id`).catch(() => []) as Promise<unknown[]>,
    ])
    const ownerOfPlan = new Map<string, string>()
    const leads = await gw(svc, '/data/khach_tu_kenh?nguoi_phu_trach=neq.&order=lan_tuong_tac_cuoi.desc&limit=500&select=sender_id,nguoi_phu_trach').catch(() => []) as Array<Pick<KhachTuKenhRow, 'sender_id' | 'nguoi_phu_trach'>>
    for (const l of Array.isArray(leads) ? leads : []) if (!ownerOfPlan.has(l.sender_id)) ownerOfPlan.set(l.sender_id, l.nguoi_phu_trach ?? '')

    const roster = (cauHinh.danh_sach_tu_van ?? []).map((r) => ({ username: r.username, ten: r.ten || '', chiNhanh: r.chiNhanh || '' }))
    const names = new Set(roster.map((r) => r.username))
    for (const i of items) if (i.nguoiGiu && !names.has(i.nguoiGiu)) { names.add(i.nguoiGiu); roster.push({ username: i.nguoiGiu, ten: '', chiNhanh: '' }) }

    const laneOf = (i: ThreadItem): string => {
      if (i.trangThai === 'cho-nguoi' || i.trangThai === 'nhan-vien' || i.trangThai === 'da-chot') return i.nguoiGiu
      return ownerOfPlan.get(i.senderId) ?? ''
    }
    const col = (i: ThreadItem): 'cho' | 'giu' | 'cham-soc' | 'chot' | null => {
      if (i.trangThai === 'cho-nguoi') return 'cho'
      if (i.trangThai === 'nhan-vien') return 'giu'
      if (i.trangThai === 'da-chot') return 'chot'
      if (i.coLichChamSoc || i.viecCanLam) return 'cham-soc'
      return null
    }
    const lanes = [{ username: '', ten: 'Chưa giao', chiNhanh: '', sanSang: false, dangGiu: 0 }, ...roster.map((r) => ({
      ...r,
      sanSang: sanSang.has(r.username),
      dangGiu: dangGiu.get(r.username) ?? 0,
    }))].map((lane) => {
      const cards = { cho: [] as ThreadItem[], giu: [] as ThreadItem[], 'cham-soc': [] as ThreadItem[], chot: [] as ThreadItem[] }
      for (const i of items) {
        const c = col(i)
        if (!c || laneOf(i) !== lane.username) continue
        if (lane.username === '' && c !== 'cho') continue
        cards[c].push(i)
      }
      return { ...lane, cards }
    }).filter((l) => l.username !== '' || l.cards.cho.length)

    return {
      laQuanLy: laQuanLy(req.user.roles),
      toi: req.user.username,
      gioiHan: cauHinh.gioi_han_khach ?? 5,
      kpi: {
        dangChat: items.filter((i) => Date.now() - Date.parse(i.tinCuoiLuc ?? '') < 86_400_000).length,
        tuDong: items.filter((i) => i.trangThai === 'tu-dong').length,
        choChuaNhan: items.filter((i) => i.trangThai === 'cho-nguoi' && !i.nguoiGiu).length,
        dangChamSoc: items.filter((i) => i.coLichChamSoc).length,
        daChotHomNay: Array.isArray(chotHomNay) ? chotHomNay.length : 0,
      },
      lanes,
    }
  })

  app.post('/api/truyen-thong/dieu-phoi/chuyen', async (req: FastifyRequest) => {
    if (!laQuanLy(req.user.roles)) throw new HttpError(403, 'Chỉ Trưởng phòng mới được chuyển khách giữa các nhân viên')
    const body = (req.body ?? {}) as { senderId?: unknown; toUser?: unknown }
    const senderId = assertSender(body.senderId)
    const toUser = String(body.toUser ?? '').trim().slice(0, 80)
    const svc = await bffToken()
    if (!toUser) return { hoiThoai: await traVeTuDong(gw, svc, senderId) }
    return { hoiThoai: await chuyenNguoiGiu(gw, svc, senderId, toUser) }
  })

  app.get('/api/truyen-thong/thong-bao', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const me = req.user.username
    const manager = laQuanLy(req.user.roles)
    const rows = await gw(
      svc,
      '/data/hoi_thoai?or=(trang_thai.eq.cho-nguoi,xin_nhan_boi.neq.)&order=giao_luc.asc.nullslast&limit=100',
    ).catch(() => []) as HoiThoaiRow[]
    const now = Date.now()
    const out: Array<{ id: string; loai: 'duoc-giao' | 'xin-nhan' | 'cho-lau' | 'chua-giao'; senderId: string; hoTen: string; moTa: string; luc: string | null }> = []
    for (const r of Array.isArray(rows) ? rows : []) {
      const ten = r.ho_ten || 'Khách Messenger'
      const waited = now - (Date.parse(r.giao_luc ?? '') || now)
      if (r.trang_thai === 'cho-nguoi' && r.nguoi_giu === me) {
        out.push({ id: `giao_${r.sender_id}_${r.giao_luc}`, loai: 'duoc-giao', senderId: r.sender_id, hoTen: ten, moTa: r.ly_do_cho || 'Khách cần người tư vấn', luc: r.giao_luc })
      }
      if (r.xin_nhan_boi && r.nguoi_giu === me) {
        out.push({ id: `xin_${r.sender_id}_${r.xin_nhan_boi}`, loai: 'xin-nhan', senderId: r.sender_id, hoTen: ten, moTa: `${r.xin_nhan_boi} xin nhận lại khách này`, luc: r.cap_nhat_luc })
      }
      if (manager && r.trang_thai === 'cho-nguoi' && waited > CHO_QUA_LAU_MS) {
        out.push({
          id: `lau_${r.sender_id}_${r.giao_luc}`,
          loai: r.nguoi_giu ? 'cho-lau' : 'chua-giao',
          senderId: r.sender_id,
          hoTen: ten,
          moTa: r.nguoi_giu ? `Đã giao ${r.nguoi_giu} hơn 3 phút chưa trả lời` : 'Khách chờ chưa ai nhận',
          luc: r.giao_luc,
        })
      }
    }
    return { items: out }
  })

  // ---------------- Background worker: hand back silent holders & run due nurture steps ----------------
  let running = false
  const tick = async (): Promise<void> => {
    if (running) return
    running = true
    try {
      const svc = await bffToken()
      const { cauHinh, live, token, pageId } = await loadCtx(svc)

      const held = await gw(svc, '/data/hoi_thoai?trang_thai=eq.nhan-vien&nguoi_giu=neq.&limit=200').catch(() => []) as HoiThoaiRow[]
      for (const h of Array.isArray(held) ? held : []) {
        if (hetHanGiu(h, cauHinh.phut_tu_tra_ve ?? 30)) await traVeTuDong(gw, svc, h.sender_id)
      }

      const due = await gw(
        svc,
        `/data/cham_soc_buoc?trang_thai=eq.cho&gui_luc=lte.${enc(new Date().toISOString())}&order=gui_luc.asc&limit=20`,
      ).catch(() => []) as ChamSocBuocRow[]
      for (const step of Array.isArray(due) ? due : []) {
        const [ht, leads] = await Promise.all([
          docHoiThoai(gw, svc, step.sender_id),
          gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(step.sender_id)}&sdt=neq.&limit=1&select=sdt,nguoi_phu_trach`).catch(() => []) as Promise<Array<Pick<KhachTuKenhRow, 'sdt' | 'nguoi_phu_trach'>>>,
        ])
        const lead = Array.isArray(leads) ? leads[0] : undefined
        const d = quyetDinhBuoc(step, ht, Boolean(lead?.sdt))
        const mark = (patch: Partial<ChamSocBuocRow>) => gw(svc, `/data/cham_soc_buoc?id=eq.${enc(step.id)}`, {
          method: 'PATCH',
          body: { ...patch, xu_ly_luc: new Date().toISOString() },
        }).catch(() => null)
        if (d.hanhDong === 'hoan') {
          await gw(svc, `/data/cham_soc_buoc?id=eq.${enc(step.id)}`, {
            method: 'PATCH',
            body: { gui_luc: new Date(Date.now() + 3_600_000).toISOString() },
          }).catch(() => null)
          continue
        }
        if (d.hanhDong === 'bo-qua') { await mark({ trang_thai: 'bo-qua', ket_qua: d.lyDo }); continue }
        if (d.hanhDong === 'viec') {
          await mark({ trang_thai: 'viec', ket_qua: d.lyDo, nguoi_phu_trach: ht?.nguoi_giu || lead?.nguoi_phu_trach || step.nguoi_phu_trach })
          continue
        }
        try {
          const real = live && laSenderThat(step.sender_id)
          if (real && d.kenh === 'trong-24h') {
            await guiTinMessenger(pageId, step.sender_id, step.noi_dung, token, fetchFn, {
              quickReplies: step.buoc === 2 && cauHinh.bat_quick_replies !== false ? NUT_UU_DAI : undefined,
            })
          } else if (real && d.kenh === 'uu-dai-da-dong-y') {
            if (!ht?.uu_dai_token) {
              await mark(lead?.sdt
                ? { trang_thai: 'viec', ket_qua: 'Facebook chưa cấp mã đồng ý nhận tin → gọi điện / Zalo', nguoi_phu_trach: lead.nguoi_phu_trach }
                : { trang_thai: 'bo-qua', ket_qua: 'Facebook chưa cấp mã đồng ý nhận tin' })
              continue
            }
            await guiTinUuDaiDaDongY(pageId, ht.uu_dai_token, step.noi_dung, token, fetchFn)
          }
          await ghiTuongTac(gw, svc, {
            bai_id: ht?.bai_id ?? null,
            external_id: `cs_${step.id}`,
            chieu: 'ra',
            che_do: real ? 'facebook' : 'sandbox',
            sender_id: step.sender_id,
            sender_name: 'Chăm sóc tự động',
            noi_dung: step.noi_dung,
          })
          await mark({ trang_thai: 'da-gui', ket_qua: d.kenh === 'trong-24h' ? 'Đã gửi trong 24 giờ' : 'Đã gửi tin ưu đãi (khách đã đồng ý)' })
        } catch (err) {
          await mark({ trang_thai: 'loi', ket_qua: String((err as Error).message).replace(/access_token=[^&\s]+/gi, 'access_token=***').slice(0, 200) })
        }
      }
    } catch (err) {
      deps.log.warn({ err: (err as Error).message }, 'truyen-thong: takeover/nurture tick failed')
    } finally {
      running = false
    }
  }

  if (env.TRUYEN_THONG_WORKER !== 'off') {
    const timer = setInterval(() => { void tick() }, 60_000)
    timer.unref?.()
    app.addHook('onClose', async () => { clearInterval(timer) })
  }
  app.decorate('chamSocTick', tick)
}
