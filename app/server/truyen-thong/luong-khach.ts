// SPDX-License-Identifier: Apache-2.0
// EKG-grounded Facebook comment & Messenger chatbot + automatic Flowable lead creation with 24h dedupe.
import type { FastifyBaseLogger } from 'fastify'
import type { AiLogger, ChatFn } from '../ai/types.ts'
import type { GwFn } from './nguon-tri-thuc.ts'
import { kiemSoatNoiDung, tachSoDienThoai, xayMauAnToan } from './kiem-soat.ts'
import { callGeminiText } from './ai-media.ts'
import { anToanTraLoiCongKhai, nhanTinRiengTuComment, traLoiCongKhai } from './facebook.ts'
import type {
  BaiTruyenThongRow,
  CheDoKenh,
  GiaiDoanKhach,
  KhachTuKenhRow,
  KiemSoatResult,
  QuickReplyOption,
  QuyCheDieu,
  SanPhamTriThuc,
  TruyenThongCauHinh,
  TuongTacFbRow,
} from './types.ts'

const enc = encodeURIComponent

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

export type StartRequestFn = (
  svc: string,
  username: string,
  processId: string,
  values: unknown,
  log: FastifyBaseLogger,
) => Promise<{ process_instance_id: string }>

export type ThongTinKhach = {
  sdt: string | null
  hoTen: string | null
  chiNhanh: string | null
}

const NAME_STOP_RE = /\s*(?:,|;|\.|sđt|sdt|số điện thoại|so dien thoai|muốn|muon|cần|can|hỏi|hoi|đăng ký|dang ky|quan tâm|quan tam|chi nhánh|chi nhanh|cơ sở|co so|ở|tại|\d).*$/iu
const BRANCH_TAIL_RE = /\s*(?:ạ|nhé|nhe|nha|với|voi|giúp|giup|mình|minh|em|anh|chị|chi)\s*$/iu

export function trichThongTinKhach(text: string): ThongTinKhach {
  const phones = tachSoDienThoai(text)
  const personal = phones.find((p) => /^0\d{9,10}$/.test(p))
  const sdt = personal ?? phones[0] ?? null

  let hoTen: string | null = null
  const nameMatch = /(?:mình|em|anh|chị|tôi|tên(?:\s+(?:mình|em|tôi))?)\s+(?:là|tên(?:\s+là)?)\s+([^\n,.;!?]{2,50})/iu.exec(text)
    ?? /(?:họ\s*(?:và\s*)?tên|tên)\s*[:\-]\s*([^\n,.;!?]{2,50})/iu.exec(text)
  if (nameMatch?.[1]) {
    const cleaned = nameMatch[1].replace(NAME_STOP_RE, '').trim()
    if (cleaned.length >= 2 && cleaned.split(/\s+/).length <= 5) {
      hoTen = cleaned
    }
  } else if (sdt) {
    // Support guided quick-fill pattern: "Nguyễn Minh Anh - 0912345678 - Quận 1"
    const dashParts = text.split(/\s*[-–|]\s*/).map((p) => p.trim()).filter(Boolean)
    if (dashParts.length >= 2 && !/\d/.test(dashParts[0]) && dashParts[0].length >= 2 && dashParts[0].split(/\s+/).length <= 5) {
      hoTen = dashParts[0]
    }
  }

  let chiNhanh: string | null = null
  const branchMatch = /(?:chi nhánh|cơ sở|khu vực)\s*[:\-]?\s*([^\n,;!?]{2,45})/iu.exec(text)
  if (branchMatch?.[1]) {
    const cleaned = branchMatch[1].replace(BRANCH_TAIL_RE, '').replace(/\.+$/, '').trim()
    if (cleaned.length >= 2) chiNhanh = cleaned
  } else if (sdt) {
    const dashParts = text.split(/\s*[-–|]\s*/).map((p) => p.trim()).filter(Boolean)
    if (dashParts.length >= 3 && !/\d{8,}/.test(dashParts[2])) {
      chiNhanh = dashParts[2].replace(BRANCH_TAIL_RE, '').slice(0, 45)
    }
  }

  return { sdt, hoTen, chiNhanh }
}

export type BoNhoHoiThoai = {
  lichSuText: string
  sanPhamNho: string
  chiNhanhNho: string
  hoTenNho: string
  sdtNho: string
  giaiDoanNho: GiaiDoanKhach | ''
  soLuot: number
}

