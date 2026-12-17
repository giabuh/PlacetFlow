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
  KhachTuKenhRow,
  KiemSoatResult,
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
  }

  let chiNhanh: string | null = null
  const branchMatch = /(?:chi nhánh|cơ sở|khu vực)\s*[:\-]?\s*([^\n,;!?]{2,45})/iu.exec(text)
  if (branchMatch?.[1]) {
    const cleaned = branchMatch[1].replace(BRANCH_TAIL_RE, '').replace(/\.+$/, '').trim()
    if (cleaned.length >= 2) chiNhanh = cleaned
  }

  return { sdt, hoTen, chiNhanh }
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
  const matched = chonSanPhamPhuHop(input.message, input.sanPham)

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

  let draftReply = xayMauAnToan(matched, input.cauHinh)
  const chatSystem = [
    `Bạn là trợ lý tư vấn khách hàng trực tuyến của ${input.cauHinh.page_name || 'thương hiệu'} trên Messenger.`,
    'QUY TẮC BẮT BUỘC:',
    '1. CHỈ được nêu đúng giá tiền, tỷ lệ ưu đãi, chi nhánh, hotline và đường dẫn có trong DỮ LIỆU CHÍNH THỨC bên dưới. Không bao giờ tự bịa số liệu.',
    '2. KHÔNG lặp lại số điện thoại cá nhân của khách trong câu trả lời, KHÔNG gọi thương hiệu là "EKG" và KHÔNG dùng bất kỳ từ cấm nào.',
    '3. Trả lời ngắn gọn (2–4 câu), lịch sự, đúng trọng tâm câu hỏi.',
    `Giọng văn: ${input.cauHinh.giong_van}`,
    `Từ cấm: ${input.cauHinh.tu_cam.join(', ') || 'Không'}`,
    buildCatalogContext(matched, input.quyChe),
  ].join('\n')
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

      const hoTenKhach = info.hoTen || input.senderName || 'Khách từ Facebook'
      const sanPhamTen = matched[0]?.ten || input.bai?.san_pham_snapshot?.[0]?.ten || input.cauHinh.nguon_slug || 'Tư vấn chung'
      const nhuCau = [input.message.trim(), info.chiNhanh ? `Chi nhánh: ${info.chiNhanh}` : ''].filter(Boolean).join(' · ').slice(0, 500)
      const title = `Khách ${hoTenKhach} (${info.sdt}) - ${sanPhamTen}`.slice(0, 120)

      let processInstanceId: string | null = null
      if (def) {
        const started = await deps.startRequest(
          deps.svc,
          input.cauHinh.nguoi_nhan_mac_dinh || 'nv.kinhdoanh',
          def.id,
          {
            title,
            hoTenKhach,
            sdt: info.sdt,
            sanPham: sanPhamTen,
            nhuCau,
            nguonKenh: input.nguonKenh,
            baiId: input.bai?.id ?? '',
          },
          (deps.log as FastifyBaseLogger) ?? NOOP_LOG,
        )
        processInstanceId = started.process_instance_id
      }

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
        tao_luc: new Date().toISOString(),
      }
      daTaoMoiLead = true
      if (!/ghi nhận|tiếp nhận/i.test(traLoi)) {
        traLoi = `${traLoi}\nHệ thống đã tiếp nhận thông tin của bạn và chuyển chuyên viên phụ trách liên hệ ngay!`
      }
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

  return { traLoi, kiemSoat, lead, daTaoMoiLead }
}
