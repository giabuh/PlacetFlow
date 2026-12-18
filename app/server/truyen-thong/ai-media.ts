// SPDX-License-Identifier: Apache-2.0
// AI marketing copywriter (A/B) and poster generator with deterministic WASM SVG->PNG fallback.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { toolArgs } from '../ai/agent.ts'
import type { AiLogger, ChatFn, ChatTool } from '../ai/types.ts'
import { tachSoTienVnd } from './kiem-soat.ts'
import type { QuyCheDieu } from './nguon-tri-thuc.ts'
import type { SanPhamTriThuc, TruyenThongSkillRow, VideoZoomCue } from './types.ts'

const require = createRequire(import.meta.url)

const TOOL_BAI_VIET: ChatTool = {
  type: 'function',
  function: {
    name: 'soan_bai_truyen_thong',
    description: 'Xuất 2 phương án bài đăng Facebook (A và B), tiêu đề ngắn trên poster và mô tả ảnh poster',
    parameters: {
      type: 'object',
      required: ['ban_a', 'ban_b', 'mo_ta_anh', 'tieu_de_ngan'],
      properties: {
        ban_a: { type: 'string', description: 'Phương án A: trực diện, nhấn mạnh giá trị và ưu đãi chính xác từ EKG' },
        ban_b: { type: 'string', description: 'Phương án B: kể chuyện gần gũi, nhấn mạnh lợi ích thực tế và kêu gọi nhắn tin' },
        mo_ta_anh: { type: 'string', description: 'Mô tả bằng tiếng Anh để mô hình vẽ ảnh poster thương hiệu sạch, không chèn chữ rối' },
        tieu_de_ngan: { type: 'string', description: 'Tiêu đề ngắn gọn tối đa 60 ký tự hiển thị trên poster' },
      },
    },
  },
}

export type SinhBaiInput = {
  brief: string
  sanPham: readonly SanPhamTriThuc[]
  quyChe: readonly QuyCheDieu[]
  giongVan: string
  tuCam: readonly string[]
  tenThuongHieu?: string
  skill?: TruyenThongSkillRow | null
  gopY?: string
  banACu?: string
  banBCu?: string
}

export type SinhBaiOutput = {
  banA: string
  banB: string
  moTaAnh: string
  tieuDeNgan: string
}

const GEMINI_TEXT_FALLBACKS = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite'] as const

export async function callGeminiText(
  system: string,
  user: string,
  opts: {
    env?: NodeJS.ProcessEnv
    fetch?: typeof fetch
    json?: boolean
    temperature?: number
    timeoutMs?: number
  } = {},
): Promise<string | null> {
  const env = opts.env ?? process.env
  const apiKey = env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null
  const fetchFn = opts.fetch ?? fetch
  const configured = (env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite').trim()
  const candidates = [configured, ...GEMINI_TEXT_FALLBACKS.filter((m) => m !== configured)]
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.65,
  }
  if (opts.json) generationConfig.responseMimeType = 'application/json'

  let lastErr: Error | null = null
  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    })
    if (!res.ok) {
      lastErr = new Error(`Gemini Text (${model}) HTTP ${res.status}`)
      // Retry next candidate only when model is deprecated (404) or temporarily overloaded (503).
      if (res.status === 404 || res.status === 503) continue
      throw lastErr
    }
    const data = await res.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? ''
    if (!text) {
      lastErr = new Error(`Gemini Text (${model}) returned empty output`)
      continue
    }
    return text
  }
  throw lastErr ?? new Error('Gemini Text unavailable')
}

export function taoBanAbDuPhong(input: SinhBaiInput): SinhBaiOutput {
  const main = input.sanPham[0]
  const ten = main?.ten || input.brief.slice(0, 60)
  const gia = main?.giaHienThi ? `• Mức giá niêm yết chính thức: ${main.giaHienThi}` : ''
  const uuDai = main?.uuDai ? `• Ưu đãi hiện hành: ${main.uuDai}` : ''
  const chiNhanh = main?.chiNhanh ? `• Khu vực áp dụng: ${main.chiNhanh}` : ''
  const hotline = main?.hotline ? `• Hotline hỗ trợ: ${main.hotline}` : ''
  const moTa = main?.moTa ? `${main.moTa}.` : ''
  const gopYLine = input.gopY ? `Ghi chú chỉnh sửa: ${input.gopY.trim()}` : ''

  const banA = [
    `${ten} — Thông tin ưu đãi chính thức mới nhất`,
    '',
    input.brief,
    moTa,
    [gia, uuDai, chiNhanh, hotline].filter(Boolean).join('\n'),
    '',
    'Bình luận hoặc nhắn tin Messenger ngay hôm nay để chuyên viên tư vấn lộ trình phù hợp nhất.',
    gopYLine,
  ].filter((x, i, arr) => x !== '' || (i > 0 && arr[i - 1] !== '')).join('\n')

  const banB = [
    `Bạn đang tìm giải pháp bài bản và minh bạch chi phí? Khám phá ngay ${ten}.`,
    '',
    moTa || input.brief,
    [gia, uuDai, chiNhanh].filter(Boolean).join('\n'),
    hotline,
    '',
    'Để lại bình luận hoặc nhắn tin trực tiếp cho trang — đội ngũ tư vấn sẽ phản hồi chi tiết ngay qua Messenger.',
  ].filter((x, i, arr) => x !== '' || (i > 0 && arr[i - 1] !== '')).join('\n')

  return {
    banA,
    banB,
    moTaAnh: `High-end commercial social media poster visual for ${ten}, clean modern Cobalt Slate blue and warm gold editorial aesthetic, studio lighting, minimalist 3D geometric accents, crisp composition, no text or watermarks`,
    tieuDeNgan: ten.slice(0, 60),
  }
}

function parseAbJson(raw: string): Partial<{ ban_a: string; ban_b: string; mo_ta_anh: string; tieu_de_ngan: string }> | null {
  const m = /\{[\s\S]*\}/.exec(raw)
  if (!m) return null
  try {
    return JSON.parse(m[0]) as Partial<{ ban_a: string; ban_b: string; mo_ta_anh: string; tieu_de_ngan: string }>
  } catch {
    return null
  }
}

