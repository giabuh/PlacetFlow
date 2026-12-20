// SPDX-License-Identifier: Apache-2.0
// Consultant support helper (Spec 4.7): situation detection, Quy chế guidance extraction,
// grounded customer summary (LLM with deterministic fallback), and EKG-verified reply drafting.
import { callGeminiText } from './ai-media.ts'
import { timHoSoMo, type HoSoMo } from './ho-so-khach.ts'
import { kiemSoatNoiDung, tachPhanTram, tachSoTienVnd, xayMauAnToan } from './kiem-soat.ts'
import { chonSanPhamPhuHop } from './luong-khach.ts'
import { docCauHinh, docQuyCheTruyenThong, docSanPhamTuEkg } from './nguon-tri-thuc.ts'
import type { KenhKhachDeps } from './routes-kenh-khach.ts'
import type {
  HoiThoaiRow,
  KhachTuKenhRow,
  QuyCheDieu,
  SanPhamTriThuc,
  TruyenThongCauHinh,
  TuongTacFbRow,
} from './types.ts'

const enc = encodeURIComponent
const RETRY_PREFIX_RE = /^\[CHO_LAP_HO_SO\]\s*/

export type TinhHuong = 'xin-giam-gia' | 'ngoai-ekg' | 'phan-nan' | 'hoi-lich' | 'khac'

export type QuyCheMucInput = {
  ma?: string
  ref?: string
  tieuDe: string
  noiDung: string
}

export type CachXuLy = {
  buoc: string[]
  nguon: string
}

export type HoTroResult = {
  viSao: string
  tomTat: string
  cachXuLy: CachXuLy | null
  goiY: string
  tinhHuong: TinhHuong
}

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

const PHAN_NAN_RE =
  /(?<![\p{L}\p{N}])(?:tệ|quá\s*tệ|thất\s*vọng|that\s*vong|lừa\s*đảo|lua\s*dao|lừa|hoàn\s*tiền|hoan\s*tien|khiếu\s*nại|khieu\s*nai|phàn\s*nàn|phan\s*nan|bức\s*xúc|buc\s*xuc)(?![\p{L}\p{N}])/iu

const XIN_GIAM_GIA_RE =
  /%|(?<![\p{L}\p{N}])(?:giảm|giam\s*gia|giam\s*them|bớt|bot\s*gia|bot\s*them|discount|rẻ\s*hơn|re\s*hon|khuyến\s*m[ãạ]i|khuyen\s*mai|chiết\s*khấu|chiet\s*khau|mức\s*giảm|muc\s*giam|ngoài\s*ưu\s*đãi|ngoai\s*uu\s*dai)(?![\p{L}\p{N}])/iu

const NGOAI_EKG_LY_DO_RE =
  /(?<![\p{L}\p{N}])(?:không\s*có\s*trong\s*ekg|khong\s*co\s*trong\s*ekg|ngoài\s*ekg|ngoai\s*ekg|chưa\s*có\s*dữ\s*liệu|chua\s*co\s*du\s*lieu|ngoài\s*danh\s*mục|ngoai\s*danh\s*muc|ngoài\s*phạm\s*vi|ngoai\s*pham\s*vi|vượt\s*quyền|vuot\s*quyen|quy\s*chế|quy\s*che|ngoài)(?![\p{L}\p{N}])/iu

const NGOAI_EKG_TEXT_RE =
  /(?<![\p{L}\p{N}])(?:không\s*có\s*trong\s*ekg|khong\s*co\s*trong\s*ekg|ngoài\s*ekg|ngoai\s*ekg|chưa\s*có\s*dữ\s*liệu|chua\s*co\s*du\s*lieu|vượt\s*quyền|vuot\s*quyen|quy\s*chế|quy\s*che)(?![\p{L}\p{N}])/iu

const HOI_LICH_RE =
  /(?<![\p{L}\p{N}])(?:lịch|lich\s*hoc|lich\s*khai\s*giang|ca\s*học|ca\s*hoc|ca\s*sáng|ca\s*chiều|ca\s*tối|ca\s*toi|ca|cuối\s*tuần|cuoi\s*tuan|giờ\s*học|gio\s*hoc|khai\s*giảng|khai\s*giang)(?![\p{L}\p{N}])/iu

