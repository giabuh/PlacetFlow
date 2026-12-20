// SPDX-License-Identifier: Apache-2.0
// EKG-grounded Facebook comment & Messenger chatbot + customer prospect persistence (Flowable case opening is handled by sauBot).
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

const GENERIC_PRODUCT_FOLDS = new Set(['tu van chung', 'chua ro'])

const PRODUCT_STOP_WORDS = new Set([
  'anh', 'chi', 'em', 'toi', 'minh', 'ban', 'shop', 'trung', 'tam', 'khoa', 'hoc', 'goi', 'lop',
  'gia', 'phi', 'tu', 'van', 'dang', 'ky', 'uu', 'dai', 'nhanh', 'co', 'so', 'ai', 'khong',
  'cho', 'hoi', 'bao', 'nhieu', 'duoc', 'the', 'nao', 'them', 'xem', 'tiet', 'thong', 'tin',
  'muon', 'can', 'nay', 'kia', 'voi', 'cua', 'nhe', 'nha', 'giup', 'sdt', 'dien', 'thoai',
  'ib', 'inbox', 'gui', 'lich', 'khai', 'giang', 'chuong', 'trinh', 'dich', 'vu', 'khac',
])

export function gopSanPhamQuanTam(cu: string, moi: string): string {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const raw of [cu, moi]) {
    for (const seg of String(raw ?? '').split(',')) {
      const clean = seg.trim()
      if (!clean) continue
      const key = fold(clean)
      if (!key || GENERIC_PRODUCT_FOLDS.has(key) || seen.has(key)) continue
      seen.add(key)
      parts.push(clean)
    }
  }
  if (!parts.length) return ''
  let out = ''
  for (const p of parts) {
    const candidate = out ? `${out}, ${p}` : p
    if (candidate.length <= 240) {
      out = candidate
    } else if (!out) {
      out = p.slice(0, 240)
      break
    } else {
      break
    }
  }
  return out
}

function laSanPhamThat(name: string, nguonSlug?: string): boolean {
  const f = fold(name)
  if (!f || GENERIC_PRODUCT_FOLDS.has(f)) return false
  if (nguonSlug && f === fold(nguonSlug)) return false
  return true
}

function tachDanhSachSanPhamLuu(raw: string, nguonSlug?: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const seg of String(raw ?? '').split(',')) {
    const clean = seg.trim()
    if (!clean || !laSanPhamThat(clean, nguonSlug)) continue
    const key = fold(clean)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

function timSanPhamTrongTin(text: string, sanPham: readonly SanPhamTriThuc[]): SanPhamTriThuc[] {
  if (!sanPham.length) return []
  const foldedMsg = fold(text)
  const rawTokens = foldedMsg.split(/[^a-z0-9]+/).filter((w) => w.length >= 2)
  if (!rawTokens.length) return []
  const hasLowercase = /[a-zà-ỹ]/u.test(text)
  const explicitAiAcronym = (hasLowercase && /\bAI\b/.test(text))
    || /(?:khóa|khoa|lớp|lop|học|hoc|web|fullstack|trợ lý|tro ly)\s+ai\b/iu.test(text)

  const scored = sanPham.map((sp, idx) => {
    const foldedName = fold(sp.ten)
    const foldedId = fold(sp.id)
    const nameTokens = new Set(foldedName.split(/[^a-z0-9]+/).filter((w) => w.length >= 2))
    let score = 0
    if (foldedName && foldedMsg.includes(foldedName)) score += 10
    if (foldedId && foldedMsg.includes(foldedId)) score += 8
    for (const tok of rawTokens) {
      if (!nameTokens.has(tok)) continue
      if (tok === 'ai') {
        if (explicitAiAcronym) score += 2
        continue
      }
      if (PRODUCT_STOP_WORDS.has(tok)) continue
      if (tok.length >= 4) score += 3
      else if (tok.length === 3) score += 2
    }
    return { sp, score, idx }
  })

  return scored
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, 3)
    .map((x) => x.sp)
}

function timChiNhanhTrongTin(text: string, sanPham: readonly SanPhamTriThuc[]): string {
  const foldedMsg = fold(text)
  if (!foldedMsg) return ''
  const branches = Array.from(new Set(sanPham.map((s) => s.chiNhanh.trim()).filter(Boolean)))
  for (const branch of branches) {
    const fb = fold(branch)
    if (fb && foldedMsg.includes(fb)) return branch
    const short = fb.replace(/\s*(?:tp\.?\s*hcm|ho chi minh|tphcm)\s*$/i, '').trim()
    if (short && short.length >= 4 && foldedMsg.includes(short)) return branch
  }
  return ''
}