export async function sinhHaiBanAb(
  input: SinhBaiInput,
  deps: { chat: ChatFn; env?: NodeJS.ProcessEnv; fetch?: typeof fetch; log?: AiLogger; fallbackOnError?: boolean },
): Promise<SinhBaiOutput> {
  const spLines = input.sanPham.map((sp) =>
    `- [${sp.id}] ${sp.ten} | Giá: ${sp.giaHienThi || 'Liên hệ'} | Ưu đãi: ${sp.uuDai || 'Không'} | Chi nhánh: ${sp.chiNhanh || '-'} | Hotline: ${sp.hotline || '-'} | Mô tả: ${sp.moTa || '-'}`,
  ).join('\n')
  const qcLines = input.quyChe.map((q) => `- ${q.ref}${q.tieuDe ? ` (${q.tieuDe})` : ''}: ${q.noiDung}`).join('\n')

  const skill = input.skill
  const skillLines = skill
    ? [
        `SKILL NỀN TẢNG ĐANG ÁP DỤNG: ${skill.ten} (${skill.nen_tang.toUpperCase()})`,
        `- Hướng dẫn riêng: ${skill.huong_dan_ai}`,
        skill.cau_truc ? `- Cấu trúc đề xuất: ${skill.cau_truc}` : '',
        skill.cta_mac_dinh ? `- CTA chuẩn kênh: ${skill.cta_mac_dinh}` : '',
        `- Độ dài tối đa mỗi bản: khoảng ${skill.do_dai_toi_da} ký tự.`,
      ].filter(Boolean)
    : []

  const system = [
    'Bạn là chuyên gia sáng tạo nội dung Marketing chuyên nghiệp tại Việt Nam. Hãy soạn ĐÚNG 2 phương án bài đăng (A và B) tiếng Việt tự nhiên, sắc sảo, trình bày thoáng đẹp.',
    '- Phương án A: trực diện, nhấn mạnh giá trị cốt lõi, mức giá/ưu đãi chính thức từ dữ liệu đối chiếu và CTA chuyển đổi ngay.',
    '- Phương án B: mở đầu bằng insight/vấn đề thực tế của khách hàng, dẫn dắt giải pháp tự nhiên, gần gũi và mời nhắn tin tư vấn.',
    ...skillLines,
    'NGUYÊN TẮC BẮT BUỘC:',
    '1. TUYỆT ĐỐI chỉ dùng đúng con số giá tiền, %, số điện thoại hotline và đường dẫn có trong DỮ LIỆU ĐỐI CHIẾU bên dưới. Không bao giờ tự bịa số liệu hay thêm ưu đãi/SĐT lạ.',
    '2. TUYỆT ĐỐI không dùng bất kỳ cụm từ nào trong danh sách TỪ CẤM.',
    '3. Xưng danh đúng TÊN THƯƠNG HIỆU / FANPAGE được cung cấp; KHÔNG bao giờ gọi thương hiệu là "EKG" hay gắn hashtag #EKG.',
    '4. Giữ đúng giọng văn thương hiệu được chỉ định.',
    '5. Tạo mo_ta_anh bằng tiếng Anh chi tiết cho poster quảng cáo cao cấp, hiện đại, KHÔNG chứa chữ trên ảnh (no text, no typography, no watermark).',
  ].join('\n')

  const userParts = [
    `Tên thương hiệu / Fanpage: ${input.tenThuongHieu || 'Thương hiệu của bạn'}`,
    `Yêu cầu (Brief): ${input.brief}`,
    `Giọng văn thương hiệu: ${input.giongVan}`,
    `Từ cấm tuyệt đối: ${input.tuCam.length ? input.tuCam.join('; ') : 'Không có'}`,
    `Dữ liệu đối chiếu chính thức (chỉ dùng số liệu từ đây):\n${spLines || '(Chưa có dòng sản phẩm cụ thể — tuyệt đối không bịa giá/SĐT/%)'}`,
    qcLines ? `Quy chế truyền thông nội bộ:\n${qcLines}` : '',
    input.gopY ? `Góp ý chỉnh sửa từ Trưởng phòng: ${input.gopY}` : '',
    input.banACu ? `Bản A hiện tại:\n${input.banACu}` : '',
    input.banBCu ? `Bản B hiện tại:\n${input.banBCu}` : '',
  ].filter(Boolean).join('\n\n')

  // 1) Prefer native Gemini (gemini-2.5-flash) whenever GEMINI_API_KEY is configured.
  const env = deps.env
  if (env?.GEMINI_API_KEY?.trim()) {
    try {
      const geminiUser = `${userParts}\n\nTrả về DUY NHẤT JSON hợp lệ gồm 4 khóa: {"ban_a": "...", "ban_b": "...", "mo_ta_anh": "...", "tieu_de_ngan": "..."}`
      const raw = await callGeminiText(system, geminiUser, { env, fetch: deps.fetch, json: true, temperature: 0.75 })
      const parsed = raw ? parseAbJson(raw) : null
      const banA = String(parsed?.ban_a ?? '').trim()
      const banB = String(parsed?.ban_b ?? '').trim()
      if (banA && banB) {
        return {
          banA,
          banB,
          moTaAnh: String(parsed?.mo_ta_anh ?? '').trim() || `Modern editorial marketing poster for ${input.sanPham[0]?.ten || input.brief}, no text`,
          tieuDeNgan: String(parsed?.tieu_de_ngan ?? input.sanPham[0]?.ten ?? input.brief).trim().slice(0, 64),
        }
      }
    } catch (err) {
      deps.log?.warn?.({ err: (err as Error).message }, 'truyen-thong: Gemini text draft failed, trying default chat')
    }
  }

  try {
    const reply = await deps.chat(
      [{ role: 'system', content: `${system}\nGọi công cụ soan_bai_truyen_thong đúng một lần.` }, { role: 'user', content: userParts }],
      [TOOL_BAI_VIET],
      { feature: 'truyen-thong', log: deps.log },
    )
    const parsed = toolArgs(reply, 'soan_bai_truyen_thong')
    const banA = String(parsed.ban_a ?? '').trim()
    const banB = String(parsed.ban_b ?? '').trim()
    const moTaAnh = String(parsed.mo_ta_anh ?? '').trim()
    const tieuDeNgan = String(parsed.tieu_de_ngan ?? '').trim()
    if (!banA || !banB) throw new Error('AI returned empty A/B draft')
    return {
      banA,
      banB,
      moTaAnh: moTaAnh || `Modern editorial marketing poster for ${input.sanPham[0]?.ten || input.brief}`,
      tieuDeNgan: (tieuDeNgan || input.sanPham[0]?.ten || input.brief).slice(0, 64),
    }
  } catch (err) {
    if (deps.fallbackOnError) {
      deps.log?.warn?.({ err: (err as Error).message }, 'truyen-thong: LLM draft unavailable, using EKG deterministic template')
      return taoBanAbDuPhong(input)
    }
    throw err
  }
}

let wasmReady: Promise<void> | null = null
let cachedFonts: { buffers: Uint8Array[]; family: string } | null = null

