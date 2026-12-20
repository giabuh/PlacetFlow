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
      paths: ['C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\seguisb.ttf', 'C:\\Windows\\Fonts\\segoeuib.ttf'],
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
  if (!words.length || maxLines <= 0) return []
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    const next = current ? `${current} ${w}` : w
    if (next.length <= maxChars) {
      current = next
    } else if (!current) {
      lines.push(`${w.slice(0, Math.max(1, maxChars - 1))}…`)
      if (lines.length === maxLines) return lines
    } else {
      lines.push(current)
      if (lines.length === maxLines) {
        const last = lines[maxLines - 1]
        lines[maxLines - 1] = last.length >= maxChars
          ? `${last.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
          : `${last}…`
        return lines
      }
      current = w.length <= maxChars ? w : `${w.slice(0, Math.max(1, maxChars - 1))}…`
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines.slice(0, maxLines)
}

function clipText(text: string, maxChars: number): string {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (clean.length <= maxChars) return clean
  const slice = clean.slice(0, Math.max(1, maxChars - 1))
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxChars * 0.6) ? slice.slice(0, lastSpace) : slice
  return `${cut.trimEnd()}…`
}

function normalizeCmp(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi-VN')
}

function estimateTextWidth(text: string, fontSize: number, weight = 400): number {
  let units = 0
  for (const ch of text) {
    if ('ilI|.,:\'· '.includes(ch)) units += 0.34
    else if ('MW@#%Đ'.includes(ch)) units += 0.84
    else if (ch >= '0' && ch <= '9') units += 0.6
    else if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) units += 0.68
    else units += 0.56
  }
  const boldFactor = weight >= 800 ? 1.12 : weight >= 700 ? 1.08 : 1
  return Math.ceil(units * fontSize * boldFactor)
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
  photoBuffer?: Buffer
  photoMime?: string
}

export type PosterStockAsset = 'bg-ielts-class.jpg' | 'bg-coding-class.jpg' | 'bg-commerce-team.jpg'

const TECH_THEME_RE =
  /(?<![\p{L}\p{N}])(?:tech|code|coding|web|website|ai|fullstack|full-stack|backend|frontend|devops|data|python|sql|javascript|typescript|react|node\.?js|analytics|software|developer|bootcamp)(?![\p{L}\p{N}])|lập\s*trình|phân\s*tích\s*dữ\s*liệu|công\s*nghệ|phần\s*mềm|trí\s*tuệ\s*nhân\s*tạo|khoa\s*học\s*dữ\s*liệu/iu

const EDU_THEME_RE =
  /(?<![\p{L}\p{N}])(?:ielts|toeic|toefl|english|education|language|academy)(?![\p{L}\p{N}])|tiếng\s*anh|anh\s*ngữ|giao\s*tiếp|kh(?:óa|oá)\s*học|học\s*viên|tuyển\s*sinh|đào\s*tạo|lớp\s*học|học\s*phí/iu

const COMMERCE_THEME_RE =
  /(?<![\p{L}\p{N}])(?:commerce|retail|warehouse|business|pos|crm|erp)(?![\p{L}\p{N}])|quản\s*lý\s*kho|bán\s*hàng|bán\s*lẻ|doanh\s*nghiệp|thương\s*mại|cửa\s*hàng|gói\s*kho/iu

export function chonAnhNenPoster(
  input: Pick<SvgPosterInput, 'tieuDe' | 'phuDe' | 'creative'>,
): PosterStockAsset {
  const text = `${input.tieuDe ?? ''} ${input.phuDe ?? ''}`.trim()
  if (TECH_THEME_RE.test(text)) return 'bg-coding-class.jpg'
  if (EDU_THEME_RE.test(text)) return 'bg-ielts-class.jpg'
  if (COMMERCE_THEME_RE.test(text)) return 'bg-commerce-team.jpg'

  const motif = input.creative?.motif
  if (motif === 'tech' || motif === 'analytics') return 'bg-coding-class.jpg'
  if (motif === 'education' || motif === 'language') return 'bg-ielts-class.jpg'
  return 'bg-commerce-team.jpg'
}

const PNG_MAGIC_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const cachedPhotoDataUri = new Map<PosterStockAsset, string | null>()

function detectResvgPhotoMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/gif' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC_BYTES)) return 'image/png'
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif'
  return null
}

function loadStockPhotoDataUri(fileName: PosterStockAsset): string | null {
  if (cachedPhotoDataUri.has(fileName)) return cachedPhotoDataUri.get(fileName) ?? null
  try {
    const fileUrl = new URL(`./assets/${fileName}`, import.meta.url)
    const buf = readFileSync(fileUrl)
    if (!buf.length) {
      cachedPhotoDataUri.set(fileName, null)
      return null
    }
    const uri = `data:image/jpeg;base64,${buf.toString('base64')}`
    cachedPhotoDataUri.set(fileName, uri)
    return uri
  } catch {
    cachedPhotoDataUri.set(fileName, null)
    return null
  }
}

function resolvePhotoDataUri(input: SvgPosterInput): string | null {
  if (input.photoBuffer?.length) {
    const detected = detectResvgPhotoMime(input.photoBuffer)
    if (detected) {
      return `data:${detected};base64,${input.photoBuffer.toString('base64')}`
    }
  }
  return loadStockPhotoDataUri(chonAnhNenPoster(input))
}

export function buildBanner1PosterSvg(
  input: SvgPosterInput,
  family: string,
  photoDataUri: string | null,
): string {
  const fontAttr = escapeXml(family)
  const c = input.creative

  // 1. Top-left brand wordmark
  const orgRaw = (input.orgName || 'PLACETFLOW').trim() || 'PLACETFLOW'
  const orgCmp = normalizeCmp(orgRaw)
  const orgDisplay = clipText(orgRaw, 26).toUpperCase()
  const orgXml = escapeXml(orgDisplay)

  // 2. Top-right light pill — ONLY shown when a short kicker/branch exists and is NOT equal to orgName
  const pillCandidate = [c?.kicker, input.chiNhanh]
    .map((v) => String(v ?? '').trim())
    .find((v) => v.length > 0 && normalizeCmp(v) !== orgCmp)
  const pillText = pillCandidate ? clipText(pillCandidate, 26) : ''
  let pillFontSize = 24
  if (pillText) {
    if (estimateTextWidth(pillText, 24, 700) + 56 > 440) pillFontSize = 20
    if (estimateTextWidth(pillText, pillFontSize, 700) + 56 > 440) pillFontSize = 18
  }
  const pillWidth = pillText
    ? Math.min(440, Math.max(148, estimateTextWidth(pillText, pillFontSize, 700) + 56))
    : 0
  const pillTextY = Math.round(74 + pillFontSize * 0.34)
  const pillX = pillText ? 1016 - pillWidth : 1016
  const brandClipWidth = pillText ? Math.max(240, pillX - 64 - 24) : 952

  const pillSvg = pillText
    ? `<g clip-path="url(#pillClip)">
    <rect x="${pillX}" y="50" width="${pillWidth}" height="52" rx="26" fill="#0F172A" fill-opacity="0.22"/>
    <rect x="${pillX}" y="48" width="${pillWidth}" height="52" rx="26" fill="#FFFFFF" fill-opacity="0.95"/>
    <text x="${Math.round(pillX + pillWidth / 2)}" y="${pillTextY}" text-anchor="middle" fill="#0F172A" font-family="${fontAttr}" font-size="${pillFontSize}" font-weight="700">${escapeXml(pillText)}</text>
  </g>`
    : ''

  // 3. Bottom-up layout (y = 950..1016 bottom bar, y = 918 hairline divider, y = 876 subtitle, headline above)
  const dividerY = 918
  const priceRaw = (input.giaHienThi || '').trim()
  const hotlineRaw = (input.hotline || '').trim()
  const ctaRaw = (c?.cta || '').trim()
  const promoRaw = (input.uuDai || '').trim()

  let leftText = ''
  let leftFontSize = 58
  let leftBaselineY = 1002
  let usedHotlineInBar = false
  if (priceRaw) {
    leftText = clipText(priceRaw, 22)
    leftFontSize = leftText.length > 14 ? 48 : 58
    leftBaselineY = 1002
  } else if (hotlineRaw) {
    leftText = clipText(`Hotline ${hotlineRaw}`, 26)
    leftFontSize = 40
    leftBaselineY = 998
    usedHotlineInBar = true
  } else if (ctaRaw) {
    leftText = clipText(ctaRaw, 30)
    leftFontSize = 34
    leftBaselineY = 996
  }

  if (leftText) {
    const maxLeftWidth = promoRaw ? 600 : 940
    const initialLeftWidth = estimateTextWidth(leftText, leftFontSize, 800)
    if (initialLeftWidth > maxLeftWidth) {
      leftFontSize = Math.max(28, Math.floor((leftFontSize * maxLeftWidth) / initialLeftWidth))
    }
  }

  const leftBarSvg = leftText
    ? `<text x="66" y="${leftBaselineY + 2}" fill="#0F172A" fill-opacity="0.5" font-family="${fontAttr}" font-size="${leftFontSize}" font-weight="800">${escapeXml(leftText)}</text>
  <text x="64" y="${leftBaselineY}" fill="#FFFFFF" font-family="${fontAttr}" font-size="${leftFontSize}" font-weight="800">${escapeXml(leftText)}</text>`
    : ''

  let rightBarSvg = ''
  if (promoRaw) {
    const promoClipped = clipText(promoRaw, 34)
    const leftWidth = leftText ? estimateTextWidth(leftText, leftFontSize, 800) : 0
    const availRight = leftWidth > 0 ? Math.max(260, 952 - leftWidth - 36) : 952
    if (estimateTextWidth(promoClipped, 30, 700) <= availRight) {
      const xml = escapeXml(promoClipped)
      rightBarSvg = `<text x="1017" y="1000" text-anchor="end" fill="#0F172A" fill-opacity="0.45" font-family="${fontAttr}" font-size="30" font-weight="700">${xml}</text>
  <text x="1016" y="998" text-anchor="end" fill="#FDE68A" font-family="${fontAttr}" font-size="30" font-weight="700">${xml}</text>`
    } else if (estimateTextWidth(promoClipped, 26, 700) <= availRight) {
      const xml = escapeXml(promoClipped)
      rightBarSvg = `<text x="1017" y="1000" text-anchor="end" fill="#0F172A" fill-opacity="0.45" font-family="${fontAttr}" font-size="26" font-weight="700">${xml}</text>
  <text x="1016" y="998" text-anchor="end" fill="#FDE68A" font-family="${fontAttr}" font-size="26" font-weight="700">${xml}</text>`
    } else {
      const maxCharsPerLine = Math.max(10, Math.floor(availRight / (26 * 0.68)))
      const promoLines = wrapText(promoClipped, maxCharsPerLine, 2)
      if (promoLines.length >= 2) {
        rightBarSvg = promoLines.map((line, i) => {
          const y = i === 0 ? 968 : 1002
          const xml = escapeXml(line)
          return `<text x="1017" y="${y + 2}" text-anchor="end" fill="#0F172A" fill-opacity="0.45" font-family="${fontAttr}" font-size="26" font-weight="700">${xml}</text>
  <text x="1016" y="${y}" text-anchor="end" fill="#FDE68A" font-family="${fontAttr}" font-size="26" font-weight="700">${xml}</text>`
        }).join('\n  ')
      } else if (promoLines.length === 1) {
        const xml = escapeXml(promoLines[0])
        rightBarSvg = `<text x="1017" y="1000" text-anchor="end" fill="#0F172A" fill-opacity="0.45" font-family="${fontAttr}" font-size="26" font-weight="700">${xml}</text>
  <text x="1016" y="998" text-anchor="end" fill="#FDE68A" font-family="${fontAttr}" font-size="26" font-weight="700">${xml}</text>`
      }
    }
  }

  // Concise 1-line subtitle at y = 876
  const subBase = (c?.subline || input.phuDe || '').trim()
  const subParts: string[] = subBase ? [subBase] : []
  const branchRaw = (input.chiNhanh || '').trim()
  const branchInPill = Boolean(pillText && branchRaw && normalizeCmp(pillText) === normalizeCmp(branchRaw))
  if (branchRaw && !branchInPill && !normalizeCmp(subParts.join(' ')).includes(normalizeCmp(branchRaw))) {
    const candidate = [...subParts, branchRaw].join(' · ')
    if (subParts.length === 0 || candidate.length <= 58) subParts.push(branchRaw)
  }
  if (hotlineRaw && !usedHotlineInBar && !normalizeCmp(subParts.join(' ')).includes(normalizeCmp(hotlineRaw))) {
    const hotlinePart = `Hotline ${hotlineRaw}`
    const candidate = [...subParts, hotlinePart].join(' · ')
    if (subParts.length === 0 || candidate.length <= 58) subParts.push(hotlinePart)
  }
  const subtitleText = subParts.length ? clipText(subParts.join(' · '), 58) : ''
  const subtitleY = 876
  const subtitleFontSize = subtitleText && estimateTextWidth(subtitleText, 28) > 940 ? 25 : 28
  const subtitleSvg = subtitleText
    ? `<text x="65" y="${subtitleY + 2}" fill="#0F172A" fill-opacity="0.48" font-family="${fontAttr}" font-size="${subtitleFontSize}" font-weight="500">${escapeXml(subtitleText)}</text>
  <text x="64" y="${subtitleY}" fill="#F1F5F9" font-family="${fontAttr}" font-size="${subtitleFontSize}" font-weight="500">${escapeXml(subtitleText)}</text>`
    : ''

  // Headline positioned dynamically above subtitle with 26px clearance
  const headlineRaw = (c?.headline || input.tieuDe || 'Thông báo mới').trim()
  const headlineLines = wrapText(headlineRaw, 22, 2)
  const baseHeadlineSize = headlineLines.length <= 1 ? 68 : 62
  const maxHeadlineWidth = Math.max(1, ...headlineLines.map((l) => estimateTextWidth(l, baseHeadlineSize, 800)))
  const headlineFontSize = maxHeadlineWidth > 944
    ? Math.max(46, Math.floor((baseHeadlineSize * 944) / maxHeadlineWidth))
    : baseHeadlineSize
  const headlineLineHeight = Math.round(headlineFontSize * 1.22)
  const headlineLastBaseline = subtitleText
    ? subtitleY - subtitleFontSize - 26
    : dividerY - 42

  const headlineSvg = headlineLines.map((line, i) => {
    const y = headlineLastBaseline - (headlineLines.length - 1 - i) * headlineLineHeight
    const xml = escapeXml(line)
    return `<text x="66" y="${y + 3}" fill="#0F172A" fill-opacity="0.52" font-family="${fontAttr}" font-size="${headlineFontSize}" font-weight="800">${xml}</text>
  <text x="64" y="${y}" fill="#FFFFFF" font-family="${fontAttr}" font-size="${headlineFontSize}" font-weight="800">${xml}</text>`
  }).join('\n  ')

  const photoLayer = photoDataUri
    ? `<image href="${escapeXml(photoDataUri)}" x="0" y="0" width="1080" height="1080" preserveAspectRatio="xMidYMid slice"/>`
    : ''

  const showDivider = Boolean(leftText || rightBarSvg)
  const dividerSvg = showDivider
    ? `<line x1="64" y1="${dividerY}" x2="1016" y2="${dividerY}" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="2"/>`
    : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <defs>
    <linearGradient id="fallbackSlate" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="55%" stop-color="#1E293B"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
    <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0F172A" stop-opacity="0.58"/>
      <stop offset="22%" stop-color="#0F172A" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="bottomScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="42%" stop-color="#0F172A" stop-opacity="0"/>
      <stop offset="62%" stop-color="#0F172A" stop-opacity="0.68"/>
      <stop offset="80%" stop-color="#0F172A" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#0F172A" stop-opacity="0.97"/>
    </linearGradient>
    <clipPath id="brandClip"><rect x="64" y="40" width="${brandClipWidth}" height="72"/></clipPath>
    ${pillText ? `<clipPath id="pillClip"><rect x="${pillX}" y="46" width="${pillWidth}" height="60" rx="26"/></clipPath>` : ''}
  </defs>
  <rect x="0" y="0" width="1080" height="1080" fill="url(#fallbackSlate)"/>
  ${photoLayer}
  <rect x="0" y="0" width="1080" height="1080" fill="url(#topScrim)"/>
  <rect x="0" y="0" width="1080" height="1080" fill="url(#bottomScrim)"/>
  <g clip-path="url(#brandClip)">
    <text x="66" y="86" fill="#0F172A" fill-opacity="0.45" font-family="${fontAttr}" font-size="28" font-weight="800" letter-spacing="3.5">${orgXml}</text>
    <text x="64" y="84" fill="#FFFFFF" font-family="${fontAttr}" font-size="28" font-weight="800" letter-spacing="3.5">${orgXml}</text>
  </g>
  ${pillSvg}
  ${headlineSvg}
  ${subtitleSvg}
  ${dividerSvg}
  ${leftBarSvg}
  ${rightBarSvg}
</svg>`
}

export async function renderSvgFallbackPng(
  input: SvgPosterInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  await ensureWasm()
  const { buffers, family } = loadFallbackFonts(env)
  const photoDataUri = resolvePhotoDataUri(input)
  const svg = buildBanner1PosterSvg(input, family, photoDataUri)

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
    'Bạn là Giám đốc Mỹ thuật (Art Director) viết chữ tối giản cho banner ảnh thật Facebook 1080x1080 tại Việt Nam.',
    'Trả về DUY NHẤT JSON hợp lệ gồm các khóa:',
    '{"kicker":"nhãn khai giảng/chi nhánh tối đa 24 ký tự (KHÔNG lặp tên thương hiệu)","headline":"tiêu đề nổi bật tiếng Việt tối đa 38 ký tự","subline":"1 dòng phụ súc tích tối đa 56 ký tự","cta":"lời kêu gọi ngắn tối đa 40 ký tự","motif":"education|tech|commerce|analytics|language"}',
    'QUY TẮC: TUYỆT ĐỐI KHÔNG tự bịa giá tiền, phần trăm giảm giá hay số điện thoại; KHÔNG lặp tên thương hiệu vào kicker.',
  ].join('\n')
  const user = [
    `Thương hiệu: ${input.orgName || 'PlacetFlow'}`,
    `Tiêu đề: ${input.tieuDe}`,
    `Phụ đề: ${input.phuDe}`,
    `Giá EKG tham chiếu (đã hiển thị riêng, không lặp sai): ${input.giaHienThi || 'Liên hệ'}`,
    `Ưu đãi EKG: ${input.uuDai || 'Không'}`,
    `Định hướng hình ảnh: ${input.moTaAnh}`,
  ].join('\n')

  const raw = await callGeminiText(system, user, { env, fetch: fetchFn, json: true, temperature: 0.75, timeoutMs: 15_000 })
  if (!raw) return null
  const m = /\{[\s\S]*\}/.exec(raw)
  if (!m) return null
  const parsed = JSON.parse(m[0]) as Record<string, unknown>
  const motifRaw = String(parsed.motif ?? '').trim()
  const motif = (['education', 'tech', 'commerce', 'analytics', 'language'] as const).includes(motifRaw as 'education')
    ? (motifRaw as PosterCreativeSpec['motif'])
    : undefined
  return {
    kicker: typeof parsed.kicker === 'string' ? parsed.kicker.trim() : undefined,
    headline: typeof parsed.headline === 'string' ? parsed.headline.trim() : undefined,
    subline: typeof parsed.subline === 'string' ? parsed.subline.trim() : undefined,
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

  if (!input.photoBuffer?.length) {
    try {
      const aiBuf = (await callGeminiImagen(input.moTaAnh, env, fetchFn))
        ?? (await callOpenAiImage(input.moTaAnh, env, fetchFn))
      if (aiBuf && aiBuf.length > 100) {
        return { buffer: aiBuf, nguon: 'ai', sha256: sha256Hex(aiBuf) }
      }
    } catch (err) {
      deps.log?.warn?.({ err: (err as Error).message }, 'truyen-thong: Image AI unavailable, trying Gemini AI poster designer')
    }
  }

  // Tier 2: Gemini AI Art Director refines minimal copy for the Banner 1 real-photo SVG->PNG template.
  // Because the final image is rendered via renderSvgFallbackPng (not Image AI), nguon is honestly 'svg'.
  if (env.GEMINI_API_KEY?.trim()) {
    try {
      const creative = await thietKePosterBangGemini(input, env, fetchFn)
      if (creative && (creative.headline || creative.subline || creative.kicker)) {
        const designed = await renderSvgFallbackPng({ ...input, creative }, env)
        return { buffer: designed, nguon: 'svg', sha256: sha256Hex(designed) }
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
