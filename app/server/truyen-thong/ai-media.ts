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
import type { SanPhamTriThuc } from './types.ts'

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
  const model = (env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash').trim()
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.65,
  }
  if (opts.json) generationConfig.responseMimeType = 'application/json'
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
  if (!res.ok) throw new Error(`Gemini Text HTTP ${res.status}`)
  const data = await res.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? ''
  if (!text) throw new Error('Gemini Text returned empty output')
  return text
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

  const system = [
    'Bạn là chuyên gia sáng tạo nội dung Facebook Marketing chuyên nghiệp tại Việt Nam. Hãy soạn ĐÚNG 2 phương án bài đăng Facebook (A và B) tiếng Việt tự nhiên, sắc sảo, trình bày thoáng đẹp (có tiêu đề nổi bật, gạch đầu dòng rõ ràng, CTA hấp dẫn, 3–4 hashtag phù hợp).',
    '- Phương án A: trực diện, nhấn mạnh giá trị cốt lõi, mức giá/ưu đãi chính thức từ EKG và CTA chuyển đổi ngay.',
    '- Phương án B: mở đầu bằng insight/vấn đề thực tế của khách hàng, dẫn dắt giải pháp tự nhiên, gần gũi và mời nhắn tin Messenger.',
    'NGUYÊN TẮC BẮT BUỘC:',
    '1. TUYỆT ĐỐI chỉ dùng đúng con số giá tiền, %, số điện thoại hotline và đường dẫn có trong DỮ LIỆU EKG / QUY CHẾ bên dưới. Không bao giờ tự bịa số liệu hay thêm ưu đãi/SĐT lạ.',
    '2. TUYỆT ĐỐI không dùng bất kỳ cụm từ nào trong danh sách TỪ CẤM.',
    '3. Giữ đúng giọng văn thương hiệu được chỉ định.',
    '4. Tạo mo_ta_anh bằng tiếng Anh chi tiết cho poster quảng cáo cao cấp, hiện đại, KHÔNG chứa chữ trên ảnh (no text, no typography, no watermark).',
  ].join('\n')

  const userParts = [
    `Yêu cầu (Brief): ${input.brief}`,
    `Giọng văn thương hiệu: ${input.giongVan}`,
    `Từ cấm tuyệt đối: ${input.tuCam.length ? input.tuCam.join('; ') : 'Không có'}`,
    `Dữ liệu EKG chính thức:\n${spLines || '(Chưa có dòng sản phẩm cụ thể — tuyệt đối không bịa giá/SĐT/%)'}`,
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

export type SvgPosterInput = {
  tieuDe: string
  phuDe: string
  giaHienThi: string
  uuDai: string
  orgName: string
}

export async function renderSvgFallbackPng(
  input: SvgPosterInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  await ensureWasm()
  const { buffers, family } = loadFallbackFonts(env)

  const org = escapeXml((input.orgName || 'PLACETFLOW').slice(0, 44).toUpperCase())
  const titleLines = wrapText(input.tieuDe || 'Thông báo mới', 24, 3).map(escapeXml)
  const subLines = wrapText(input.phuDe || '', 44, 2).map(escapeXml)
  const price = escapeXml((input.giaHienThi || '').slice(0, 32))
  const promo = escapeXml((input.uuDai || 'Nhắn tin Messenger để nhận tư vấn chi tiết').slice(0, 56))
  const fontAttr = escapeXml(family)

  const titleSvg = titleLines
    .map((line, i) => `<text x="84" y="${310 + i * 74}" fill="#FFFFFF" font-family="${fontAttr}" font-size="58" font-weight="700">${line}</text>`)
    .join('\n  ')

  const subStartY = 310 + Math.max(1, titleLines.length) * 74 + 28
  const subSvg = subLines
    .map((line, i) => `<text x="84" y="${subStartY + i * 42}" fill="#D6ECEA" font-family="${fontAttr}" font-size="30">${line}</text>`)
    .join('\n  ')

  const priceBlock = price
    ? `<rect x="84" y="690" width="460" height="104" rx="18" fill="#F4F1EA"/>
  <text x="116" y="730" fill="#52606D" font-family="${fontAttr}" font-size="22" font-weight="700">MỨC GIÁ CHÍNH THỨC</text>
  <text x="116" y="774" fill="#0F4C5C" font-family="${fontAttr}" font-size="42" font-weight="700">${price}</text>`
    : ''

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="55%" stop-color="#1E3A8A"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
    <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#FBBF24"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1080" fill="url(#bg)"/>
  <circle cx="960" cy="140" r="260" fill="#60A5FA" fill-opacity="0.14"/>
  <circle cx="920" cy="940" r="300" fill="#FBBF24" fill-opacity="0.12"/>
  <rect x="64" y="64" width="952" height="952" rx="32" fill="none" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="2"/>
  <rect x="84" y="108" width="520" height="52" rx="26" fill="#FFFFFF" fill-opacity="0.14"/>
  <text x="112" y="142" fill="#F8FAFC" font-family="${fontAttr}" font-size="22" font-weight="700">${org}</text>
  <rect x="84" y="212" width="120" height="8" rx="4" fill="url(#accent)"/>
  ${titleSvg}
  ${subSvg}
  ${priceBlock}
  <rect x="84" y="838" width="912" height="88" rx="16" fill="#FFFFFF" fill-opacity="0.13"/>
  <text x="116" y="892" fill="#FEF3C7" font-family="${fontAttr}" font-size="28" font-weight="700">${promo}</text>
  <text x="84" y="976" fill="#CBD5E1" font-family="${fontAttr}" font-size="22">Xác thực số liệu theo dữ liệu chính thức · Nhắn tin để được tư vấn ngay</text>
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
  const model = (env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').trim()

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
    deps.log?.warn?.({ err: (err as Error).message }, 'truyen-thong: Image AI failed, falling back to SVG->PNG')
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
        const model = (env.GEMINI_VISION_MODEL || 'gemini-2.0-flash').trim()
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