function ensureWasm(): Promise<void> {
  if (!wasmReady) {
    const wasmPath = require.resolve('@resvg/resvg-wasm/index_bg.wasm')
    wasmReady = initWasm(readFileSync(wasmPath))
  }
  return wasmReady
}

function loadFallbackFonts(env: NodeJS.ProcessEnv = process.env): { buffers: Uint8Array[]; family: string } {
  if (cachedFonts && env === process.env) return cachedFonts

  const candidates: Array<{ paths: string[]; family: string }> = [
    {
      paths: [env.FONT_PATH || '/fonts/NotoSerif-Regular.ttf', env.FONT_BOLD_PATH || '/fonts/NotoSerif-Bold.ttf'],
      family: 'Noto Serif',
    },
    {
      paths: ['C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\segoeuib.ttf'],
      family: 'Segoe UI',
    },
    {
      paths: ['C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\arialbd.ttf'],
      family: 'Arial',
    },
  ]

  try {
    const libReg = require.resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf')
    const libBold = require.resolve('pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf')
    candidates.push({ paths: [libReg, libBold], family: 'Liberation Sans' })
  } catch { /* pdfjs-dist font fallback optional */ }

  for (const group of candidates) {
    const buffers = group.paths.filter((p) => p && existsSync(p)).map((p) => new Uint8Array(readFileSync(p)))
    if (buffers.length) {
      const result = { buffers, family: group.family }
      if (env === process.env) cachedFonts = result
      return result
    }
  }
  return { buffers: [], family: 'sans-serif' }
}

const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    const next = current ? `${current} ${w}` : w
    if (next.length <= maxChars) {
      current = next
    } else {
      if (current) lines.push(current)
      current = w
      if (lines.length === maxLines - 1) break
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines.slice(0, maxLines)
}

export type PosterCreativeSpec = {
  bgStart?: string
  bgMid?: string
  bgEnd?: string
  accent?: string
  kicker?: string
  headline?: string
  subline?: string
  highlights?: string[]
  cta?: string
  motif?: 'education' | 'tech' | 'commerce' | 'analytics' | 'language'
}

export type SvgPosterInput = {
  tieuDe: string
  phuDe: string
  giaHienThi: string
  uuDai: string
  orgName: string
  chiNhanh?: string
  hotline?: string
  creative?: PosterCreativeSpec
}

function safeHex(val: string | undefined, fallback: string, requireDark = false): string {
  const s = String(val ?? '').trim()
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) return fallback
  if (requireDark) {
    const r = parseInt(s.slice(1, 3), 16)
    const g = parseInt(s.slice(3, 5), 16)
    const b = parseInt(s.slice(5, 7), 16)
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    if (lum > 0.48) return fallback
  }
  return s.toUpperCase()
}

function motifArtwork(motif: PosterCreativeSpec['motif'], accent: string): string {
  switch (motif) {
    case 'tech':
      return `
  <g transform="translate(650 180)" opacity="0.92">
    <rect x="0" y="0" width="336" height="248" rx="22" fill="#0B1220" fill-opacity="0.72" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="2"/>
    <circle cx="28" cy="26" r="6" fill="#F87171"/>
    <circle cx="48" cy="26" r="6" fill="#FBBF24"/>
    <circle cx="68" cy="26" r="6" fill="#34D399"/>
    <rect x="24" y="58" width="160" height="12" rx="6" fill="${accent}" fill-opacity="0.9"/>
    <rect x="24" y="86" width="252" height="10" rx="5" fill="#93C5FD" fill-opacity="0.72"/>
    <rect x="44" y="112" width="210" height="10" rx="5" fill="#E2E8F0" fill-opacity="0.55"/>
    <rect x="44" y="138" width="176" height="10" rx="5" fill="#60A5FA" fill-opacity="0.65"/>
    <rect x="24" y="170" width="286" height="52" rx="12" fill="#FFFFFF" fill-opacity="0.1"/>
    <rect x="42" y="190" width="142" height="12" rx="6" fill="#34D399" fill-opacity="0.88"/>
    <circle cx="282" cy="196" r="14" fill="${accent}" fill-opacity="0.9"/>
  </g>`
    case 'analytics':
      return `
  <g transform="translate(664 176)" opacity="0.94">
    <rect x="0" y="0" width="322" height="252" rx="22" fill="#0B1220" fill-opacity="0.62" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="2"/>
    <rect x="34" y="148" width="36" height="72" rx="8" fill="#60A5FA" fill-opacity="0.8"/>
    <rect x="88" y="112" width="36" height="108" rx="8" fill="#38BDF8" fill-opacity="0.85"/>
    <rect x="142" y="84" width="36" height="136" rx="8" fill="#818CF8" fill-opacity="0.9"/>
    <rect x="196" y="54" width="36" height="166" rx="8" fill="${accent}"/>
    <rect x="250" y="34" width="36" height="186" rx="8" fill="#34D399"/>
    <polyline points="52,132 106,96 160,70 214,42 268,24" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="268" cy="24" r="7" fill="${accent}" stroke="#FFFFFF" stroke-width="3"/>
  </g>`
    case 'commerce':
      return `
  <g transform="translate(668 176)" opacity="0.94">
    <rect x="0" y="0" width="318" height="252" rx="22" fill="#FFFFFF" fill-opacity="0.1" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="2"/>
    <polygon points="159,36 254,84 159,132 64,84" fill="${accent}" fill-opacity="0.92"/>
    <polygon points="64,84 159,132 159,218 64,170" fill="#60A5FA" fill-opacity="0.82"/>
    <polygon points="254,84 159,132 159,218 254,170" fill="#1D4ED8" fill-opacity="0.9"/>
    <line x1="159" y1="36" x2="159" y2="218" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2"/>
  </g>`
    case 'language':
      return `
  <g transform="translate(672 178)" opacity="0.94">
    <circle cx="156" cy="126" r="108" fill="#FFFFFF" fill-opacity="0.1" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="2.5"/>
    <ellipse cx="156" cy="126" rx="54" ry="108" fill="none" stroke="#93C5FD" stroke-opacity="0.65" stroke-width="2"/>
    <line x1="48" y1="126" x2="264" y2="126" stroke="#93C5FD" stroke-opacity="0.65" stroke-width="2"/>
    <line x1="66" y1="78" x2="246" y2="78" stroke="#93C5FD" stroke-opacity="0.45" stroke-width="1.8"/>
    <line x1="66" y1="174" x2="246" y2="174" stroke="#93C5FD" stroke-opacity="0.45" stroke-width="1.8"/>
    <rect x="164" y="16" width="144" height="62" rx="16" fill="${accent}"/>
    <rect x="184" y="36" width="104" height="10" rx="5" fill="#0F172A" fill-opacity="0.85"/>
    <rect x="184" y="54" width="70" height="8" rx="4" fill="#0F172A" fill-opacity="0.55"/>
  </g>`
    case 'education':
    default:
      return `
  <g transform="translate(668 176)" opacity="0.94">
    <rect x="0" y="0" width="318" height="252" rx="22" fill="#FFFFFF" fill-opacity="0.1" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="2"/>
    <polygon points="159,46 266,94 159,142 52,94" fill="${accent}"/>
    <path d="M92,114 L92,174 C124,198 194,198 226,174 L226,114 L159,146 Z" fill="#FFFFFF" fill-opacity="0.88"/>
    <line x1="252" y1="100" x2="252" y2="168" stroke="#FDE68A" stroke-width="5" stroke-linecap="round"/>
    <circle cx="252" cy="176" r="10" fill="${accent}"/>
  </g>`
  }
}