export function nhanDienTinhHuong(tinKhach: string[], lyDoCanNguoi: string): TinhHuong {
  const customerText = (Array.isArray(tinKhach) ? tinKhach : [])
    .map((s) => String(s ?? '').normalize('NFC').trim())
    .filter(Boolean)
    .join(' ')
  const reasonText = String(lyDoCanNguoi ?? '').normalize('NFC').trim()
  const combined = [customerText, reasonText].filter(Boolean).join(' ')
  if (!combined) return 'khac'

  // Complaint takes priority over % (e.g. "dịch vụ tệ, hoàn tiền 100%").
  if (PHAN_NAN_RE.test(combined)) return 'phan-nan'
  // Discount request takes priority over generic "Quy chế chặn" reasons.
  if (XIN_GIAM_GIA_RE.test(combined)) return 'xin-giam-gia'
  if (NGOAI_EKG_LY_DO_RE.test(reasonText) || NGOAI_EKG_TEXT_RE.test(combined)) return 'ngoai-ekg'
  if (HOI_LICH_RE.test(combined)) return 'hoi-lich'
  return 'khac'
}

const TU_KHOA_TINH_HUONG: Record<TinhHuong, readonly string[]> = {
  'xin-giam-gia': ['uu dai', 'giam gia', 'muc giam', 'khuyen mai', 'chiet khau', 'hoc phi', 'gia ban', 'bao gia', 'phan tram'],
  'ngoai-ekg': ['ekg', 'bang khoa hoc', 'danh muc san pham', 'du lieu chinh thuc', 'he thong du lieu', 'trung khop', 'khop tuyet doi', 'ngoai danh muc', 'chinh xac', 'tu ngu cam'],
  'phan-nan': ['khieu nai', 'phan nan', 'hoan tien', 'doi tra', 'boi thuong', 'xin loi', 'phan anh', 'su co'],
  'hoi-lich': ['lich khai giang', 'lich hoc', 'khai giang', 'ca hoc', 'gio hoc', 'thoi gian hoc', 'lich trinh'],
  khac: [],
}