function distinctBranchesForProduct(
  productName: string,
  allSanPham: readonly SanPhamTriThuc[],
  baiSanPham: readonly SanPhamTriThuc[] = [],
  matched: readonly SanPhamTriThuc[] = [],
): string[] {
  const pool: SanPhamTriThuc[] = []
  const seen = new Set<string>()
  for (const s of [...baiSanPham, ...allSanPham, ...matched]) {
    const k = `${s.id}|${fold(s.ten)}|${fold(s.chiNhanh)}`
    if (seen.has(k)) continue
    seen.add(k)
    pool.push(s)
  }
  const target = fold(productName)
  const matching = target
    ? pool.filter((s) => {
        const ft = fold(s.ten)
        return ft === target || (ft.length >= 3 && (target.includes(ft) || ft.includes(target)))
      })
    : []
  const fromProduct = Array.from(new Set(matching.map((s) => s.chiNhanh.trim()).filter(Boolean)))
  if (fromProduct.length > 0) return fromProduct
  return Array.from(new Set(allSanPham.map((s) => s.chiNhanh.trim()).filter(Boolean)))
}

export function baiKhopSanPham(
  bai: Pick<BaiTruyenThongRow, 'san_pham_snapshot'> | null | undefined,
  productName: string,
  matched: readonly SanPhamTriThuc[] = [],
): boolean {
  const snap = bai?.san_pham_snapshot ?? []
  if (!snap.length) return false
  const target = fold(productName)
  if (!target || GENERIC_PRODUCT_FOLDS.has(target)) return false
  const matchedIds = new Set(
    matched
      .filter((m) => m.id && (fold(m.ten) === target || target.includes(fold(m.ten))))
      .map((m) => fold(m.id)),
  )
  return snap.some((sp) => {
    const spTen = fold(sp.ten)
    const spId = fold(sp.id)
    if (spTen && (spTen === target || target.includes(spTen) || spTen.includes(target))) return true
    if (spId && matchedIds.has(spId)) return true
    return false
  })
}

export type XayQuickRepliesOpts = {
  matched?: readonly SanPhamTriThuc[]
  allSanPham: readonly SanPhamTriThuc[]
  baiSanPham?: readonly SanPhamTriThuc[]
  selectedProduct?: string
  selectedBranch?: string
  hasPhone: boolean
  hasOpenCase?: boolean
  multiPostProducts?: readonly string[]
  nguonKenh?: 'messenger' | 'sandbox-chat'
  isRegisterIntent?: boolean
}