export async function renderSvgFallbackPng(
  input: SvgPosterInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  await ensureWasm()
  const { buffers, family } = loadFallbackFonts(env)

  const c = input.creative
  const bgStart = safeHex(c?.bgStart, '#0F172A', true)
  const bgMid = safeHex(c?.bgMid, '#1E3A8A', true)
  const bgEnd = safeHex(c?.bgEnd, '#1D4ED8', true)
  const accent = safeHex(c?.accent, '#F59E0B', false)

  const org = escapeXml((input.orgName || 'PLACETFLOW').slice(0, 26).toUpperCase())
  const kicker = escapeXml((c?.kicker || 'THÔNG TIN CHÍNH THỨC').slice(0, 26).toUpperCase())
  const titleLines = wrapText(c?.headline || input.tieuDe || 'Thông báo mới', 18, 3).map(escapeXml)
  const subLines = wrapText(c?.subline || input.phuDe || '', 34, 2).map(escapeXml)
  const price = escapeXml((input.giaHienThi || '').slice(0, 28))
  const promoLines = wrapText(input.uuDai || c?.cta || 'Nhắn tin Messenger để nhận tư vấn chi tiết', 48, 2).map(escapeXml)
  const cta = escapeXml((c?.cta || 'Xác thực số liệu chính thức · Nhắn tin Messenger tư vấn ngay').slice(0, 68))
  const highlights = (c?.highlights ?? []).map((h) => String(h).trim()).filter(Boolean).slice(0, 3)
  const fontAttr = escapeXml(family)

  const titleSvg = titleLines
    .map((line, i) => `<text x="84" y="${262 + i * 68}" fill="#FFFFFF" font-family="${fontAttr}" font-size="52" font-weight="700">${line}</text>`)
    .join('\n  ')

  const subStartY = 262 + Math.max(1, titleLines.length) * 68 + 18
  const subSvg = subLines
    .map((line, i) => `<text x="84" y="${subStartY + i * 38}" fill="#E2E8F0" font-family="${fontAttr}" font-size="25">${line}</text>`)
    .join('\n  ')

  const highlightsStartY = Math.max(subStartY + subLines.length * 38 + 26, 488)
  const highlightsSvg = highlights.length
    ? highlights.map((item, idx) => {
        const y = highlightsStartY + idx * 54
        const clipped = escapeXml(item.slice(0, 56))
        return `<rect x="84" y="${y - 30}" width="912" height="44" rx="12" fill="#FFFFFF" fill-opacity="0.1"/>
  <circle cx="110" cy="${y - 8}" r="7" fill="${accent}"/>
  <text x="132" y="${y}" fill="#F8FAFC" font-family="${fontAttr}" font-size="23" font-weight="600">${clipped}</text>`
      }).join('\n  ')
    : ''

  const priceY = highlights.length ? 684 : 670
  const rightLabel = input.chiNhanh || input.hotline ? 'ĐỊA ĐIỂM &amp; HOTLINE' : 'TƯ VẤN TRỰC TIẾP'
  const rightLine1 = escapeXml((input.chiNhanh || 'Tư vấn lộ trình 1-1 miễn phí').slice(0, 30))
  const rightLine2 = escapeXml((input.hotline ? `Hotline: ${input.hotline}` : 'Nhắn tin Messenger ngay').slice(0, 30))
  const priceBlock = price
    ? `<rect x="84" y="${priceY}" width="440" height="114" rx="18" fill="#F8FAFC"/>
  <text x="114" y="${priceY + 38}" fill="#475569" font-family="${fontAttr}" font-size="18" font-weight="700">MỨC GIÁ CHÍNH THỨC</text>
  <text x="114" y="${priceY + 88}" fill="${bgStart}" font-family="${fontAttr}" font-size="40" font-weight="700">${price}</text>
  <rect x="548" y="${priceY}" width="448" height="114" rx="18" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-opacity="0.65" stroke-width="2"/>
  <text x="578" y="${priceY + 36}" fill="#FDE68A" font-family="${fontAttr}" font-size="18" font-weight="700">${rightLabel}</text>
  <text x="578" y="${priceY + 70}" fill="#FFFFFF" font-family="${fontAttr}" font-size="23" font-weight="700">${rightLine1}</text>
  <text x="578" y="${priceY + 98}" fill="#E2E8F0" font-family="${fontAttr}" font-size="20">${rightLine2}</text>`
    : ''

  const promoSvg = promoLines.length === 1
    ? `<text x="116" y="886" fill="#FEF3C7" font-family="${fontAttr}" font-size="25" font-weight="700">${promoLines[0]}</text>`
    : `<text x="116" y="872" fill="#FEF3C7" font-family="${fontAttr}" font-size="23" font-weight="700">${promoLines[0]}</text>
  <text x="116" y="902" fill="#FEF3C7" font-family="${fontAttr}" font-size="23" font-weight="700">${promoLines[1]}</text>`

  const artwork = c ? motifArtwork(c.motif, accent) : ''

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bgStart}"/>
      <stop offset="55%" stop-color="${bgMid}"/>
      <stop offset="100%" stop-color="${bgEnd}"/>
    </linearGradient>
    <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="#FDE68A"/>
    </linearGradient>
    <clipPath id="orgClip"><rect x="84" y="92" width="430" height="48" rx="24"/></clipPath>
    <clipPath id="kickerClip"><rect x="536" y="92" width="460" height="48" rx="24"/></clipPath>
  </defs>
  <rect width="1080" height="1080" fill="url(#bg)"/>
  <circle cx="960" cy="140" r="280" fill="#60A5FA" fill-opacity="0.14"/>
  <circle cx="140" cy="960" r="240" fill="${accent}" fill-opacity="0.12"/>
  <circle cx="920" cy="940" r="300" fill="${accent}" fill-opacity="0.11"/>
  <rect x="52" y="52" width="976" height="976" rx="34" fill="none" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="2"/>
  <g clip-path="url(#orgClip)">
    <rect x="84" y="92" width="430" height="48" rx="24" fill="#FFFFFF" fill-opacity="0.15"/>
    <text x="110" y="123" fill="#F8FAFC" font-family="${fontAttr}" font-size="19" font-weight="700">${org}</text>
  </g>
  <g clip-path="url(#kickerClip)">
    <rect x="536" y="92" width="460" height="48" rx="24" fill="${accent}" fill-opacity="0.22"/>
    <text x="564" y="123" fill="#FEF3C7" font-family="${fontAttr}" font-size="18" font-weight="700">${kicker}</text>
  </g>
  <rect x="84" y="176" width="110" height="8" rx="4" fill="url(#accentGrad)"/>
  ${artwork}
  ${titleSvg}
  ${subSvg}
  ${highlightsSvg}
  ${priceBlock}
  <rect x="84" y="836" width="912" height="84" rx="16" fill="#FFFFFF" fill-opacity="0.14"/>
  ${promoSvg}
  <text x="84" y="974" fill="#CBD5E1" font-family="${fontAttr}" font-size="21">${cta}</text>