export async function docBoNhoKhach(
  gw: GwFn,
  svc: string,
  senderId: string,
  limit = 8,
): Promise<BoNhoHoiThoai> {
  if (!senderId || limit <= 0) {
    return { lichSuText: '', sanPhamNho: '', chiNhanhNho: '', hoTenNho: '', sdtNho: '', giaiDoanNho: '', soLuot: 0 }
  }
  const [turns, leads] = await Promise.all([
    gw(svc, `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&order=tao_luc.desc&limit=${Math.min(20, limit)}`).catch(() => []) as Promise<TuongTacFbRow[]>,
    gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=lan_tuong_tac_cuoi.desc,tao_luc.desc&limit=1`).catch(() => []) as Promise<KhachTuKenhRow[]>,
  ])
  const ordered = [...(Array.isArray(turns) ? turns : [])].reverse()
  const lines = ordered.map((row) => {
    const role = row.chieu === 'vao' ? 'Khách' : 'Bot'
    return `${role}: ${String(row.noi_dung ?? '').replace(/\s+/g, ' ').trim().slice(0, 220)}`
  })
  const latest = Array.isArray(leads) ? leads[0] : undefined
  return {
    lichSuText: lines.join('\n'),
    sanPhamNho: latest?.san_pham || '',
    chiNhanhNho: latest?.chi_nhanh || '',
    hoTenNho: latest?.ho_ten || '',
    sdtNho: latest?.sdt || '',
    giaiDoanNho: (latest?.giai_doan as GiaiDoanKhach | undefined) || '',
    soLuot: ordered.length,
  }
}

export function xayQuickReplies(opts: {
  matched: readonly SanPhamTriThuc[]
  allSanPham: readonly SanPhamTriThuc[]
  hasPhone: boolean
  isRegisterIntent?: boolean
}): QuickReplyOption[] {
  const main = opts.matched[0] ?? opts.allSanPham[0]
  if (opts.isRegisterIntent && !opts.hasPhone) {
    const branches = Array.from(new Set(opts.allSanPham.map((s) => s.chiNhanh).filter(Boolean))).slice(0, 2)
    return [
      ...branches.map((b, i) => ({
        title: b.slice(0, 20),
        payload: `QR_BRANCH_${i}`,
        prompt: `Mình quan tâm chi nhánh ${b}${main ? ` cho ${main.ten}` : ''}, để lại thông tin đăng ký thế nào ạ?`,
      })),
      {
        title: 'Điền mẫu đăng ký',
        payload: 'QR_FILL_FORM',
        prompt: `Nguyễn Minh Anh - 0912345678${main?.chiNhanh ? ` - ${main.chiNhanh}` : ''}`,
      },
      { title: 'Xem lại ưu đãi', payload: 'QR_UU_DAI', prompt: `Cho mình xem lại ưu đãi của ${main?.ten || 'khóa học'}` },
    ].slice(0, 4)
  }

  if (opts.hasPhone) {
    return [
      { title: 'Xem lịch khai giảng', payload: 'QR_LICH', prompt: `Lịch khai giảng sắp tới của ${main?.ten || 'trung tâm'} thế nào ạ?` },
      { title: 'Ưu đãi đăng ký nhóm', payload: 'QR_UU_DAI', prompt: `Có ưu đãi thêm khi đăng ký nhóm không ạ?` },
      { title: 'Xem chương trình khác', payload: 'QR_DANH_MUC', prompt: 'Cho mình xem thêm các khóa học / gói dịch vụ khác' },
    ]
  }

  if (main) {
    const list: QuickReplyOption[] = [
      {
        title: 'Đăng ký giữ chỗ',
        payload: 'QR_DANG_KY',
        prompt: `Mình muốn đăng ký giữ chỗ ${main.ten}`,
      },
      {
        title: 'Học phí & ưu đãi',
        payload: 'QR_UU_DAI',
        prompt: `Cho mình biết học phí và ưu đãi của ${main.ten}`,
      },
      {
        title: 'Lịch & chi nhánh',
        payload: 'QR_LICH',
        prompt: `Cho mình xem lịch học và chi nhánh của ${main.ten}`,
      },
    ]
    const other = opts.allSanPham.find((s) => s.id !== main.id)
    if (other) {
      list.push({
        title: other.ten.slice(0, 20),
        payload: `QR_SP_${other.id}`,
        prompt: `Tư vấn giúp mình về ${other.ten}`,
      })
    }
    return list.slice(0, 4)
  }

  return opts.allSanPham.slice(0, 3).map((s) => ({
    title: s.ten.slice(0, 20),
    payload: `QR_SP_${s.id}`,
    prompt: `Cho mình hỏi chi tiết và giá của ${s.ten}`,
  }))
}

export async function chonNhanVienTuVan(
  gw: GwFn,
  svc: string,
  cauHinh: TruyenThongCauHinh,
  chiNhanhKhach?: string | null,
): Promise<string> {
  const fallback = cauHinh.nguoi_nhan_mac_dinh || 'nv.kinhdoanh'
  const roster = (cauHinh.danh_sach_tu_van ?? []).filter((x) => x.username?.trim())
  if (!roster.length || cauHinh.che_do_chia_lead === 'mac-dinh') return fallback
  if (roster.length === 1) return roster[0].username

  const foldedBranch = chiNhanhKhach ? fold(chiNhanhKhach) : ''
  const branchMatched = foldedBranch
    ? roster.filter((c) => c.chiNhanh && (fold(c.chiNhanh).includes(foldedBranch) || foldedBranch.includes(fold(c.chiNhanh))))
    : []
  const pool = branchMatched.length ? branchMatched : roster
  if (pool.length === 1) return pool[0].username

  const recentLeads = await gw(
    svc,
    '/data/khach_tu_kenh?nguoi_phu_trach=neq.&order=tao_luc.desc&limit=100',
  ).catch(() => []) as KhachTuKenhRow[]

  if (cauHinh.che_do_chia_lead === 'xoay-vong') {
    const lastOwner = recentLeads?.[0]?.nguoi_phu_trach
    const idx = pool.findIndex((c) => c.username === lastOwner)
    return pool[(idx + 1) % pool.length].username
  }

  // Default: 'can-bang' (least active open leads first)
  const counts = new Map<string, number>()
  for (const c of pool) counts.set(c.username, 0)
  for (const row of recentLeads ?? []) {
    if (!row.nguoi_phu_trach || !counts.has(row.nguoi_phu_trach)) continue
    if (row.giai_doan === 'da-chot' || row.giai_doan === 'ngung') continue
    counts.set(row.nguoi_phu_trach, (counts.get(row.nguoi_phu_trach) ?? 0) + 1)
  }
  return [...pool].sort((a, b) => (counts.get(a.username) ?? 0) - (counts.get(b.username) ?? 0))[0].username
}

export function chonSanPhamPhuHop(text: string, sanPham: readonly SanPhamTriThuc[]): SanPhamTriThuc[] {
  if (!sanPham.length) return []
  const foldedMsg = fold(text)
  const tokens = foldedMsg.split(/[^a-z0-9]+/).filter((w) => w.length >= 2)
  if (!tokens.length) return sanPham.slice(0, 3)

  const scored = sanPham.map((sp, idx) => {
    const hay = fold(`${sp.id} ${sp.ten} ${sp.chiNhanh} ${sp.moTa}`)
    let score = 0
    if (sp.ten && foldedMsg.includes(fold(sp.ten))) score += 10
    if (sp.id && foldedMsg.includes(fold(sp.id))) score += 8
    for (const tok of tokens) {
      if (hay.includes(tok)) score += tok.length >= 4 ? 2 : 1
    }
    return { sp, score, idx }
  })

  const matched = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.idx - b.idx)
  if (matched.length) return matched.slice(0, 3).map((x) => x.sp)
  return sanPham.slice(0, 3)
}

function buildCatalogContext(sanPham: readonly SanPhamTriThuc[], quyChe: readonly QuyCheDieu[]): string {
  const spLines = sanPham.map((sp) =>
    `- [${sp.id}] ${sp.ten} | Giá: ${sp.giaHienThi || 'Liên hệ'} | Ưu đãi: ${sp.uuDai || 'Không'} | Chi nhánh: ${sp.chiNhanh || '-'} | Hotline: ${sp.hotline || '-'} | Mô tả: ${sp.moTa || '-'}`,
  )
  const qcLines = quyChe.map((q) => `- ${q.ref}${q.tieuDe ? ` (${q.tieuDe})` : ''}: ${q.noiDung}`)
  return [
    'DỮ LIỆU CHÍNH THỨC TỪ EKG:',
    ...(spLines.length ? spLines : ['(Chưa có danh mục riêng)']),
    ...(qcLines.length ? ['', 'QUY CHẾ TRUYỀN THÔNG:', ...qcLines] : []),
  ].join('\n')
}

export type XuLyBinhLuanInput = {
  bai?: BaiTruyenThongRow | null
  cauHinh: TruyenThongCauHinh
  sanPham: readonly SanPhamTriThuc[]
  quyChe: readonly QuyCheDieu[]
  commentId: string
  senderId: string
  senderName: string
  message: string
  cheDo?: CheDoKenh
  token?: string
  pageId?: string
}

export type XuLyBinhLuanDeps = {
  gw: GwFn
  svc: string
  chat?: ChatFn
  env?: NodeJS.ProcessEnv
  fetchFn?: typeof fetch
  log?: AiLogger
}

export type XuLyBinhLuanResult = {
  traLoiCongKhai: string
  tinRieng: string
  kiemSoatOk: boolean
  kiemSoat: KiemSoatResult
  daXuLyTruocDo?: boolean
}

export async function xuLyBinhLuan(
  input: XuLyBinhLuanInput,
  deps: XuLyBinhLuanDeps,
): Promise<XuLyBinhLuanResult> {
  const cheDo: CheDoKenh = input.cheDo ?? input.cauHinh.che_do
  const quyCheTexts = input.quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
  const traLoiCongKhaiText = anToanTraLoiCongKhai(input.cauHinh.mau_tra_loi_cong_khai)
  const matched = chonSanPhamPhuHop(input.message, input.sanPham)

  if (input.commentId) {
    const existing = await deps.gw(
      deps.svc,
      `/data/tuong_tac_fb?external_id=eq.${enc(input.commentId)}&limit=1`,
    ).catch(() => []) as TuongTacFbRow[]
    if (existing?.[0]) {
      return {
        traLoiCongKhai: existing[0].phan_hoi || traLoiCongKhaiText,
        tinRieng: xayMauAnToan(matched, input.cauHinh),
        kiemSoatOk: existing[0].kiem_soat_ok,
        kiemSoat: { trangThai: existing[0].kiem_soat_ok ? 'hop-le' : 'chan', loi: existing[0].canh_bao ?? [] },
        daXuLyTruocDo: true,
      }
    }
  }

  let draftPrivate = xayMauAnToan(matched, input.cauHinh)
  const privSystem = [
    `Bạn là chuyên viên tư vấn khách hàng của ${input.cauHinh.page_name || 'thương hiệu'} qua tin nhắn riêng Messenger.`,
    'CHỈ sử dụng đúng giá tiền, ưu đãi, chi nhánh, hotline từ DỮ LIỆU CHÍNH THỨC bên dưới. Tuyệt đối không bịa số, không dùng từ cấm, KHÔNG gọi tên thương hiệu là "EKG".',
    `Giọng văn: ${input.cauHinh.giong_van}`,
    `Từ cấm: ${input.cauHinh.tu_cam.join(', ') || 'Không'}`,
    buildCatalogContext(matched, input.quyChe),
  ].join('\n')
  const privUser = `Khách bình luận trên bài viết: "${input.message}". Hãy nhắn tin riêng ngắn gọn (2–4 câu) trả lời đúng thông tin và mời khách để lại SĐT nếu muốn đăng ký.`
  if (deps.env?.GEMINI_API_KEY?.trim()) {
    try {
      const gem = await callGeminiText(privSystem, privUser, { env: deps.env, fetch: deps.fetchFn, temperature: 0.4, timeoutMs: 20_000 })
      if (gem) draftPrivate = gem
    } catch { /* fall back to default chat or safe template */ }
  } else if (deps.chat) {
    try {
      const reply = await deps.chat(
        [{ role: 'system', content: privSystem }, { role: 'user', content: privUser }],
        undefined,
        { feature: 'truyen-thong-comment-reply', log: deps.log, timeoutMs: 20_000 },
      )
      const text = String(reply?.content ?? '').trim()
      if (text) draftPrivate = text
    } catch {
      draftPrivate = xayMauAnToan(matched, input.cauHinh)
    }
  }

  const kiemSoat = kiemSoatNoiDung(draftPrivate, {
    sanPham: input.sanPham,
    tuCam: input.cauHinh.tu_cam,
    quyCheTexts,
  })
  const kiemSoatOk = kiemSoat.trangThai === 'hop-le'
  const tinRieng = kiemSoatOk ? draftPrivate : xayMauAnToan(matched, input.cauHinh)

  if (cheDo === 'facebook' && input.token && input.pageId && input.commentId) {
    await traLoiCongKhai(input.commentId, traLoiCongKhaiText, input.token, deps.fetchFn).catch((err) => {
      deps.log?.warn?.({ err, commentId: input.commentId }, 'truyen-thong: public comment reply failed')
    })
    await nhanTinRiengTuComment(input.pageId, input.commentId, tinRieng, input.token, deps.fetchFn).catch((err) => {
      deps.log?.warn?.({ err, commentId: input.commentId }, 'truyen-thong: private reply failed')
    })
  }

  await deps.gw(deps.svc, '/data/tuong_tac_fb', {
    method: 'POST',
    body: {
      bai_id: input.bai?.id ?? null,
      external_id: input.commentId || null,
      loai: 'binh-luan',
      chieu: 'vao',
      che_do: cheDo,
      sender_id: input.senderId,
      sender_name: input.senderName,
      noi_dung: input.message,
      phan_hoi: traLoiCongKhaiText,
      kiem_soat_ok: true,
      canh_bao: [],
      da_xu_ly: true,
    },
  }).catch(() => null)

  await deps.gw(deps.svc, '/data/tuong_tac_fb', {
    method: 'POST',
    body: {
      bai_id: input.bai?.id ?? null,
      external_id: input.commentId ? `priv_${input.commentId}` : null,
      loai: 'messenger',
      chieu: 'ra',
      che_do: cheDo,
      sender_id: input.senderId,
      sender_name: input.senderName,
      noi_dung: tinRieng,
      phan_hoi: null,
      kiem_soat_ok: kiemSoatOk,
      canh_bao: kiemSoat.loi,
      da_xu_ly: true,
    },
  }).catch(() => null)

  return { traLoiCongKhai: traLoiCongKhaiText, tinRieng, kiemSoatOk, kiemSoat }
}

export type XuLyTinNhanInput = {
  bai?: BaiTruyenThongRow | null
  cauHinh: TruyenThongCauHinh
  sanPham: readonly SanPhamTriThuc[]
  quyChe: readonly QuyCheDieu[]
  messageId?: string
  senderId: string
  senderName: string
  message: string
  nguonKenh: 'messenger' | 'sandbox-chat'
  cheDo?: CheDoKenh
}

export type XuLyTinNhanDeps = {
  gw: GwFn
  svc: string
  chat?: ChatFn
  env?: NodeJS.ProcessEnv
  fetchFn?: typeof fetch
  startRequest: StartRequestFn
  log?: FastifyBaseLogger | AiLogger
}

export type XuLyTinNhanResult = {
  traLoi: string
  kiemSoat: KiemSoatResult
  lead: KhachTuKenhRow | null
  daTaoMoiLead: boolean
  daXuLyTruocDo?: boolean
  quickReplies?: QuickReplyOption[]
  boNho?: { sanPham: string; chiNhanh: string; hoTen: string; sdt: string; soLuot: number }
  anhBaiId?: string | null
}

const NOOP_LOG = {
  info() {},
  warn() {},
  error() {},
  debug() {},
  fatal() {},
  trace() {},
  silent() {},
  child() { return this },
  level: 'info',
} as unknown as FastifyBaseLogger

export async function xuLyTinNhanKhach(
  input: XuLyTinNhanInput,
  deps: XuLyTinNhanDeps,
): Promise<XuLyTinNhanResult> {
  const cheDo: CheDoKenh = input.cheDo ?? (input.nguonKenh === 'sandbox-chat' ? 'sandbox' : input.cauHinh.che_do)
  const quyCheTexts = input.quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
  const boNho = await docBoNhoKhach(deps.gw, deps.svc, input.senderId, input.cauHinh.so_tin_nho ?? 8)
  const searchQuery = [input.message, boNho.sanPhamNho].filter(Boolean).join(' ')
  const matched = chonSanPhamPhuHop(searchQuery, input.sanPham)

  if (input.messageId && !input.messageId.startsWith('sbx_')) {
    const existing = await deps.gw(
      deps.svc,
      `/data/tuong_tac_fb?external_id=eq.${enc(input.messageId)}&limit=1`,
    ).catch(() => []) as TuongTacFbRow[]
    if (existing?.[0]) {
      return {
        traLoi: existing[0].phan_hoi || xayMauAnToan(matched, input.cauHinh),
        kiemSoat: { trangThai: existing[0].kiem_soat_ok ? 'hop-le' : 'chan', loi: existing[0].canh_bao ?? [] },
        lead: null,
        daTaoMoiLead: false,
        daXuLyTruocDo: true,
      }
    }
  }

  const info = trichThongTinKhach(input.message)
  const isRegisterIntent = /(?:đăng ký|dang ky|giữ chỗ|giu cho|ghi danh|mua gói|mua goi|chốt|chot|đặt lịch|dat lich|tư vấn giúp)/iu.test(input.message)
  const effectiveName = info.hoTen || boNho.hoTenNho || ''
  const effectiveBranch = info.chiNhanh || boNho.chiNhanhNho || matched[0]?.chiNhanh || ''
  const effectiveProduct = matched[0]?.ten || boNho.sanPhamNho || input.bai?.san_pham_snapshot?.[0]?.ten || input.cauHinh.nguon_slug || 'Tư vấn chung'

  let draftReply = xayMauAnToan(matched, input.cauHinh)
  const memoryBlock = boNho.lichSuText
    ? `\nLỊCH SỬ HỘI THOẠI GẦN ĐÂY CỦA KHÁCH NÀY (hãy nhớ ngữ cảnh, không hỏi lặp lại điều khách đã nói):\n${boNho.lichSuText}`
    : ''
  const regGuidance = isRegisterIntent && !info.sdt
    ? '\nKhách đang muốn đăng ký/giữ chỗ nhưng CHƯA để lại số điện thoại: hãy xác nhận ngắn gọn ưu đãi/giá từ dữ liệu chính thức và mời khách gửi 1 dòng theo mẫu "Họ tên - SĐT - Chi nhánh" ngay trong khung chat để giữ suất!'
    : '\nCuối câu trả lời, ưu tiên mời khách bấm nút chọn nhanh hoặc để lại Họ tên + SĐT ngay trong tin nhắn Messenger để chuyên viên hỗ trợ nhanh nhất.'
  const chatSystem = [
    `Bạn là trợ lý tư vấn khách hàng trực tuyến của ${input.cauHinh.page_name || 'thương hiệu'} trên Messenger.`,
    'QUY TẮC BẮT BUỘC:',
    '1. CHỈ được nêu đúng giá tiền, tỷ lệ ưu đãi, chi nhánh, hotline và đường dẫn có trong DỮ LIỆU CHÍNH THỨC bên dưới. Không bao giờ tự bịa số liệu.',
    '2. KHÔNG lặp lại số điện thoại cá nhân của khách trong câu trả lời, KHÔNG gọi thương hiệu là "EKG" và KHÔNG dùng bất kỳ từ cấm nào.',
    '3. Trả lời ngắn gọn (2–4 câu), thân thiện, lịch sự, đúng trọng tâm câu hỏi.',
    `Giọng văn: ${input.cauHinh.giong_van}`,
    `Từ cấm: ${input.cauHinh.tu_cam.join(', ') || 'Không'}`,
    buildCatalogContext(matched, input.quyChe),
    memoryBlock,
    regGuidance,
  ].filter(Boolean).join('\n')
  if (deps.env?.GEMINI_API_KEY?.trim()) {
    try {
      const gem = await callGeminiText(chatSystem, input.message, { env: deps.env, fetch: deps.fetchFn, temperature: 0.45, timeoutMs: 20_000 })
      if (gem) draftReply = gem
    } catch { /* fall back to default chat or safe template */ }
  } else if (deps.chat) {
    try {
      const reply = await deps.chat(
        [{ role: 'system', content: chatSystem }, { role: 'user', content: input.message }],
        undefined,
        { feature: 'truyen-thong-chatbot', log: deps.log, timeoutMs: 20_000 },
      )
      const text = String(reply?.content ?? '').trim()
      if (text) draftReply = text
    } catch {
      draftReply = xayMauAnToan(matched, input.cauHinh)
    }
  }

  const kiemSoat = kiemSoatNoiDung(draftReply, {
    sanPham: input.sanPham,
    tuCam: input.cauHinh.tu_cam,
    quyCheTexts,
  })
  const kiemSoatOk = kiemSoat.trangThai === 'hop-le'
  let traLoi = kiemSoatOk ? draftReply : xayMauAnToan(matched, input.cauHinh)

  const insertedIn = await deps.gw(deps.svc, '/data/tuong_tac_fb', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      bai_id: input.bai?.id ?? null,
      external_id: input.messageId || null,
      loai: 'messenger',
      chieu: 'vao',
      che_do: cheDo,
      sender_id: input.senderId,
      sender_name: input.senderName,
      noi_dung: input.message,
      phan_hoi: traLoi,
      kiem_soat_ok: kiemSoatOk,
      canh_bao: kiemSoat.loi,
      da_xu_ly: true,
    },
  }).catch(() => []) as TuongTacFbRow[]
  const incomingRowId = insertedIn?.[0]?.id ?? null

  let lead: KhachTuKenhRow | null = null
  let daTaoMoiLead = false

  if (info.sdt) {
    const cutoff = new Date(Date.now() - 24 * 3_600_000).toISOString()
    const baiFilter = input.bai?.id ? `&bai_id=eq.${enc(input.bai.id)}` : ''
    const existing = await deps.gw(
      deps.svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(input.senderId)}&sdt=eq.${enc(info.sdt)}${baiFilter}&tao_luc=gte.${enc(cutoff)}&order=tao_luc.desc&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[]

    if (existing?.[0]) {
      lead = existing[0]
      daTaoMoiLead = false
    } else {
      const defs = await deps.gw(
        deps.svc,
        `/workflow/repository/process-definitions?key=${enc(input.cauHinh.quy_trinh_khach)}&latest=true`,
      ).catch(() => ({ data: [] })) as { data?: Array<{ id: string; key: string }> }
      const def = defs?.data?.[0]

      const hoTenKhach = effectiveName || input.senderName || 'Khách từ Facebook'
      const sanPhamTen = effectiveProduct
      const nhuCau = [input.message.trim(), effectiveBranch ? `Chi nhánh: ${effectiveBranch}` : ''].filter(Boolean).join(' · ').slice(0, 500)
      const title = `Khách ${hoTenKhach} (${info.sdt}) - ${sanPhamTen}`.slice(0, 120)
      const nguoiPhuTrach = await chonNhanVienTuVan(deps.gw, deps.svc, input.cauHinh, effectiveBranch)

      let processInstanceId: string | null = null
      if (def) {
        const started = await deps.startRequest(
          deps.svc,
          nguoiPhuTrach,
          def.id,
          {
            title,
            hoTenKhach,
            sdt: info.sdt,
            sanPham: sanPhamTen,
            nhuCau,
            nguonKenh: input.nguonKenh,
            baiId: input.bai?.id ?? '',
            nguoiPhuTrach,
          },
          (deps.log as FastifyBaseLogger) ?? NOOP_LOG,
        )
        processInstanceId = started.process_instance_id
      }

      const nowIso = new Date().toISOString()
      const ghiChuNho = `Quan tâm: ${sanPhamTen}${effectiveBranch ? ` (${effectiveBranch})` : ''}. Tin gần nhất: ${input.message.trim().slice(0, 140)}`
      const [createdLead] = await deps.gw(deps.svc, '/data/khach_tu_kenh', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          bai_id: input.bai?.id ?? null,
          tuong_tac_id: incomingRowId,
          sender_id: input.senderId,
          ho_ten: hoTenKhach,
          sdt: info.sdt,
          san_pham: sanPhamTen,
          nhu_cau: nhuCau,
          che_do: cheDo,
          quy_trinh: input.cauHinh.quy_trinh_khach,
          process_instance_id: processInstanceId,
          giai_doan: 'da-mo-ho-so',
          nguoi_phu_trach: nguoiPhuTrach,
          chi_nhanh: effectiveBranch,
          lan_tuong_tac_cuoi: nowIso,
          ghi_chu_nho: ghiChuNho,
        },
      }).catch(() => []) as KhachTuKenhRow[]

      lead = createdLead ?? {
        id: '',
        bai_id: input.bai?.id ?? null,
        tuong_tac_id: incomingRowId,
        sender_id: input.senderId,
        ho_ten: hoTenKhach,
        sdt: info.sdt,
        san_pham: sanPhamTen,
        nhu_cau: nhuCau,
        che_do: cheDo,
        quy_trinh: input.cauHinh.quy_trinh_khach,
        process_instance_id: processInstanceId,
        giai_doan: 'da-mo-ho-so',
        nguoi_phu_trach: nguoiPhuTrach,
        chi_nhanh: effectiveBranch,
        lan_tuong_tac_cuoi: nowIso,
        ghi_chu_nho: ghiChuNho,
        tao_luc: nowIso,
      }
      daTaoMoiLead = true
      if (!/ghi nhận|tiếp nhận/i.test(traLoi)) {
        traLoi = `${traLoi}\nHệ thống đã tiếp nhận thông tin của bạn và chuyển chuyên viên ${nguoiPhuTrach} liên hệ hỗ trợ ngay!`
      }
    }
  } else if (input.senderId) {
    // Track pre-phone prospect in lead funnel so sales team can follow up without losing interested leads
    const nowIso = new Date().toISOString()
    const nextStage: GiaiDoanKhach = isRegisterIntent ? 'cho-sdt' : 'da-bao-gia'
    const existingProspect = await deps.gw(
      deps.svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(input.senderId)}&order=lan_tuong_tac_cuoi.desc,tao_luc.desc&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[]
    const ghiChuNho = `Quan tâm: ${effectiveProduct}${effectiveBranch ? ` (${effectiveBranch})` : ''}. Hỏi: ${input.message.trim().slice(0, 140)}`
    if (existingProspect?.[0]) {
      const prev = existingProspect[0]
      const keepStage = prev.giai_doan === 'da-mo-ho-so' || prev.giai_doan === 'da-chot'
      await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(prev.id)}`, {
        method: 'PATCH',
        body: {
          san_pham: effectiveProduct || prev.san_pham,
          chi_nhanh: effectiveBranch || prev.chi_nhanh || '',
          giai_doan: keepStage ? prev.giai_doan : nextStage,
          lan_tuong_tac_cuoi: nowIso,
          ghi_chu_nho: ghiChuNho,
        },
      }).catch(() => null)
    } else {
      const assigned = await chonNhanVienTuVan(deps.gw, deps.svc, input.cauHinh, effectiveBranch)
      await deps.gw(deps.svc, '/data/khach_tu_kenh', {
        method: 'POST',
        body: {
          bai_id: input.bai?.id ?? null,
          tuong_tac_id: incomingRowId,
          sender_id: input.senderId,
          ho_ten: effectiveName || input.senderName || 'Khách quan tâm',
          sdt: '',
          san_pham: effectiveProduct,
          nhu_cau: input.message.trim().slice(0, 400),
          che_do: cheDo,
          quy_trinh: '',
          process_instance_id: null,
          giai_doan: nextStage,
          nguoi_phu_trach: assigned,
          chi_nhanh: effectiveBranch,
          lan_tuong_tac_cuoi: nowIso,
          ghi_chu_nho: ghiChuNho,
        },
      }).catch(() => null)
    }
  }

  await deps.gw(deps.svc, '/data/tuong_tac_fb', {
    method: 'POST',
    body: {
      bai_id: input.bai?.id ?? null,
      external_id: input.messageId ? `reply_${input.messageId}` : null,
      loai: 'messenger',
      chieu: 'ra',
      che_do: cheDo,
      sender_id: input.senderId,
      sender_name: input.senderName,
      noi_dung: traLoi,
      phan_hoi: null,
      kiem_soat_ok: kiemSoatOk,
      canh_bao: kiemSoat.loi,
      da_xu_ly: true,
    },
  }).catch(() => null)

  const quickReplies = input.cauHinh.bat_quick_replies !== false
    ? xayQuickReplies({
        matched,
        allSanPham: input.sanPham,
        hasPhone: Boolean(info.sdt || boNho.sdtNho),
        isRegisterIntent,
      })
    : []
  const anhBaiId = input.cauHinh.bat_gui_anh_bot !== false && input.bai?.poster_key ? input.bai.id : null

  return {
    traLoi,
    kiemSoat,
    lead,
    daTaoMoiLead,
    quickReplies,
    boNho: {
      sanPham: effectiveProduct,
      chiNhanh: effectiveBranch,
      hoTen: effectiveName || input.senderName || '',
      sdt: info.sdt || boNho.sdtNho || '',
      soLuot: boNho.soLuot + 2,
    },
    anhBaiId,
  }
}