export function xayQuickReplies(opts: XayQuickRepliesOpts): QuickReplyOption[] {
  // 1) Basic info already collected or case already handed to consultant -> no repetitive bubbles
  if (opts.hasPhone || opts.hasOpenCase) return []

  const isMessenger = opts.nguonKenh === 'messenger'
  const phoneQr: QuickReplyOption = isMessenger
    ? { title: 'Gửi SĐT', payload: 'QR_PHONE', contentType: 'user_phone_number' }
    : { title: 'Gửi SĐT tư vấn', payload: 'QR_FILL_FORM', prompt: '' }
  const humanQr: QuickReplyOption = {
    title: 'Gặp tư vấn viên',
    payload: 'QR_HUMAN',
    prompt: 'Cho mình gặp tư vấn viên để hỗ trợ thêm nhé',
  }

  // 2) Recently interacted with 2 different posts -> disambiguate + share phone
  const multiProducts = Array.from(
    new Set((opts.multiPostProducts ?? []).map((p) => p.trim()).filter((p) => Boolean(p) && !GENERIC_PRODUCT_FOLDS.has(fold(p)))),
  )
  if (multiProducts.length >= 2) {
    return [
      ...multiProducts.slice(0, 2).map((name, i) => ({
        title: name.slice(0, 20),
        payload: `QR_MULTI_${i}`,
        prompt: `Mình muốn tư vấn chi tiết ${name}`,
      })),
      {
        title: 'Cả hai khóa',
        payload: 'QR_BOTH',
        prompt: `Mình quan tâm cả hai: ${multiProducts.slice(0, 2).join(' và ')}`,
      },
      phoneQr,
    ].slice(0, 4)
  }

  const baiSanPham = opts.baiSanPham ?? []
  const rawProduct = (opts.selectedProduct ?? '').trim()
  const effectiveProduct = (rawProduct && !GENERIC_PRODUCT_FOLDS.has(fold(rawProduct)))
    ? rawProduct
    : (baiSanPham.length === 1 ? baiSanPham[0].ten.trim() : '')

  // 3) Step 1 — No concrete product locked yet
  if (!effectiveProduct) {
    const pool = baiSanPham.length >= 2 ? baiSanPham : opts.allSanPham
    if (pool.length) {
      return pool.slice(0, 4).map((s) => ({
        title: s.ten.slice(0, 20),
        payload: `QR_SP_${s.id}`,
        prompt: `Cho mình hỏi chi tiết và học phí của ${s.ten}`,
      }))
    }
  }

  // 4) Step 2 — Product locked, branch NOT yet locked
  const effectiveBranch = (opts.selectedBranch ?? '').trim()
  if (!effectiveBranch) {
    const branches = distinctBranchesForProduct(effectiveProduct, opts.allSanPham, baiSanPham, opts.matched)
    if (branches.length >= 2) {
      return [
        ...branches.slice(0, 3).map((b, i) => ({
          title: b.slice(0, 20),
          payload: `QR_BRANCH_${i}`,
          prompt: `Mình quan tâm chi nhánh ${b}${effectiveProduct ? ` cho ${effectiveProduct}` : ''}`,
        })),
        humanQr,
      ].slice(0, 4)
    }
  }

  // 5) Step 3 — Product & branch locked (or single/no branch), NO phone yet
  const step3: QuickReplyOption[] = [phoneQr, humanQr]
  if (isMessenger && opts.allSanPham.length > 1) {
    step3.push({
      title: 'Xem khóa khác',
      payload: 'QR_DANH_MUC',
      prompt: 'Cho mình xem thêm các khóa học khác',
    })
  }
  return step3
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

function fmtVndShort(n: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}đ`
}

function xayMauNganKhongXinSdt(sanPham: readonly SanPhamTriThuc[]): string {
  const sp = sanPham[0]
  if (!sp) return 'Dạ em gửi thêm thông tin chương trình anh/chị vừa bình luận, tư vấn viên bên em đang hỗ trợ thêm nhé!'
  const gia = sp.giaHienThi || (sp.gia ? fmtVndShort(sp.gia) : 'Liên hệ tư vấn')
  const extras = [sp.uuDai && `Ưu đãi: ${sp.uuDai}`, sp.chiNhanh && `Chi nhánh: ${sp.chiNhanh}`].filter(Boolean).join(' · ')
  return `Dạ về ${sp.ten}: học phí ${gia}${extras ? ` (${extras})` : ''}. Tư vấn viên bên em đang hỗ trợ anh/chị thêm nhé!`
}

function xayMauBaiThuHai(sanPham: readonly SanPhamTriThuc[]): string {
  const sp = sanPham[0]
  if (!sp) return 'Gửi thêm bạn thông tin chương trình bạn vừa quan tâm. Bạn muốn tìm hiểu kỹ hơn khóa nào nhé!'
  const gia = sp.giaHienThi || (sp.gia ? fmtVndShort(sp.gia) : 'Liên hệ tư vấn')
  const extras = [sp.uuDai && `Ưu đãi: ${sp.uuDai}`, sp.chiNhanh && `Chi nhánh: ${sp.chiNhanh}`].filter(Boolean).join(' · ')
  return `Gửi thêm bạn thông tin ${sp.ten}: ${gia}${extras ? ` (${extras})` : ''}. Bạn muốn tư vấn khóa nào hay cả hai ạ?`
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
  nguoiGiu?: string
  coHoSoMo?: boolean
}

export type XuLyBinhLuanDeps = {
  gw: GwFn
  svc: string
  chat?: ChatFn
  env?: NodeJS.ProcessEnv
  fetchFn?: typeof fetch
  log?: AiLogger
  now?: () => number
}

export type XuLyBinhLuanResult = {
  traLoiCongKhai: string
  tinRieng: string
  kiemSoatOk: boolean
  kiemSoat: KiemSoatResult
  daXuLyTruocDo?: boolean
  imLang?: boolean
  quickReplies?: QuickReplyOption[]
}

export async function xuLyBinhLuan(
  input: XuLyBinhLuanInput,
  deps: XuLyBinhLuanDeps,
): Promise<XuLyBinhLuanResult> {
  const cheDo: CheDoKenh = input.cheDo ?? input.cauHinh.che_do
  const quyCheTexts = input.quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
  const traLoiCongKhaiText = anToanTraLoiCongKhai(input.cauHinh.mau_tra_loi_cong_khai)

  // Post-first product scoping: stay strictly on the post's advertised product(s)
  const baiSnap = input.bai?.san_pham_snapshot ?? []
  let matched: SanPhamTriThuc[]
  if (baiSnap.length === 1) {
    matched = [baiSnap[0]]
  } else if (baiSnap.length >= 2) {
    matched = chonSanPhamPhuHop(input.message, baiSnap)
  } else {
    matched = chonSanPhamPhuHop(input.message, input.sanPham)
  }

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

  const now = deps.now?.() ?? Date.now()
  const nowIso = new Date(now).toISOString()
  const [boNho, recentOutRows] = await Promise.all([
    docBoNhoKhach(deps.gw, deps.svc, input.senderId, input.cauHinh.so_tin_nho ?? 8),
    input.senderId
      ? deps.gw(
          deps.svc,
          `/data/tuong_tac_fb?sender_id=eq.${enc(input.senderId)}&chieu=eq.ra&order=tao_luc.desc&limit=1`,
        ).catch(() => []) as Promise<TuongTacFbRow[]>
      : Promise.resolve([] as TuongTacFbRow[]),
  ])

  const recentOut = Array.isArray(recentOutRows) ? recentOutRows[0] ?? null : null
  const recentOutMs = recentOut?.tao_luc ? Date.parse(recentOut.tao_luc) : Number.NaN
  const within5Min = Number.isFinite(recentOutMs) && (now - recentOutMs) >= 0 && (now - recentOutMs) <= 5 * 60_000
  const explicitInComment = baiSnap.length === 1
    ? []
    : timSanPhamTrongTin(input.message, baiSnap.length >= 2 ? baiSnap : input.sanPham)
  const postProduct = baiSnap.length === 1
    ? baiSnap[0].ten
    : (explicitInComment.length === 1 ? explicitInComment[0].ten : '')
  const prevProduct = boNho.sanPhamNho || ''
  const mergedSanPham = gopSanPhamQuanTam(prevProduct, postProduct)
  const mergedProductList = tachDanhSachSanPhamLuu(mergedSanPham, input.cauHinh.nguon_slug)
  const differentPostById = Boolean(recentOut?.bai_id && input.bai?.id && recentOut.bai_id !== input.bai.id)
  const differentPostByProduct = Boolean(
    prevProduct && postProduct && fold(prevProduct) !== fold(postProduct) && mergedProductList.length >= 2,
  )
  const recentOtherPost = within5Min && (differentPostById || differentPostByProduct)

  const postBranch = baiSnap.length === 1
    ? (baiSnap[0].chiNhanh || '')
    : (explicitInComment.length === 1 ? (explicitInComment[0].chiNhanh || '') : '')
  const effectiveBranch = boNho.chiNhanhNho || postBranch

  // Always merge & persist prospect context so subsequent Messenger turns remember both Post 1 and Post 2
  if (input.senderId) {
    const latestLeads = await deps.gw(
      deps.svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(input.senderId)}&order=tao_luc.desc&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[]
    const prev = Array.isArray(latestLeads) ? latestLeads[0] ?? null : null
    const finalSanPham = gopSanPhamQuanTam(prev?.san_pham || prevProduct, postProduct) || prev?.san_pham || postProduct
    const ghiChu = `Bình luận bài ${postProduct || 'truyền thông'}: ${input.message.trim().slice(0, 140)}`
    if (prev?.id) {
      await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(prev.id)}`, {
        method: 'PATCH',
        body: {
          ...(finalSanPham ? { san_pham: finalSanPham } : {}),
          ...(!prev.chi_nhanh && effectiveBranch ? { chi_nhanh: effectiveBranch } : {}),
          ...(input.bai?.id ? { bai_id: input.bai.id } : {}),
          lan_tuong_tac_cuoi: nowIso,
        },
      }).catch(() => null)
    } else {
      await deps.gw(deps.svc, '/data/khach_tu_kenh', {
        method: 'POST',
        body: {
          bai_id: input.bai?.id ?? null,
          tuong_tac_id: null,
          sender_id: input.senderId,
          ho_ten: input.senderName || 'Khách Facebook',
          sdt: '',
          san_pham: finalSanPham,
          nhu_cau: input.message.trim().slice(0, 400),
          che_do: cheDo,
          quy_trinh: '',
          process_instance_id: null,
          giai_doan: 'da-bao-gia',
          nguoi_phu_trach: '',
          chi_nhanh: effectiveBranch,
          lan_tuong_tac_cuoi: nowIso,
          ghi_chu_nho: ghiChu,
        },
      }).catch(() => null)
    }
  }

  // Anti-duplication rule 1: consultant already holds this chat -> public comment reply only, NO private bot message
  if (input.nguoiGiu?.trim()) {
    if (cheDo === 'facebook' && input.token && input.commentId) {
      await traLoiCongKhai(input.commentId, traLoiCongKhaiText, input.token, deps.fetchFn).catch((err) => {
        deps.log?.warn?.({ err, commentId: input.commentId }, 'truyen-thong: public comment reply failed')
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
    return {
      traLoiCongKhai: traLoiCongKhaiText,
      tinRieng: '',
      kiemSoatOk: true,
      kiemSoat: { trangThai: 'hop-le', loi: [] },
      imLang: true,
      quickReplies: [],
    }
  }

  const hasPhone = Boolean(boNho.sdtNho?.trim())
  const hasOpenCase = Boolean(input.coHoSoMo)
  const noPhoneAsk = hasPhone || hasOpenCase
  const safeFallback = noPhoneAsk
    ? xayMauNganKhongXinSdt(matched)
    : (recentOtherPost ? xayMauBaiThuHai(matched) : xayMauAnToan(matched, input.cauHinh))

  let draftPrivate = safeFallback
  const privSystem = [
    `Bạn là chuyên viên tư vấn khách hàng của ${input.cauHinh.page_name || 'thương hiệu'} qua tin nhắn riêng Messenger.`,
    'CHỈ sử dụng đúng giá tiền, ưu đãi, chi nhánh, hotline từ DỮ LIỆU CHÍNH THỨC bên dưới. Tuyệt đối không bịa số, không dùng từ cấm, KHÔNG gọi tên thương hiệu là "EKG".',
    `Giọng văn: ${input.cauHinh.giong_van}`,
    `Từ cấm: ${input.cauHinh.tu_cam.join(', ') || 'Không'}`,
    buildCatalogContext(matched, input.quyChe),
  ].join('\n')
  const privUser = noPhoneAsk
    ? `Khách bình luận trên bài viết về ${postProduct || 'chương trình'}: "${input.message}". Khách đã có SĐT hoặc đang có tư vấn viên tiếp nhận: hãy nhắn tin riêng CỰC NGẮN (1–2 câu) chỉ cung cấp đúng giá và ưu đãi từ DỮ LIỆU CHÍNH THỨC. TUYỆT ĐỐI KHÔNG hỏi lại SĐT hay xin thông tin liên hệ.`
    : recentOtherPost
      ? `Khách vừa tương tác bài viết khác cách đây vài phút và nay bình luận trên bài viết về ${postProduct || 'chương trình mới'}: "${input.message}". Hãy nhắn tin riêng ngắn gọn (1–2 câu) gửi thêm đúng giá/ưu đãi từ DỮ LIỆU CHÍNH THỨC. KHÔNG lặp lại lời chào dài dòng, hỏi ngắn khách muốn tư vấn khóa nào hoặc cả hai.`
      : `Khách bình luận trên bài viết: "${input.message}". Hãy nhắn tin riêng ngắn gọn (2–4 câu) trả lời đúng thông tin và mời khách để lại SĐT nếu muốn đăng ký.`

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
      draftPrivate = safeFallback
    }
  }

  const kiemSoat = kiemSoatNoiDung(draftPrivate, {
    sanPham: input.sanPham,
    tuCam: input.cauHinh.tu_cam,
    quyCheTexts,
  })
  const kiemSoatOk = kiemSoat.trangThai === 'hop-le'
  const tinRieng = kiemSoatOk ? draftPrivate : safeFallback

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

  const quickReplies = noPhoneAsk || input.cauHinh.bat_quick_replies === false
    ? []
    : xayQuickReplies({
        matched,
        allSanPham: input.sanPham,
        baiSanPham: baiSnap,
        selectedProduct: postProduct,
        selectedBranch: effectiveBranch,
        hasPhone,
        hasOpenCase,
        multiPostProducts: recentOtherPost && mergedProductList.length >= 2 ? mergedProductList : undefined,
        nguonKenh: cheDo === 'facebook' ? 'messenger' : 'sandbox-chat',
      })

  return { traLoiCongKhai: traLoiCongKhaiText, tinRieng, kiemSoatOk, kiemSoat, quickReplies }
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
  payload?: string
  nguonKenh: 'messenger' | 'sandbox-chat'
  cheDo?: CheDoKenh
  coHoSoMo?: boolean
}