</svg>`

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1080 },
    font: buffers.length
      ? { fontBuffers: buffers, defaultFontFamily: family }
      : { loadSystemFonts: true },
  })
  const rendered = resvg.render()
  const png = Buffer.from(rendered.asPng())
  rendered.free()
  resvg.free()
  return png
}

export type PosterResult = {
  buffer: Buffer
  nguon: 'ai' | 'svg'
  sha256: string
}

const sha256Hex = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex')

async function callGeminiNativeImage(
  prompt: string,
  model: string,
  apiKey: string,
  fetchFn: typeof fetch,
): Promise<Buffer> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
    }),
    signal: AbortSignal.timeout(35_000),
  })
  if (!res.ok) throw new Error(`Gemini Image HTTP ${res.status}`)
  const data = await res.json() as {
    predictions?: Array<{ bytesBase64Encoded?: string }>
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string }; inline_data?: { data?: string } }> } }>
  }
  const inlineB64 = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.inlineData?.data || p.inline_data?.data)
    .find(Boolean)
  const b64 = inlineB64 || data.predictions?.[0]?.bytesBase64Encoded
  if (!b64) throw new Error('Gemini Image returned empty image')
  return Buffer.from(b64, 'base64')
}

async function callGeminiImagen(
  prompt: string,
  env: NodeJS.ProcessEnv,
  fetchFn: typeof fetch,
): Promise<Buffer | null> {
  const apiKey = env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null
  const model = (env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image').trim()

  if (!model.startsWith('imagen-')) {
    try {
      return await callGeminiNativeImage(prompt, model, apiKey, fetchFn)
    } catch {
      // Fall through to Imagen 3 predict endpoint if native image model is unavailable for this key/region.
    }
  }

  const imagenModel = model.startsWith('imagen-') ? model : 'imagen-3.0-generate-002'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imagenModel)}:predict`
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio: '1:1' },
    }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`Gemini Imagen HTTP ${res.status}`)
  const data = await res.json() as { predictions?: Array<{ bytesBase64Encoded?: string }> }
  const b64 = data.predictions?.[0]?.bytesBase64Encoded
  if (!b64) throw new Error('Gemini Imagen returned empty image')
  return Buffer.from(b64, 'base64')
}

async function callOpenAiImage(
  prompt: string,
  env: NodeJS.ProcessEnv,
  fetchFn: typeof fetch,
): Promise<Buffer | null> {
  const apiKey = env.OPENAI_API_KEY?.trim()
  const model = env.OPENAI_IMAGE_MODEL?.trim()
  if (!apiKey || !model) return null
  const baseUrl = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
  const res = await fetchFn(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, prompt, size: '1024x1024', response_format: 'b64_json' }),
    signal: AbortSignal.timeout(25_000),
  })
  if (!res.ok) throw new Error(`OpenAI Image HTTP ${res.status}`)
  const data = await res.json() as { data?: Array<{ b64_json?: string }> }
  const b64 = data.data?.[0]?.b64_json
  if (!b64) throw new Error('OpenAI Image returned empty image')
  return Buffer.from(b64, 'base64')
}

async function thietKePosterBangGemini(
  input: SvgPosterInput & { moTaAnh: string },
  env: NodeJS.ProcessEnv,
  fetchFn: typeof fetch,
): Promise<PosterCreativeSpec | null> {
  if (!env.GEMINI_API_KEY?.trim()) return null
  const system = [
    'Bạn là Giám đốc Mỹ thuật (Art Director) thiết kế poster quảng cáo Facebook 1080x1080 chuyên nghiệp tại Việt Nam.',
    'Trả về DUY NHẤT JSON hợp lệ gồm các khóa:',
    '{"bgStart":"#0F172A","bgMid":"#1E3A8A","bgEnd":"#0284C7","accent":"#F59E0B","kicker":"nhãn chiến dịch ngắn tối đa 28 ký tự","headline":"tiêu đề nổi bật tiếng Việt tối đa 42 ký tự","subline":"dòng phụ súc tích tối đa 64 ký tự","highlights":["điểm nổi bật 1 tối đa 48 ký tự","điểm nổi bật 2","điểm nổi bật 3"],"cta":"lời kêu gọi ngắn tối đa 56 ký tự","motif":"education|tech|commerce|analytics|language"}',
    'QUY TẮC: bgStart/bgMid/bgEnd phải là màu tối sang trọng tương phản tốt với chữ trắng; TUYỆT ĐỐI KHÔNG tự bịa giá tiền, phần trăm giảm giá hay số điện thoại vào highlights/headline.',
  ].join('\n')
  const user = [
    `Thương hiệu: ${input.orgName || 'PlacetFlow'}`,
    `Tiêu đề: ${input.tieuDe}`,
    `Phụ đề: ${input.phuDe}`,
    `Giá EKG tham chiếu (đã hiển thị riêng, không lặp sai): ${input.giaHienThi || 'Liên hệ'}`,
    `Ưu đãi EKG: ${input.uuDai || 'Không'}`,
    `Định hướng hình ảnh: ${input.moTaAnh}`,
  ].join('\n')

  const raw = await callGeminiText(system, user, { env, fetch: fetchFn, json: true, temperature: 0.85, timeoutMs: 15_000 })
  if (!raw) return null
  const m = /\{[\s\S]*\}/.exec(raw)
  if (!m) return null
  const parsed = JSON.parse(m[0]) as Record<string, unknown>
  const motifRaw = String(parsed.motif ?? '').trim()
  const motif = (['education', 'tech', 'commerce', 'analytics', 'language'] as const).includes(motifRaw as 'education')
    ? (motifRaw as PosterCreativeSpec['motif'])
    : 'education'
  return {
    bgStart: typeof parsed.bgStart === 'string' ? parsed.bgStart : undefined,
    bgMid: typeof parsed.bgMid === 'string' ? parsed.bgMid : undefined,
    bgEnd: typeof parsed.bgEnd === 'string' ? parsed.bgEnd : undefined,
    accent: typeof parsed.accent === 'string' ? parsed.accent : undefined,
    kicker: typeof parsed.kicker === 'string' ? parsed.kicker.trim() : undefined,
    headline: typeof parsed.headline === 'string' ? parsed.headline.trim() : undefined,
    subline: typeof parsed.subline === 'string' ? parsed.subline.trim() : undefined,
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights.map((x) => String(x).trim()).filter(Boolean).slice(0, 3) : [],
    cta: typeof parsed.cta === 'string' ? parsed.cta.trim() : undefined,
    motif,
  }
}