function tachBuoc(noiDung: string): string[] {
  const clean = String(noiDung ?? '').trim()
  if (!clean) return []
  const byLines = clean.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean)
  const rawParts = byLines.length >= 2
    ? byLines
    : clean.split(/(?<=[.!?])\s+(?=[\p{L}\p{N}"“])|;\s+/u)
  const steps: string[] = []
  for (const part of rawParts) {
    const stripped = part
      .replace(/^(?:[-•*–—]|\d+[.)])\s*/, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (stripped.length >= 4) steps.push(stripped)
    if (steps.length >= 4) break
  }
  return steps
}

export function trichCachXuLy(
  tinhHuong: TinhHuong,
  quyChe: ReadonlyArray<QuyCheMucInput>,
): CachXuLy | null {
  const keywords = TU_KHOA_TINH_HUONG[tinhHuong]
  if (!keywords?.length || !Array.isArray(quyChe) || !quyChe.length) return null

  let best: QuyCheMucInput | null = null
  let bestScore = 0
  for (const clause of quyChe) {
    const titleFold = fold(clause.tieuDe ?? '')
    // Forbidden-phrase clauses quote banned claims like "hoàn tiền 100%" and are not complaint-handling procedures.
    if (tinhHuong === 'phan-nan' && (titleFold.includes('tu ngu cam') || titleFold.includes('tu cam'))) continue
    // Strip quoted examples ("..." / “...”) so banned-phrase examples do not trigger false keyword matches.
    const bodyWithoutQuotes = String(clause.noiDung ?? '').replace(/["“][^"”]{0,160}["”]/g, ' ')
    const bodyFold = fold(bodyWithoutQuotes)
    let score = 0
    for (const kw of keywords) {
      if (titleFold.includes(kw)) score += 3
      else if (bodyFold.includes(kw)) score += 1
    }
    if (score > bestScore) {
      bestScore = score
      best = clause
    }
  }
  if (!best || bestScore <= 0) return null

  const buoc = tachBuoc(best.noiDung)
  if (!buoc.length) return null
  const label = String(best.tieuDe ?? '').trim()
    || String(best.ma ?? '').trim()
    || String(best.ref ?? '').trim()
    || 'Điều khoản liên quan'
  return {
    buoc,
    nguon: `Quy chế truyền thông · ${label}`,
  }
}

export async function soanGoiYTraLoi(input: {
  cauHinh: TruyenThongCauHinh
  ht: Pick<HoiThoaiRow, 'san_pham'> | null
  history: ReadonlyArray<Pick<TuongTacFbRow, 'chieu' | 'noi_dung'>>
  sanPham: readonly SanPhamTriThuc[]
  quyChe: readonly QuyCheDieu[]
  env: NodeJS.ProcessEnv
  fetchFn: typeof fetch
}): Promise<string> {
  const lastIn = [...input.history].reverse().find((t) => t.chieu === 'vao')?.noi_dung ?? ''
  const matched = chonSanPhamPhuHop(`${lastIn} ${input.ht?.san_pham ?? ''}`, input.sanPham)
  let goiY = xayMauAnToan(matched, input.cauHinh)
  if (input.env.GEMINI_API_KEY?.trim()) {
    const sys = [
      `Bạn soạn NHÁP câu trả lời Messenger cho nhân viên tư vấn của ${input.cauHinh.page_name || 'trung tâm'}. Nhân viên sẽ đọc lại rồi mới gửi.`,
      'Chỉ dùng đúng giá, ưu đãi, chi nhánh, hotline trong dữ liệu dưới đây; không bịa số; 1–3 câu, lịch sự, xưng "em", gọi khách "anh/chị".',
      `Từ cấm: ${input.cauHinh.tu_cam.join(', ') || 'Không'}`,
      ...matched.map((sp) => `- ${sp.ten} | Giá: ${sp.giaHienThi || 'Liên hệ'} | Ưu đãi: ${sp.uuDai || 'Không'} | Chi nhánh: ${sp.chiNhanh || '-'} | Hotline: ${sp.hotline || '-'}`),
    ].join('\n')
    const usr = `Đoạn chat gần đây:\n${input.history.slice(-12).map((t) => `${t.chieu === 'vao' ? 'Khách' : 'Trang'}: ${t.noi_dung.slice(0, 240)}`).join('\n')}\n\nViết câu trả lời tiếp theo cho khách.`
    try {
      const text = await callGeminiText(sys, usr, { env: input.env, fetch: input.fetchFn, temperature: 0.4, timeoutMs: 15_000 })
      if (text) {
        const check = kiemSoatNoiDung(text, {
          sanPham: input.sanPham,
          tuCam: input.cauHinh.tu_cam,
          quyCheTexts: input.quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`),
        })
        if (check.trangThai === 'hop-le') goiY = text.trim()
      }
    } catch { /* keep safe template */ }
  }
  return goiY
}

function clipSummary(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 3)
  const joined = sentences.join(' ').trim()
  return joined.length <= 420 ? joined : `${joined.slice(0, 417).trimEnd()}…`
}

function taoTomTatDuPhong(input: {
  viSao: string
  sanPham: string
  chiNhanh: string
  sdt: string
  messages: ReadonlyArray<Pick<TuongTacFbRow, 'chieu' | 'noi_dung' | 'kiem_soat_ok' | 'canh_bao'>>
}): string {
  const parts: string[] = []
  const sp = input.sanPham.trim()
  const cn = input.chiNhanh.trim() && input.chiNhanh.trim() !== 'Chưa rõ' ? input.chiNhanh.trim() : ''

  const quotedMsgs = [...input.messages].reverse().filter((m) => m.chieu === 'ra' && m.kiem_soat_ok)
  const quotedPrices: string[] = []
  const quotedPercents: string[] = []
  for (const m of quotedMsgs) {
    for (const p of tachSoTienVnd(m.noi_dung)) {
      if (!quotedPrices.includes(p.raw)) quotedPrices.push(p.raw)
    }
    for (const pc of tachPhanTram(m.noi_dung)) {
      if (!quotedPercents.includes(pc.raw)) quotedPercents.push(pc.raw)
    }
  }

  if (quotedPrices.length) {
    const label = sp ? `${sp}${cn ? ` (${cn})` : ''}` : 'dịch vụ'
    const promo = quotedPercents.length ? `, ưu đãi ${quotedPercents[0]}` : ''
    parts.push(`Khách hỏi ${label}, đã được báo giá ${quotedPrices[0]}${promo} theo EKG.`)
  } else if (sp) {
    parts.push(`Khách quan tâm ${sp}${cn ? ` (${cn})` : ''}.`)
  }

  const reason = input.viSao.trim()
  if (reason && !parts.some((p) => p.includes(reason))) {
    parts.push(reason.endsWith('.') ? reason : `${reason}.`)
  }

  parts.push(input.sdt.trim() ? `SĐT: ${input.sdt.trim()}.` : 'Chưa có SĐT.')
  return parts.join(' ')
}

function varsMap(vars: Array<{ name: string; value: unknown }> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const v of Array.isArray(vars) ? vars : []) {
    if (v?.name) out[v.name] = v.value == null ? '' : String(v.value)
  }
  return out
}

export async function hoTro(
  d: KenhKhachDeps,
  senderId: string,
  opts: { svc?: string; cauHinh?: TruyenThongCauHinh; hoSo?: HoSoMo | null } = {},
): Promise<HoTroResult> {
  const svc = opts.svc ?? (await d.bffToken())
  const cauHinh = opts.cauHinh ?? (await docCauHinh(d.gw, svc, d.env))

  const [htRows, rawMsgs, khachRows, hoSo, nguon, quyChe] = await Promise.all([
    d.gw(svc, `/data/hoi_thoai?sender_id=eq.${enc(senderId)}&limit=1`).catch(() => []) as Promise<HoiThoaiRow[]>,
    d.gw(svc, `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&loai=eq.messenger&order=tao_luc.desc&limit=30`).catch(() => []) as Promise<TuongTacFbRow[]>,
    d.gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=tao_luc.desc&limit=1`).catch(() => []) as Promise<KhachTuKenhRow[]>,
    opts.hoSo !== undefined ? Promise.resolve(opts.hoSo) : timHoSoMo(d.gw, svc, senderId).catch(() => null),
    docSanPhamTuEkg(d.gw, svc, cauHinh.nguon_slug),
    docQuyCheTruyenThong(d.gw, svc, cauHinh.quy_che_ma),
  ])

  const ht = Array.isArray(htRows) ? htRows[0] ?? null : null
  const khach = Array.isArray(khachRows) ? khachRows[0] ?? null : null
  const messages = [...(Array.isArray(rawMsgs) ? rawMsgs : [])].reverse()

  let procVars: Record<string, string> = {}
  if (hoSo?.processInstanceId) {
    const rawVars = await d.gw(svc, `/workflow/runtime/process-instances/${enc(hoSo.processInstanceId)}/variables`)
      .catch(() => []) as Array<{ name: string; value: unknown }>
    procVars = varsMap(Array.isArray(rawVars) ? rawVars : [])
  }

  const blockedReason = [...messages]
    .reverse()
    .find((m) => m.chieu === 'ra' && (!m.kiem_soat_ok || m.canh_bao?.length))
    ?.canh_bao?.[0]?.lyDo?.trim() ?? ''
  const khachNote = String(khach?.ghi_chu_nho ?? '').replace(RETRY_PREFIX_RE, '').trim()
  const lyDoCanNguoi = (procVars.lyDoCanNguoi || khachNote || blockedReason).trim()
  const viSao = lyDoCanNguoi || 'Khách cần tư vấn viên hỗ trợ trực tiếp.'

  const sanPham = (procVars.sanPham || ht?.san_pham || khach?.san_pham || '').trim()
  const chiNhanh = (procVars.chiNhanh || ht?.chi_nhanh || khach?.chi_nhanh || '').trim()
  const sdt = (procVars.sdt || khach?.sdt || '').trim()

  const tinKhach = messages.filter((m) => m.chieu === 'vao').map((m) => m.noi_dung)
  const tinhHuong = nhanDienTinhHuong(tinKhach, lyDoCanNguoi)
  const cachXuLy = trichCachXuLy(
    tinhHuong,
    quyChe.map((q) => ({ ma: q.ref, ref: q.ref, tieuDe: q.tieuDe, noiDung: q.noiDung })),
  )

  const fallbackSummary = taoTomTatDuPhong({ viSao, sanPham, chiNhanh, sdt, messages })

  const buildTomTat = async (): Promise<string> => {
    if (!messages.length && !lyDoCanNguoi) return fallbackSummary
    const matchedEkg = chonSanPhamPhuHop(`${sanPham} ${tinKhach.slice(-2).join(' ')}`, nguon.items)
    const sys = [
      'Bạn tóm tắt ngắn gọn tình hình khách hàng cho tư vấn viên chuẩn bị tiếp nhận.',
      'Viết TỐI ĐA 3 câu ngắn bằng tiếng Việt: khách đang hỏi gì, trả lời tự động đã báo giá/ưu đãi EKG nào, còn vướng gì và đã có SĐT hay chưa.',
      'NGUYÊN TẮC BẮT BUỘC: Chỉ dùng đúng số liệu giá/ưu đãi/SĐT đã xuất hiện trong hội thoại hoặc dữ liệu EKG bên dưới. Tuyệt đối không bịa thêm số tiền, phần trăm hay số điện thoại.',
    ].join('\n')
    const usr = [
      `Lý do cần người: ${viSao}`,
      `Sản phẩm/dịch vụ: ${sanPham || 'Chưa rõ'} | Chi nhánh: ${chiNhanh || 'Chưa rõ'} | SĐT: ${sdt || 'Chưa có'}`,
      matchedEkg.length
        ? `Dữ liệu EKG:\n${matchedEkg.map((sp) => `- ${sp.ten} | Giá: ${sp.giaHienThi || 'Liên hệ'} | Ưu đãi: ${sp.uuDai || 'Không'}`).join('\n')}`
        : '',
      messages.length
        ? `Hội thoại gần đây:\n${messages.slice(-15).map((m) => `${m.chieu === 'vao' ? 'Khách' : (m.kiem_soat_ok ? 'Trả lời tự động' : 'Bị Quy chế chặn')}: ${m.noi_dung.slice(0, 220)}`).join('\n')}`
        : '',
    ].filter(Boolean).join('\n\n')

    let llmText = ''
    if (d.env.GEMINI_API_KEY?.trim()) {
      try {
        const res = await callGeminiText(sys, usr, { env: d.env, fetch: d.fetchFn, temperature: 0.2, timeoutMs: 12_000 })
        if (res) llmText = res.trim()
      } catch (err) {
        d.log.warn({ err: (err as Error).message, senderId }, 'tro-ly-tu-van: Gemini summary failed')
      }
    }
    if (!llmText && d.chat) {
      try {
        const reply = await d.chat(
          [{ role: 'system', content: sys }, { role: 'user', content: usr }],
          undefined,
          { feature: 'truyen-thong', log: d.log, env: d.env, fetch: d.fetchFn, timeoutMs: 12_000 },
        )
        llmText = String(reply?.content ?? '').trim()
      } catch (err) {
        d.log.warn({ err: (err as Error).message, senderId }, 'tro-ly-tu-van: chat summary failed, using fallback')
      }
    }

    const candidate = clipSummary(llmText)
    if (candidate) {
      // Guard against hallucinated prices/percents/phones not present in EKG, Quy chế, or the transcript itself.
      const check = kiemSoatNoiDung(candidate, {
        sanPham: nguon.items,
        tuCam: cauHinh.tu_cam,
        quyCheTexts: [
          ...quyChe.map((q) => `${q.ref} ${q.tieuDe}: ${q.noiDung}`),
          ...messages.map((m) => m.noi_dung),
          lyDoCanNguoi,
          sdt,
        ].filter(Boolean),
      })
      if (check.trangThai === 'hop-le') return candidate
    }
    return fallbackSummary
  }

  const htForGoiY = sanPham ? { ...(ht ?? {}), san_pham: sanPham } : ht
  const [tomTat, goiY] = await Promise.all([
    buildTomTat(),
    soanGoiYTraLoi({
      cauHinh,
      ht: htForGoiY,
      history: messages,
      sanPham: nguon.items,
      quyChe,
      env: d.env,
      fetchFn: d.fetchFn,
    }),
  ])

  return { viSao, tomTat, cachXuLy, goiY, tinhHuong }
}