export type XuLyTinNhanDeps = {
  gw: GwFn
  svc: string
  chat?: ChatFn
  env?: NodeJS.ProcessEnv
  fetchFn?: typeof fetch
  startRequest?: StartRequestFn
  log?: FastifyBaseLogger | AiLogger
}

export type XuLyTinNhanResult = {
  traLoi: string
  kiemSoat: KiemSoatResult
  lead: KhachTuKenhRow | null
  daTaoMoiLead: boolean
  sdt: string
  sanPham: string
  chiNhanh: string
  hoTen: string
  daXuLyTruocDo?: boolean
  quickReplies?: QuickReplyOption[]
  boNho?: { sanPham: string; chiNhanh: string; hoTen: string; sdt: string; soLuot: number }
  anhBaiId?: string | null
}

export async function xuLyTinNhanKhach(
  input: XuLyTinNhanInput,
  deps: XuLyTinNhanDeps,
): Promise<XuLyTinNhanResult> {
  const cheDo: CheDoKenh = input.cheDo ?? (input.nguonKenh === 'sandbox-chat' ? 'sandbox' : input.cauHinh.che_do)
  const quyCheTexts = input.quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`)
  const boNho = await docBoNhoKhach(deps.gw, deps.svc, input.senderId, input.cauHinh.so_tin_nho ?? 8)
  const baiSanPham = input.bai?.san_pham_snapshot ?? []

  const payload = (input.payload ?? '').trim()
  const storedProducts = tachDanhSachSanPhamLuu(boNho.sanPhamNho, input.cauHinh.nguon_slug)

  // Direct payload resolution for QR_SP_<id> and QR_MULTI_<i> before text matching (handles Messenger 20-char truncation)
  let payloadMatch: SanPhamTriThuc | undefined
  let payloadProduct = ''
  if (payload.startsWith('QR_SP_')) {
    const id = payload.slice(6).trim()
    if (id) {
      const foldedId = fold(id)
      payloadMatch = input.sanPham.find((s) => s.id === id)
        ?? baiSanPham.find((s) => s.id === id)
        ?? input.sanPham.find((s) => fold(s.id) === foldedId)
        ?? baiSanPham.find((s) => fold(s.id) === foldedId)
      if (payloadMatch) payloadProduct = payloadMatch.ten
    }
  } else {
    const multiMatch = /^QR_MULTI_(\d+)$/.exec(payload)
    if (multiMatch) {
      const idx = Number(multiMatch[1])
      const chosen = Number.isInteger(idx) && idx >= 0 ? storedProducts[idx] : undefined
      if (chosen) {
        const foldedChosen = fold(chosen)
        payloadMatch = input.sanPham.find((s) => fold(s.ten) === foldedChosen)
          ?? baiSanPham.find((s) => fold(s.ten) === foldedChosen)
        payloadProduct = payloadMatch?.ten ?? chosen
      }
    }
  }

  const isBrowseOther = payload === 'QR_DANH_MUC'
    || (!payloadProduct && /(?:khóa\s*(?:học\s*)?khác|chương\s*trình\s*khác|sản\s*phẩm\s*khác|xem\s*thêm\s*các\s*(?:khóa|gói))/iu.test(input.message))
  const singleStoredProduct = !isBrowseOther && storedProducts.length === 1 ? storedProducts[0] : ''

  // Explicit match in current message (prefer post's products when on a multi-product post, then full catalog)
  const msgMatchInPost = !isBrowseOther && !payloadProduct && baiSanPham.length >= 2
    ? timSanPhamTrongTin(input.message, baiSanPham)
    : []
  const msgMatch = !isBrowseOther && !payloadProduct
    ? (msgMatchInPost.length ? msgMatchInPost : timSanPhamTrongTin(input.message, input.sanPham))
    : []

  let selectedProduct = ''
  if (!isBrowseOther) {
    if (payloadProduct) {
      selectedProduct = payloadProduct
    } else if (msgMatch.length > 0) {
      selectedProduct = msgMatch[0].ten
    } else if ((payload === 'QR_BOTH' || /cả\s*hai/iu.test(input.message)) && storedProducts.length >= 2) {
      selectedProduct = storedProducts.slice(0, 2).join(', ')
    } else if (singleStoredProduct) {
      selectedProduct = singleStoredProduct
    } else if (storedProducts.length >= 2) {
      selectedProduct = ''
    } else if (baiSanPham.length === 1) {
      selectedProduct = baiSanPham[0].ten
    }
  }

  const matched = isBrowseOther
    ? input.sanPham.slice(0, 3)
    : payloadMatch
      ? [
          payloadMatch,
          ...input.sanPham.filter((s) => s.id !== payloadMatch.id && fold(s.ten) === fold(payloadMatch.ten)),
        ].slice(0, 3)
      : selectedProduct
        ? chonSanPhamPhuHop(selectedProduct, input.sanPham)
        : (baiSanPham.length >= 2 ? baiSanPham.slice(0, 3) : chonSanPhamPhuHop([input.message, boNho.sanPhamNho].filter(Boolean).join(' '), input.sanPham))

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
        sdt: '',
        sanPham: boNho.sanPhamNho,
        chiNhanh: boNho.chiNhanhNho,
        hoTen: boNho.hoTenNho || input.senderName || '',
        daXuLyTruocDo: true,
      }
    }
  }

  const info = trichThongTinKhach(input.message)
  const isRegisterIntent = /(?:đăng ký|dang ky|giữ chỗ|giu cho|ghi danh|mua gói|mua goi|chốt|chot|đặt lịch|dat lich|tư vấn giúp)/iu.test(input.message)
  const effectiveName = info.hoTen || boNho.hoTenNho || ''

  const explicitBranch = info.chiNhanh || timChiNhanhTrongTin(input.message, input.sanPham)
  const storedBranch = boNho.chiNhanhNho && fold(boNho.chiNhanhNho) !== 'chua ro' ? boNho.chiNhanhNho : ''
  let selectedBranch = ''
  if (isBrowseOther) {
    selectedBranch = explicitBranch
  } else if (explicitBranch) {
    selectedBranch = explicitBranch
  } else if (selectedProduct) {
    const prodBranches = distinctBranchesForProduct(selectedProduct, input.sanPham, baiSanPham, matched)
    if (storedBranch && (prodBranches.length === 0 || prodBranches.some((b) => fold(b) === fold(storedBranch)))) {
      selectedBranch = storedBranch
    } else {
      selectedBranch = prodBranches.length === 1 ? prodBranches[0] : ''
    }
  } else {
    selectedBranch = storedBranch
  }
  const effectiveBranch = selectedBranch
  const effectiveProduct = isBrowseOther
    ? ''
    : selectedProduct
      || (storedProducts.length >= 2 ? storedProducts.slice(0, 2).join(', ') : '')
      || (baiSanPham.length === 1 ? baiSanPham[0].ten : '')
  const leadProduct = effectiveProduct || matched[0]?.ten || input.cauHinh.nguon_slug || 'Tư vấn chung'

  const hasPhoneNow = Boolean(info.sdt || boNho.sdtNho)
  const hasOpenCaseNow = Boolean(input.coHoSoMo)

  let draftReply = xayMauAnToan(matched, input.cauHinh)
  const memoryBlock = boNho.lichSuText
    ? `\nLỊCH SỬ HỘI THOẠI GẦN ĐÂY CỦA KHÁCH NÀY (hãy nhớ ngữ cảnh, không hỏi lặp lại điều khách đã nói):\n${boNho.lichSuText}`
    : ''
  const regGuidance = hasPhoneNow || hasOpenCaseNow
    ? '\nKhách đã để lại SĐT hoặc đã được chuyển tư vấn viên: trả lời ngắn gọn, đúng trọng tâm từ dữ liệu chính thức, TUYỆT ĐỐI KHÔNG hỏi lại SĐT.'
    : isRegisterIntent
      ? '\nKhách đang muốn đăng ký/giữ chỗ nhưng CHƯA để lại số điện thoại: hãy xác nhận ngắn gọn ưu đãi/giá từ dữ liệu chính thức và mời khách bấm nút gửi SĐT hoặc nhắn "Họ tên - SĐT" ngay trong khung chat để giữ suất!'
      : '\nCuối câu trả lời, ưu tiên mời khách bấm nút chọn nhanh bên dưới hoặc để lại Họ tên + SĐT ngay trong tin nhắn Messenger để chuyên viên hỗ trợ nhanh nhất.'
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
  const traLoi = kiemSoatOk ? draftReply : xayMauAnToan(matched, input.cauHinh)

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

  const hoTenKhach = effectiveName || input.senderName || 'Khách từ Facebook'
  let lead: KhachTuKenhRow | null = null
  let daTaoMoiLead = false

  if (info.sdt) {
    const nowIso = new Date().toISOString()
    const nhuCau = [input.message.trim(), effectiveBranch ? `Chi nhánh: ${effectiveBranch}` : ''].filter(Boolean).join(' · ').slice(0, 500)
    const ghiChuNho = `Quan tâm: ${leadProduct}${effectiveBranch ? ` (${effectiveBranch})` : ''}. Tin gần nhất: ${input.message.trim().slice(0, 140)}`
    const latestRows = await deps.gw(
      deps.svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(input.senderId)}&order=tao_luc.desc&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[]
    const latest = Array.isArray(latestRows) ? latestRows[0] ?? null : null

    if (latest && !latest.process_instance_id?.trim()) {
      const [patched] = await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(latest.id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          ho_ten: hoTenKhach,
          sdt: info.sdt,
          san_pham: leadProduct,
          chi_nhanh: effectiveBranch,
          nhu_cau: nhuCau,
          lan_tuong_tac_cuoi: nowIso,
          ghi_chu_nho: ghiChuNho,
          ...(input.bai?.id ? { bai_id: input.bai.id } : {}),
        },
      }).catch(() => []) as KhachTuKenhRow[]
      lead = patched ?? { ...latest, ho_ten: hoTenKhach, sdt: info.sdt, san_pham: leadProduct, chi_nhanh: effectiveBranch, nhu_cau: nhuCau }
      daTaoMoiLead = latest.sdt !== info.sdt
    } else if (latest && latest.process_instance_id?.trim()) {
      // Do not insert an orphan prospect row behind an existing case row; sauBot -> damBaoHoSo will
      // either PATCH the open case or INSERT a fresh case row if the previous one is already closed.
      lead = { ...latest, sdt: info.sdt, ho_ten: hoTenKhach, san_pham: leadProduct, chi_nhanh: effectiveBranch }
      daTaoMoiLead = latest.sdt !== info.sdt
    } else {
      const [createdLead] = await deps.gw(deps.svc, '/data/khach_tu_kenh', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          bai_id: input.bai?.id ?? null,
          tuong_tac_id: incomingRowId,
          sender_id: input.senderId,
          ho_ten: hoTenKhach,
          sdt: info.sdt,
          san_pham: leadProduct,
          nhu_cau: nhuCau,
          che_do: cheDo,
          quy_trinh: '',
          process_instance_id: null,
          giai_doan: 'cho-sdt',
          nguoi_phu_trach: '',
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
        san_pham: leadProduct,
        nhu_cau: nhuCau,
        che_do: cheDo,
        quy_trinh: '',
        process_instance_id: null,
        giai_doan: 'cho-sdt',
        nguoi_phu_trach: '',
        chi_nhanh: effectiveBranch,
        lan_tuong_tac_cuoi: nowIso,
        ghi_chu_nho: ghiChuNho,
        tao_luc: nowIso,
      }
      daTaoMoiLead = true
    }
  } else if (input.senderId) {
    // Track pre-phone prospect so damBaoHoSo can enrich the same row when a case opens later.
    const nowIso = new Date().toISOString()
    const nextStage: GiaiDoanKhach = isRegisterIntent ? 'cho-sdt' : 'da-bao-gia'
    const existingProspect = await deps.gw(
      deps.svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(input.senderId)}&order=tao_luc.desc&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[]
    const ghiChuNho = `Quan tâm: ${effectiveProduct || 'chưa chọn khóa'}${effectiveBranch ? ` (${effectiveBranch})` : ''}. Hỏi: ${input.message.trim().slice(0, 140)}`
    const prev = Array.isArray(existingProspect) ? existingProspect[0] ?? null : null
    if (prev && !prev.process_instance_id?.trim()) {
      const keepStage = prev.giai_doan === 'da-mo-ho-so' || prev.giai_doan === 'da-chot'
      await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(prev.id)}`, {
        method: 'PATCH',
        body: {
          ...(effectiveName ? { ho_ten: effectiveName } : {}),
          san_pham: effectiveProduct || prev.san_pham,
          chi_nhanh: selectedProduct ? effectiveBranch : (effectiveBranch || prev.chi_nhanh || ''),
          giai_doan: keepStage ? prev.giai_doan : nextStage,
          lan_tuong_tac_cuoi: nowIso,
          ghi_chu_nho: ghiChuNho,
        },
      }).catch(() => null)
    } else if (prev && prev.process_instance_id?.trim()) {
      await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(prev.id)}`, {
        method: 'PATCH',
        body: {
          ...(!prev.san_pham && effectiveProduct ? { san_pham: effectiveProduct } : {}),
          ...(!prev.chi_nhanh && effectiveBranch ? { chi_nhanh: effectiveBranch } : {}),
          lan_tuong_tac_cuoi: nowIso,
        },
      }).catch(() => null)
    } else {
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
          nguoi_phu_trach: '',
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
      sender_name: 'Trả lời tự động',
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
        baiSanPham: isBrowseOther ? [] : baiSanPham,
        selectedProduct,
        selectedBranch,
        hasPhone: hasPhoneNow,
        hasOpenCase: hasOpenCaseNow,
        multiPostProducts: !selectedProduct && !isBrowseOther && storedProducts.length >= 2 ? storedProducts : undefined,
        nguonKenh: input.nguonKenh,
        isRegisterIntent,
      })
    : []
  const anhBaiId = input.cauHinh.bat_gui_anh_bot !== false
    && input.bai?.poster_key
    && baiKhopSanPham(input.bai, effectiveProduct, matched)
    ? input.bai.id
    : null

  return {
    traLoi,
    kiemSoat,
    lead,
    daTaoMoiLead,
    sdt: info.sdt ?? '',
    sanPham: info.sdt ? leadProduct : effectiveProduct,
    chiNhanh: effectiveBranch,
    hoTen: effectiveName || input.senderName || '',
    quickReplies,
    boNho: {
      sanPham: info.sdt ? leadProduct : effectiveProduct,
      chiNhanh: effectiveBranch,
      hoTen: effectiveName || input.senderName || '',
      sdt: info.sdt || boNho.sdtNho || '',
      soLuot: boNho.soLuot + 2,
    },
    anhBaiId,
  }
}