export async function vePosterHoacFallback(
  input: SvgPosterInput & { moTaAnh: string },
  deps: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; log?: AiLogger } = {},
): Promise<PosterResult> {
  const env = deps.env ?? process.env
  const fetchFn = deps.fetch ?? fetch

  try {
    const aiBuf = (await callGeminiImagen(input.moTaAnh, env, fetchFn))
      ?? (await callOpenAiImage(input.moTaAnh, env, fetchFn))
    if (aiBuf && aiBuf.length > 100) {
      return { buffer: aiBuf, nguon: 'ai', sha256: sha256Hex(aiBuf) }
    }
  } catch (err) {
    deps.log?.warn?.({ err: (err as Error).message }, 'truyen-thong: Image AI unavailable, trying Gemini AI poster designer')
  }

  // Tier 2: Gemini AI Art Director designs a bespoke vector campaign poster (works on free GEMINI_API_KEY).
  if (env.GEMINI_API_KEY?.trim()) {
    try {
      const creative = await thietKePosterBangGemini(input, env, fetchFn)
      if (creative && (creative.headline || creative.highlights?.length)) {
        const designed = await renderSvgFallbackPng({ ...input, creative }, env)
        return { buffer: designed, nguon: 'ai', sha256: sha256Hex(designed) }
      }
    } catch (err) {
      deps.log?.warn?.({ err: (err as Error).message }, 'truyen-thong: Gemini poster designer failed, falling back to deterministic SVG')
    }
  }

  const fallback = await renderSvgFallbackPng(input, env)
  return { buffer: fallback, nguon: 'svg', sha256: sha256Hex(fallback) }
}

export type BaoGiaTrichXuat = {
  title?: string
  soTien?: number
  mstNcc?: string
  nhaCungCap?: string
  note?: string
}

const QUOTE_PROMPT = [
  'Hãy đọc báo giá / hóa đơn sau và trả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm markdown) với các khóa:',
  '{"title": "tên nội dung mua sắm ngắn gọn", "soTien": 45000000, "mstNcc": "mã số thuế chỉ gồm chữ số", "nhaCungCap": "tên nhà cung cấp", "note": "tóm tắt hạng mục chính"}',
  'Nếu trường nào không rõ thì bỏ qua hoặc để chuỗi rỗng. soTien phải là số nguyên VNĐ.',
].join('\n')

function parseQuoteJson(raw: string): BaoGiaTrichXuat {
  const m = /\{[\s\S]*\}/.exec(raw)
  if (!m) return {}
  try {
    const obj = JSON.parse(m[0]) as Record<string, unknown>
    const out: BaoGiaTrichXuat = {}
    if (typeof obj.title === 'string' && obj.title.trim()) out.title = obj.title.trim().slice(0, 200)
    if (typeof obj.nhaCungCap === 'string' && obj.nhaCungCap.trim()) out.nhaCungCap = obj.nhaCungCap.trim().slice(0, 200)
    if (typeof obj.note === 'string' && obj.note.trim()) out.note = obj.note.trim().slice(0, 500)
    if (typeof obj.mstNcc === 'string' || typeof obj.mstNcc === 'number') {
      const mst = String(obj.mstNcc).replace(/[^\d-]/g, '').trim()
      if (mst.length >= 10 && mst.length <= 14) out.mstNcc = mst
    }
    const rawAmt = obj.soTien
    if (typeof rawAmt === 'number' && Number.isFinite(rawAmt) && rawAmt > 0) {
      out.soTien = Math.round(rawAmt)
    } else if (typeof rawAmt === 'string') {
      const digits = rawAmt.replace(/[^\d]/g, '')
      if (digits) {
        const n = Number(digits)
        if (Number.isSafeInteger(n) && n > 0) out.soTien = n
      }
    }
    return out
  } catch {
    return {}
  }
}

function fallbackQuoteFromText(text: string): BaoGiaTrichXuat {
  const out: BaoGiaTrichXuat = {}
  const mstMatch = /(?:mst|mã\s*số\s*thuế)\s*[:#\-]?\s*(\d{10}(?:-\d{3})?)/iu.exec(text)
    ?? /(?<!\d)(9\d{9}|0\d{9})(?!\d)/.exec(text)
  if (mstMatch?.[1]) out.mstNcc = mstMatch[1]

  const amounts = tachSoTienVnd(text)
  if (amounts.length) {
    out.soTien = Math.max(...amounts.map((a) => a.value))
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 4)
  const supplier = lines.find((l) => /công ty|cty|tnhh|cổ phần/iu.test(l))
  if (supplier) out.nhaCungCap = supplier.slice(0, 160)
  const titleLine = lines.find((l) => /báo giá|mua|cung cấp|dịch vụ|thiết bị|phần mềm/iu.test(l)) ?? lines[0]
  if (titleLine) out.title = titleLine.slice(0, 160)
  if (lines.length) out.note = lines.slice(0, 4).join(' · ').slice(0, 400)
  return out
}

export async function docBaoGiaBangVision(
  input: { buffer?: Buffer; mimeType: string; textHint?: string },
  deps: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; chat?: ChatFn; log?: AiLogger } = {},
): Promise<BaoGiaTrichXuat> {
  const env = deps.env ?? process.env
  const fetchFn = deps.fetch ?? fetch
  const isImage = /^image\/(png|jpeg|jpg|webp)$/i.test(input.mimeType)

  if (isImage && input.buffer?.length) {
    const b64 = input.buffer.toString('base64')
    const geminiKey = env.GEMINI_API_KEY?.trim()
    if (geminiKey) {
      try {
        const model = (env.GEMINI_VISION_MODEL || 'gemini-3.5-flash-lite').trim()
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
        const res = await fetchFn(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: QUOTE_PROMPT },
                { inline_data: { mime_type: input.mimeType, data: b64 } },
              ],
            }],
          }),
          signal: AbortSignal.timeout(25_000),
        })
        if (res.ok) {
          const body = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
          const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n') ?? ''
          const parsed = parseQuoteJson(text)
          if (Object.keys(parsed).length) return parsed
        }
      } catch (err) {
        deps.log?.warn?.({ err: (err as Error).message }, 'vision quote: Gemini Vision failed')
      }
    }

    const openaiKey = env.OPENAI_API_KEY?.trim()
    if (openaiKey) {
      try {
        const model = (env.OPENAI_VISION_MODEL || env.OPENAI_MODEL || 'gpt-4o-mini').trim()
        const baseUrl = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
        const res = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
          body: JSON.stringify({
            model,
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: QUOTE_PROMPT },
                { type: 'image_url', image_url: { url: `data:${input.mimeType};base64,${b64}` } },
              ],
            }],
          }),
          signal: AbortSignal.timeout(25_000),
        })
        if (res.ok) {
          const body = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
          const text = body.choices?.[0]?.message?.content ?? ''
          const parsed = parseQuoteJson(text)
          if (Object.keys(parsed).length) return parsed
        }
      } catch (err) {
        deps.log?.warn?.({ err: (err as Error).message }, 'vision quote: OpenAI Vision failed')
      }
    }
  }

  const textHint = (input.textHint ?? '').trim()
  if (textHint) {
    if (deps.chat) {
      try {
        const reply = await deps.chat(
          [
            { role: 'system', content: QUOTE_PROMPT },
            { role: 'user', content: textHint.slice(0, 6000) },
          ],
          undefined,
          { feature: 'doc-bao-gia', log: deps.log, timeoutMs: 20_000 },
        )
        const parsed = parseQuoteJson(String(reply?.content ?? ''))
        if (Object.keys(parsed).length) return parsed
      } catch (err) {
        deps.log?.warn?.({ err: (err as Error).message }, 'vision quote: text LLM extraction failed')
      }
    }
    return fallbackQuoteFromText(textHint)
  }

  return {}
}

export type PhanTichVideoInput = SinhBaiInput & {
  videoBuffer: Buffer
  mimeType: string
  fileName?: string
  thoiLuongGiay?: number
}

export type PhanTichVideoOutput = {
  banA: string
  banB: string
  tomTatNoiDung: string
  cues: VideoZoomCue[]
  nguonPhanTich: 'gemini' | 'fallback'
}

export function chuanHoaZoomCues(raw: unknown): VideoZoomCue[] {
  if (!Array.isArray(raw)) return []
  const out: VideoZoomCue[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const startRaw = Number(o.startSec ?? o.start_sec ?? o.start ?? NaN)
    const endRaw = Number(o.endSec ?? o.end_sec ?? o.end ?? NaN)
    if (!Number.isFinite(startRaw) || startRaw < 0) continue
    const startSec = Math.round(startRaw * 10) / 10
    const endSec = Math.round(Math.max(startSec + 1.5, Number.isFinite(endRaw) ? endRaw : startSec + 3.5) * 10) / 10
    const fxRaw = Number(o.focusX ?? o.focus_x ?? 50)
    const fyRaw = Number(o.focusY ?? o.focus_y ?? 45)
    const zoomRaw = Number(o.zoom ?? 1.38)
    const focusX = Math.round(Math.min(85, Math.max(15, Number.isFinite(fxRaw) ? fxRaw : 50)))
    const focusY = Math.round(Math.min(85, Math.max(15, Number.isFinite(fyRaw) ? fyRaw : 45)))
    const zoom = Math.round(Math.min(1.85, Math.max(1.15, Number.isFinite(zoomRaw) ? zoomRaw : 1.38)) * 100) / 100
    const nhan = String(o.nhan ?? o.label ?? o.title ?? 'Điểm nhấn quan trọng').trim().slice(0, 70) || 'Điểm nhấn quan trọng'
    const lyDo = String(o.lyDo ?? o.ly_do ?? o.reason ?? '').trim().slice(0, 160)
    out.push({ startSec, endSec, focusX, focusY, zoom, nhan, ...(lyDo ? { lyDo } : {}) })
  }
  return out.sort((a, b) => a.startSec - b.startSec).slice(0, 6)
}

export function taoZoomCuesDuPhong(durationSec?: number): VideoZoomCue[] {
  const dur = Number.isFinite(durationSec) && (durationSec ?? 0) >= 6 ? Number(durationSec) : 15
  const s1 = Math.round(dur * 0.1 * 10) / 10
  const e1 = Math.round(Math.min(dur - 0.5, s1 + Math.max(2.5, dur * 0.2)) * 10) / 10
  const s2 = Math.round(dur * 0.42 * 10) / 10
  const e2 = Math.round(Math.min(dur - 0.5, s2 + Math.max(2.8, dur * 0.22)) * 10) / 10
  const s3 = Math.round(dur * 0.75 * 10) / 10
  const e3 = Math.round(Math.min(dur, s3 + Math.max(2.5, dur * 0.2)) * 10) / 10
  return [
    { startSec: s1, endSec: e1, focusX: 50, focusY: 42, zoom: 1.32, nhan: 'Hook mở đầu nổi bật', lyDo: 'Thu hút ánh nhìn 3 giây đầu tiên' },
    { startSec: s2, endSec: e2, focusX: 55, focusY: 48, zoom: 1.45, nhan: 'Cận cảnh điểm nhấn chính', lyDo: 'Nhấn mạnh chi tiết cốt lõi trong khung hình' },
    { startSec: s3, endSec: e3, focusX: 50, focusY: 55, zoom: 1.28, nhan: 'Kêu gọi hành động & Ưu đãi', lyDo: 'Tập trung vào thông điệp kết thúc video' },
  ]
}

async function uploadGeminiVideoFile(
  buffer: Buffer,
  mimeType: string,
  displayName: string,
  apiKey: string,
  fetchFn: typeof fetch,
): Promise<string | null> {
  const boundary = `pf_video_${Date.now()}`
  const metaPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ file: { display_name: displayName } })}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8',
  )
  const tailPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8')
  const payload = Buffer.concat([metaPart, buffer, tailPart])

  const upRes = await fetchFn('https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=multipart', {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: new Uint8Array(payload),
    signal: AbortSignal.timeout(45_000),
  })
  if (!upRes.ok) return null
  const upData = await upRes.json() as { file?: { name?: string; uri?: string; state?: string } }
  const uri = upData.file?.uri
  const name = upData.file?.name
  if (!uri || !name) return null
  if (upData.file?.state === 'ACTIVE') return uri

  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 2000))
    const stRes = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/${name}`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(10_000),
    })
    if (!stRes.ok) break
    const stData = await stRes.json() as { state?: string; uri?: string }
    if (stData.state === 'ACTIVE') return stData.uri ?? uri
    if (stData.state === 'FAILED') return null
  }
  return uri
}

export async function phanTichVideoVaSinhCaption(
  input: PhanTichVideoInput,
  deps: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; log?: AiLogger } = {},
): Promise<PhanTichVideoOutput> {
  const env = deps.env ?? process.env
  const fetchFn = deps.fetch ?? fetch
  const apiKey = env.GEMINI_API_KEY?.trim() || ''

  const fallbackDraft = taoBanAbDuPhong(input)
  const fallbackResult: PhanTichVideoOutput = {
    banA: fallbackDraft.banA,
    banB: fallbackDraft.banB,
    tomTatNoiDung: `Video giới thiệu ${input.sanPham[0]?.ten || input.brief} (${input.fileName || 'video'}) — đã tạo 3 mốc Auto-Zoom nổi bật tự động.`,
    cues: taoZoomCuesDuPhong(input.thoiLuongGiay),
    nguonPhanTich: 'fallback',
  }
  if (!apiKey || !input.videoBuffer.length) return fallbackResult

  const spLines = input.sanPham.map((sp) =>
    `- [${sp.id}] ${sp.ten} | Giá: ${sp.giaHienThi || 'Liên hệ'} | Ưu đãi: ${sp.uuDai || 'Không'} | Chi nhánh: ${sp.chiNhanh || '-'} | Hotline: ${sp.hotline || '-'}`,
  ).join('\n')
  const qcLines = input.quyChe.map((q) => `- ${q.ref}${q.tieuDe ? ` (${q.tieuDe})` : ''}: ${q.noiDung}`).join('\n')
  const skill = input.skill
  const skillHint = skill
    ? `SKILL NỀN TẢNG: ${skill.ten} (${skill.nen_tang.toUpperCase()}) · ${skill.huong_dan_ai}${skill.cau_truc ? ` · Cấu trúc: ${skill.cau_truc}` : ''}`
    : ''

  const prompt = [
    'Bạn là Đạo diễn Video Marketing & Chuyên gia Content AI. Hãy XEM KỸ toàn bộ video đính kèm (hình ảnh, chữ trên màn hình, hành động và lời nói nếu có).',
    'Nhiệm vụ 1: Tóm tắt ngắn gọn 1–2 câu nội dung thật sự diễn ra trong video (tiếng Việt).',
    'Nhiệm vụ 2: Viết 2 phương án caption bài đăng (ban_a trực diện chuyển đổi, ban_b kể chuyện gần gũi) BÁM SÁT diễn biến video và tuân thủ TUYỆT ĐỐI số liệu đối chiếu EKG (giá VND, %, hotline, chi nhánh). KHÔNG bịa số, KHÔNG dùng từ cấm, KHÔNG xưng thương hiệu là "EKG".',
    'Nhiệm vụ 3: Đề xuất 3 đến 5 mốc giây quan trọng trong video để hệ thống bật hiệu ứng Auto-Zoom (phóng to cận cảnh mượt vào chủ thể/chi tiết đắt giá). Mỗi mốc gồm start_sec, end_sec, focus_x (15-85%), focus_y (15-85%), zoom (1.2-1.75), nhan (tiêu đề ngắn tối đa 50 ký tự), ly_do.',
    `Tên thương hiệu / Fanpage: ${input.tenThuongHieu || 'Thương hiệu'}`,
    `Brief: ${input.brief}`,
    `Giọng văn: ${input.giongVan}`,
    skillHint,
    `Từ cấm tuyệt đối: ${input.tuCam.join('; ') || 'Không'}`,
    `Dữ liệu EKG đối chiếu:\n${spLines || '(Không bịa giá/SĐT/%)'}`,
    qcLines ? `Quy chế:\n${qcLines}` : '',
    input.thoiLuongGiay ? `Thời lượng video thực tế: khoảng ${Math.round(input.thoiLuongGiay)} giây (các mốc start_sec/end_sec phải nằm gọn trong thời lượng này).` : '',
    'Trả về DUY NHẤT JSON hợp lệ:',
    '{"tom_tat_video":"...","ban_a":"...","ban_b":"...","zoom_cues":[{"start_sec":1.5,"end_sec":4.5,"focus_x":50,"focus_y":42,"zoom":1.4,"nhan":"...","ly_do":"..."}]}',
  ].filter(Boolean).join('\n')

  try {
    let mediaPart: Record<string, unknown>
    if (input.videoBuffer.length <= 12 * 1024 * 1024) {
      mediaPart = {
        inlineData: {
          mimeType: input.mimeType,
          data: input.videoBuffer.toString('base64'),
        },
      }
    } else {
      const fileUri = await uploadGeminiVideoFile(
        input.videoBuffer,
        input.mimeType,
        input.fileName || 'marketing-video.mp4',
        apiKey,
        fetchFn,
      )
      if (!fileUri) return fallbackResult
      mediaPart = { fileData: { mimeType: input.mimeType, fileUri } }
    }

    const configured = (env.GEMINI_VISION_MODEL || env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite').trim()
    const candidates = [configured, ...GEMINI_TEXT_FALLBACKS.filter((m) => m !== configured)]

    for (const model of candidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [mediaPart, { text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.6 },
        }),
        signal: AbortSignal.timeout(55_000),
      })
      if (!res.ok) {
        if (res.status === 404 || res.status === 503) continue
        deps.log?.warn?.({ status: res.status, model }, 'video AI: Gemini returned non-OK')
        break
      }
      const data = await res.json() as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      }
      const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? ''
      const m = /\{[\s\S]*\}/.exec(rawText)
      if (!m) continue
      const parsed = JSON.parse(m[0]) as {
        tom_tat_video?: string
        ban_a?: string
        ban_b?: string
        zoom_cues?: unknown
      }
      const banA = String(parsed.ban_a ?? '').trim()
      const banB = String(parsed.ban_b ?? '').trim()
      const cues = chuanHoaZoomCues(parsed.zoom_cues)
      if (banA && banB) {
        return {
          banA,
          banB,
          tomTatNoiDung: String(parsed.tom_tat_video ?? '').trim() || fallbackResult.tomTatNoiDung,
          cues: cues.length ? cues : taoZoomCuesDuPhong(input.thoiLuongGiay),
          nguonPhanTich: 'gemini',
        }
      }
    }
  } catch (err) {
    deps.log?.warn?.({ err: (err as Error).message }, 'video AI: Gemini analysis failed, using fallback cues')
  }

  return fallbackResult
}
