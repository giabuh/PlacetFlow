// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildBanner1PosterSvg,
  chonAnhNenPoster,
  chuanHoaZoomCues,
  phanTichVideoVaSinhCaption,
  renderSvgFallbackPng,
  sinhHaiBanAb,
  vePosterHoacFallback,
} from '../ai-media.ts'
import type { ChatFn } from '../../ai/types.ts'
import type { SanPhamTriThuc } from '../types.ts'

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const SP: SanPhamTriThuc[] = [{
  id: 'SP-01',
  ten: 'Gói Quản lý Kho Pro',
  gia: 4_500_000,
  giaHienThi: '4.500.000đ',
  uuDai: 'Giảm 15%',
  chiNhanh: 'TP.HCM',
  hotline: '0908123456',
  moTa: 'Quản lý kho thông minh',
  raw: {},
}]

test('chonAnhNenPoster selects real editorial photo by course/product theme without false "ai" substring matches', () => {
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'IELTS Thực Chiến 6.5+', phuDe: 'Khai giảng 05/01 · Quận 1' }),
    'bg-ielts-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Tiếng Anh Giao Tiếp Công Sở', phuDe: 'Khóa học tối 2-4-6' }),
    'bg-ielts-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Lập Trình Web Fullstack AI', phuDe: 'Khóa học thực chiến dự án' }),
    'bg-coding-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Phân Tích Dữ Liệu Doanh Nghiệp', phuDe: 'Python & SQL thực chiến' }),
    'bg-coding-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Gói Quản lý Kho Pro', phuDe: 'Triển khai toàn quốc · Ưu đãi 15%' }),
    'bg-commerce-team.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Ưu đãi tháng 12', phuDe: 'Thông tin chung', creative: { motif: 'tech' } }),
    'bg-coding-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Thiết kế Website doanh nghiệp', phuDe: 'Chuẩn SEO' }),
    'bg-coding-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Khoá học kỹ năng thuyết trình', phuDe: 'Cuối tuần' }),
    'bg-ielts-class.jpg',
  )
  assert.equal(
    chonAnhNenPoster({ tieuDe: 'Ưu đãi tháng 12', phuDe: 'Thông tin chung', creative: { motif: 'language' } }),
    'bg-ielts-class.jpg',
  )
})

test('buildBanner1PosterSvg deduplicates kicker matching orgName, avoids overlap, and emits minimal Banner 1 layout', () => {
  const svgDup = buildBanner1PosterSvg(
    {
      tieuDe: 'IELTS Thực Chiến 6.5+',
      phuDe: 'Lộ trình 12 tuần · Tối 2–4–6 · Quận 1, TP.HCM',
      giaHienThi: '7.500.000đ',
      uuDai: 'Giảm 10% trước 7 ngày',
      orgName: 'EduFlow Academy',
      creative: {
        kicker: 'EDUFLOW ACADEMY',
        highlights: ['Không nên vẽ bullet này'],
        motif: 'education',
      },
    },
    'Segoe UI',
    'data:image/jpeg;base64,AAAA',
  )
  // Top-left wordmark appears (drop shadow + foreground = 2 <text> nodes), but NO top-right white pill
  assert.doesNotMatch(svgDup, /fill-opacity="0\.95"/)
  assert.doesNotMatch(svgDup, /Không nên vẽ bullet này/)
  assert.doesNotMatch(svgDup, /<polygon/)
  assert.match(svgDup, /<image href="data:image\/jpeg;base64,AAAA"/)
  assert.match(svgDup, /7\.500\.000đ/)
  assert.match(svgDup, /Giảm 10% trước 7 ngày/)

  // When kicker equals orgName but chiNhanh is present, pill uses chiNhanh instead of duplicating orgName
  const svgBranchFallback = buildBanner1PosterSvg(
    {
      tieuDe: 'Lập Trình Web Fullstack AI Chuyên Sâu',
      phuDe: 'Thực chiến Node.js, Vue & AI',
      giaHienThi: '12.500.000đ / khóa',
      uuDai: 'Giảm 15% cho nhóm đăng ký từ 2 học viên',
      orgName: 'EduFlow Academy',
      chiNhanh: 'Bình Thạnh, TP.HCM',
      creative: { kicker: '  eduflow academy ' },
    },
    'Segoe UI',
    null,
  )
  assert.match(svgBranchFallback, /fill-opacity="0\.95"/)
  assert.match(svgBranchFallback, /Bình Thạnh, TP\.HCM/)
  assert.match(svgBranchFallback, /url\(#fallbackSlate\)/)

  // Long price + long promo wraps promo cleanly onto 2 right-aligned lines (y=968 and y=1002) without colliding
  const svgTwoLinePromo = buildBanner1PosterSvg(
    {
      tieuDe: 'Gói Enterprise',
      phuDe: 'Giải pháp toàn diện',
      giaHienThi: '125.000.000đ / năm',
      uuDai: 'Giảm 20% khi đăng ký trọn năm học',
      orgName: 'PlacetFlow',
    },
    'Segoe UI',
    'data:image/jpeg;base64,AAAA',
  )
  assert.match(svgTwoLinePromo, /y="968" text-anchor="end"/)
  assert.match(svgTwoLinePromo, /y="1002" text-anchor="end"/)

  // Missing price falls back to Hotline in the bottom-left bar
  const svgNoPrice = buildBanner1PosterSvg(
    {
      tieuDe: 'Tư vấn doanh nghiệp',
      phuDe: 'Lộ trình chuyển đổi số',
      giaHienThi: '',
      uuDai: 'Tặng buổi khảo sát miễn phí',
      orgName: 'PlacetFlow',
      hotline: '1800 8866',
    },
    'Segoe UI',
    'data:image/jpeg;base64,AAAA',
  )
  assert.match(svgNoPrice, /Hotline 1800 8866/)

  // Always renders opaque fallbackSlate rect UNDERNEATH <image> and XML-escapes photoDataUri
  const svgBackdrop = buildBanner1PosterSvg(
    {
      tieuDe: 'Gói Quản lý Kho Pro',
      phuDe: 'Quản lý kho thông minh',
      giaHienThi: '4.500.000đ',
      uuDai: 'Giảm 15%',
      orgName: 'PlacetFlow',
      chiNhanh: 'TP.HCM',
    },
    'Segoe UI',
    'data:image/png;base64,AAA&"BBB',
  )
  const slateIdx = svgBackdrop.indexOf('fill="url(#fallbackSlate)"')
  const imgIdx = svgBackdrop.indexOf('<image href="')
  assert.ok(slateIdx > 0 && imgIdx > slateIdx, 'fallbackSlate rect must appear before <image>')
  assert.match(svgBackdrop, /href="data:image\/png;base64,AAA&amp;&quot;BBB"/)
  // Since chiNhanh ("TP.HCM") is already in the top-right pill, subtitle does not duplicate "· TP.HCM"
  assert.doesNotMatch(svgBackdrop, /Quản lý kho thông minh · TP\.HCM/)

  // Wide uppercase 26-char kicker scales pill font down (24 -> 20 or 18) instead of clipping
  const svgWidePill = buildBanner1PosterSvg(
    {
      tieuDe: 'IELTS 6.5+',
      phuDe: 'Lộ trình 12 tuần',
      giaHienThi: '7.500.000đ',
      uuDai: 'Giảm 10%',
      orgName: 'EduFlow',
      creative: { kicker: 'CHƯƠNG TRÌNH KHAI GIẢNG Q1' },
    },
    'Segoe UI',
    'data:image/jpeg;base64,AAAA',
  )
  assert.match(svgWidePill, /font-size="(?:20|18)" font-weight="700">CHƯƠNG TRÌNH KHAI GIẢNG Q1/)

  // Very wide 22-char bottom-left price scales down below 48px when promo is present so bottom bar never collides
  const svgWideLeft = buildBanner1PosterSvg(
    {
      tieuDe: 'Gói Enterprise',
      phuDe: 'Giải pháp toàn diện',
      giaHienThi: '125.000.000 VND / khóa',
      uuDai: 'Giảm 20% khi đăng ký trọn năm học',
      orgName: 'PlacetFlow',
    },
    'Segoe UI',
    'data:image/jpeg;base64,AAAA',
  )
  const leftSizeMatch = /font-size="(\d+)" font-weight="800">125\.000\.000 VND \/ khóa/.exec(svgWideLeft)
  assert.ok(leftSizeMatch && Number(leftSizeMatch[1]) < 48, `Expected leftFontSize < 48, got ${leftSizeMatch?.[1]}`)
  assert.match(svgWideLeft, /y="968" text-anchor="end"/)
  assert.match(svgWideLeft, /y="1002" text-anchor="end"/)
})

test('renderSvgFallbackPng produces valid high-res PNG with embedded real JPEG photo and Vietnamese diacritics', async () => {
  const start = Date.now()
  const buf = await renderSvgFallbackPng({
    tieuDe: 'Gói Quản lý Kho Pro',
    phuDe: 'Ưu đãi 15% · Hỗ trợ triển khai toàn quốc',
    giaHienThi: '4.500.000đ',
    uuDai: 'Giảm 15% trong tháng 12',
    orgName: 'PlacetFlow Enterprise',
    chiNhanh: 'TP.HCM',
  })
  const elapsed = Date.now() - start
  assert.ok(Buffer.isBuffer(buf))
  assert.ok(buf.length > 20_000, `PNG unexpectedly small (photo may not have rendered): ${buf.length}`)
  assert.deepEqual(buf.subarray(0, 8), PNG_MAGIC)
  assert.ok(elapsed < 4000, `Expected < 4000ms, got ${elapsed}ms`)
})

test('renderSvgFallbackPng wraps caller-supplied custom photoBuffer when provided', async () => {
  // First generate a real valid PNG buffer to feed as a custom photoBuffer
  const customPhoto = await renderSvgFallbackPng({
    tieuDe: 'Base',
    phuDe: 'Base',
    giaHienThi: '1.000.000đ',
    uuDai: '',
    orgName: 'Base',
  })
  const wrapped = await renderSvgFallbackPng({
    tieuDe: 'IELTS Thực Chiến 6.5+',
    phuDe: 'Ảnh thật từ trung tâm',
    giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10% trước 7 ngày',
    orgName: 'EduFlow Academy',
    photoBuffer: customPhoto,
    photoMime: 'image/png',
  })
  assert.deepEqual(wrapped.subarray(0, 8), PNG_MAGIC)
  assert.ok(wrapped.length > 20_000)
})

test('vePosterHoacFallback with valid photoBuffer skips Image AI fetch and returns nguon="svg", while WebP/corrupt photoBuffer safely falls back to stock photo', async () => {
  // Valid JPEG header + minimal real photo: use actual rendered PNG as valid photoBuffer
  const validPng = await renderSvgFallbackPng({
    tieuDe: 'Base',
    phuDe: 'Base',
    giaHienThi: '1.000.000đ',
    uuDai: '',
    orgName: 'Base',
  })

  let imageAiCalled = false
  const spyFetch = (async (url: string | URL) => {
    const u = String(url)
    if (u.includes('image') || u.includes('imagen')) imageAiCalled = true
    return new Response('should not call image ai', { status: 500 })
  }) as unknown as typeof fetch

  const resValid = await vePosterHoacFallback(
    {
      moTaAnh: 'Should be skipped when photoBuffer provided',
      tieuDe: 'IELTS Thực Chiến 6.5+',
      phuDe: 'Ảnh thật trung tâm',
      giaHienThi: '7.500.000đ',
      uuDai: 'Giảm 10%',
      orgName: 'EduFlow Academy',
      photoBuffer: validPng,
      photoMime: 'image/png',
    },
    { env: { GEMINI_API_KEY: 'fake-key' }, fetch: spyFetch },
  )
  assert.equal(imageAiCalled, false)
  assert.equal(resValid.nguon, 'svg')
  assert.deepEqual(resValid.buffer.subarray(0, 8), PNG_MAGIC)
  assert.ok(resValid.buffer.length > 20_000)

  // Unsupported WebP magic bytes ("RIFF....WEBP") must fall back cleanly to bundled stock photo (identical PNG)
  const fakeWebp = Buffer.from('52494646240000005745425056503820', 'hex')
  const codingInput = {
    moTaAnh: 'WebP upload fallback test',
    tieuDe: 'Lập Trình Web Fullstack AI',
    phuDe: 'Thực chiến dự án',
    giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%',
    orgName: 'EduFlow Academy',
  }
  const expectedCodingStock = await renderSvgFallbackPng(codingInput, {})
  const resWebp = await vePosterHoacFallback(
    { ...codingInput, photoBuffer: fakeWebp, photoMime: 'image/webp' },
    { env: {} },
  )
  assert.equal(resWebp.nguon, 'svg')
  assert.deepEqual(resWebp.buffer.subarray(0, 8), PNG_MAGIC)
  assert.equal(resWebp.buffer.equals(expectedCodingStock), true, 'WebP photoBuffer should fall back to identical coding stock PNG')

  // Corrupt buffer with spoofed image/jpeg MIME must also fall back cleanly to bundled stock photo
  const commerceInput = {
    moTaAnh: 'Corrupt upload fallback test',
    tieuDe: 'Gói Quản lý Kho Pro',
    phuDe: 'Ưu đãi tháng 12',
    giaHienThi: '4.500.000đ',
    uuDai: 'Giảm 15%',
    orgName: 'PlacetFlow',
  }
  const expectedCommerceStock = await renderSvgFallbackPng(commerceInput, {})
  const resCorrupt = await vePosterHoacFallback(
    { ...commerceInput, photoBuffer: Buffer.from('not-a-real-jpeg-file'), photoMime: 'image/jpeg' },
    { env: {} },
  )
  assert.equal(resCorrupt.nguon, 'svg')
  assert.deepEqual(resCorrupt.buffer.subarray(0, 8), PNG_MAGIC)
  assert.equal(resCorrupt.buffer.equals(expectedCommerceStock), true, 'corrupt photoBuffer should fall back to identical commerce stock PNG')
})

test('vePosterHoacFallback falls back cleanly to svg PNG with 64-hex sha256 when Image AI returns HTTP 500', async () => {
  let warned = false
  const failingFetch = (async () => new Response('upstream error', { status: 500 })) as unknown as typeof fetch
  const res = await vePosterHoacFallback(
    {
      moTaAnh: 'Modern warehouse poster',
      tieuDe: 'Gói Quản lý Kho Pro',
      phuDe: 'Ưu đãi 15%',
      giaHienThi: '4.500.000đ',
      uuDai: 'Giảm 15%',
      orgName: 'PlacetFlow',
    },
    {
      env: { GEMINI_API_KEY: 'fake-key' },
      fetch: failingFetch,
      log: { warn: () => { warned = true } },
    },
  )
  assert.equal(res.nguon, 'svg')
  assert.equal(warned, true)
  assert.deepEqual(res.buffer.subarray(0, 8), PNG_MAGIC)
  assert.match(res.sha256, /^[0-9a-f]{64}$/)
})

test('vePosterHoacFallback uses Gemini Imagen when API returns base64 image', async () => {
  const fakePng = await renderSvgFallbackPng({
    tieuDe: 'AI Image',
    phuDe: 'Stub',
    giaHienThi: '1.000.000đ',
    uuDai: '',
    orgName: 'Test',
  })
  const okFetch = (async () => new Response(JSON.stringify({
    predictions: [{ bytesBase64Encoded: fakePng.toString('base64') }],
  }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch

  const res = await vePosterHoacFallback(
    {
      moTaAnh: 'Banner',
      tieuDe: 'Test',
      phuDe: 'Test',
      giaHienThi: '1.000.000đ',
      uuDai: '',
      orgName: 'Test',
    },
    { env: { GEMINI_API_KEY: 'fake-key' }, fetch: okFetch },
  )
  assert.equal(res.nguon, 'ai')
  assert.deepEqual(res.buffer, fakePng)
})

test('sinhHaiBanAb parses tool call output into banA, banB, moTaAnh, tieuDeNgan', async () => {
  const fakeChat: ChatFn = async () => ({
    role: 'assistant',
    tool_calls: [{
      function: {
        name: 'soan_bai_truyen_thong',
        arguments: JSON.stringify({
          ban_a: 'Phương án A: Gói Quản lý Kho Pro 4.500.000đ, giảm 15%. Hotline 0908123456.',
          ban_b: 'Phương án B: Nâng cấp vận hành kho với 4.500.000đ, ưu đãi 15%. Liên hệ 0908123456.',
          mo_ta_anh: 'Clean teal corporate poster showing smart warehouse dashboard',
          tieu_de_ngan: 'Quản lý Kho Pro - Ưu đãi 15%',
        }),
      },
    }],
  })

  const out = await sinhHaiBanAb(
    {
      brief: 'Viết bài giới thiệu gói kho tháng 12',
      sanPham: SP,
      quyChe: [{ ref: 'Điều 1', tieuDe: 'Trung thực', noiDung: 'Đúng giá EKG.' }],
      giongVan: 'Chuyên nghiệp',
      tuCam: ['cam kết 100%'],
    },
    { chat: fakeChat },
  )

  assert.match(out.banA, /4\.500\.000đ/)
  assert.match(out.banB, /4\.500\.000đ/)
  assert.equal(out.tieuDeNgan, 'Quản lý Kho Pro - Ưu đãi 15%')
  assert.match(out.moTaAnh, /warehouse/)
})

test('sinhHaiBanAb prefers native Gemini generateContent JSON when GEMINI_API_KEY is configured', async () => {
  let calledUrl = ''
  const geminiFetch = (async (url: string | URL) => {
    calledUrl = String(url)
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              ban_a: 'Bản A Gemini: Gói Quản lý Kho Pro giá 4.500.000đ, ưu đãi Giảm 15%. Liên hệ 0908123456.',
              ban_b: 'Bản B Gemini: Quản lý kho thông minh chỉ 4.500.000đ, giảm 15%. Gọi ngay 0908123456.',
              mo_ta_anh: 'Editorial poster of smart logistics dashboard in cobalt slate and warm gold accents',
              tieu_de_ngan: 'Quản Lý Kho Pro · Ưu Đãi 15%',
            }),
          }],
        },
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch

  const out = await sinhHaiBanAb(
    {
      brief: 'Ra mắt Gói Quản lý Kho Pro ưu đãi tháng 12',
      sanPham: SP,
      quyChe: [{ ref: 'Điều 1', tieuDe: 'Trung thực', noiDung: 'Đúng giá EKG.' }],
      giongVan: 'Chuyên nghiệp',
      tuCam: ['cam kết 100%'],
    },
    {
      chat: async () => { throw new Error('should not call fallback chat when Gemini succeeds') },
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      fetch: geminiFetch,
    },
  )

  assert.match(calledUrl, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent/)
  assert.match(out.banA, /Bản A Gemini/)
  assert.match(out.banB, /Bản B Gemini/)
  assert.equal(out.tieuDeNgan, 'Quản Lý Kho Pro · Ưu Đãi 15%')
})

test('vePosterHoacFallback reads inlineData PNG from gemini-2.5-flash-image generateContent', async () => {
  const fakePng = await renderSvgFallbackPng({
    tieuDe: 'Gemini Flash Image',
    phuDe: 'Inline Data',
    giaHienThi: '4.500.000đ',
    uuDai: 'Giảm 15%',
    orgName: 'PlacetFlow',
  })
  let calledUrl = ''
  const geminiImageFetch = (async (url: string | URL) => {
    calledUrl = String(url)
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [
            { text: 'Generated poster' },
            { inlineData: { mimeType: 'image/png', data: fakePng.toString('base64') } },
          ],
        },
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch

  const res = await vePosterHoacFallback(
    {
      moTaAnh: 'Editorial cobalt slate campaign poster',
      tieuDe: 'Gói Quản lý Kho Pro',
      phuDe: 'Ưu đãi 15%',
      giaHienThi: '4.500.000đ',
      uuDai: 'Giảm 15%',
      orgName: 'PlacetFlow',
    },
    { env: { GEMINI_API_KEY: 'test-gemini-key' }, fetch: geminiImageFetch },
  )

  assert.match(calledUrl, /gemini-3\.1-flash-image:generateContent/)
  assert.equal(res.nguon, 'ai')
  assert.deepEqual(res.buffer, fakePng)
})

test('vePosterHoacFallback uses Gemini Art Director copy on Banner 1 SVG->PNG and honestly reports nguon="svg" when Image AI returns 429', async () => {
  const mixedFetch = (async (url: string | URL) => {
    const u = String(url)
    if (u.includes('image') || u.includes('imagen')) {
      return new Response('quota exceeded limit: 0', { status: 429 })
    }
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              kicker: 'Khai giảng tháng mới',
              headline: 'Lập Trình Web Fullstack AI',
              subline: 'Thực chiến dự án thật cùng mentor doanh nghiệp',
              cta: 'Nhắn tin Messenger nhận lịch khai giảng',
              motif: 'tech',
            }),
          }],
        },
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch

  const res = await vePosterHoacFallback(
    {
      moTaAnh: 'Modern coding bootcamp campaign poster',
      tieuDe: 'Lập Trình Web Fullstack AI',
      phuDe: 'Ưu đãi học phí sớm',
      giaHienThi: '9.800.000đ',
      uuDai: 'Giảm 10%',
      orgName: 'EduFlow Academy',
    },
    { env: { GEMINI_API_KEY: 'free-tier-key' }, fetch: mixedFetch },
  )

  assert.equal(res.nguon, 'svg')
  assert.deepEqual(res.buffer.subarray(0, 8), PNG_MAGIC)
  assert.ok(res.buffer.length > 20_000)
})

test('chuanHoaZoomCues clamps coordinates/zoom and sorts timestamps ascending', () => {
  const cues = chuanHoaZoomCues([
    { start_sec: 8, end_sec: 12, focus_x: 99, focus_y: 5, zoom: 3.5, nhan: 'CTA cuối clip' },
    { start_sec: 1.5, end_sec: 4, focus_x: 48, focus_y: 42, zoom: 1.4, nhan: 'Hook mở đầu' },
  ])
  assert.equal(cues.length, 2)
  assert.equal(cues[0].nhan, 'Hook mở đầu')
  assert.equal(cues[0].startSec, 1.5)
  assert.equal(cues[1].focusX, 85)
  assert.equal(cues[1].focusY, 15)
  assert.equal(cues[1].zoom, 1.85)
})

test('phanTichVideoVaSinhCaption sends inline video to Gemini Multimodal and parses captions + Auto-Zoom cues', async () => {
  let sawInlineVideo = false
  const mockFetch = (async (_url: string | URL, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as {
      contents?: Array<{ parts?: Array<{ inlineData?: { mimeType?: string } }> }>
    }
    sawInlineVideo = parsed.contents?.[0]?.parts?.some((p) => p.inlineData?.mimeType === 'video/mp4') ?? false
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              tom_tat_video: 'Video quay trực tiếp kho thông minh xử lý đơn hàng và kiểm kê bằng mã vạch.',
              ban_a: 'Xem ngay thực tế Gói Quản lý Kho Pro 4.500.000đ, ưu đãi Giảm 15%. Hotline 0908123456.',
              ban_b: 'Không còn lệch tồn kho — trải nghiệm Gói Quản lý Kho Pro chỉ 4.500.000đ, giảm 15%.',
              zoom_cues: [
                { start_sec: 1.2, end_sec: 4.5, focus_x: 52, focus_y: 40, zoom: 1.42, nhan: 'Cận cảnh quét mã kho' },
                { start_sec: 6.0, end_sec: 9.5, focus_x: 60, focus_y: 50, zoom: 1.5, nhan: 'Màn hình tồn kho real-time' },
              ],
            }),
          }],
        },
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch

  const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00])
  const out = await phanTichVideoVaSinhCaption(
    {
      brief: 'Giới thiệu video thực tế gói kho',
      sanPham: SP,
      quyChe: [],
      giongVan: 'Chuyên nghiệp',
      tuCam: [],
      tenThuongHieu: 'PlacetFlow',
      videoBuffer: fakeMp4,
      mimeType: 'video/mp4',
      fileName: 'demo-kho.mp4',
      thoiLuongGiay: 12,
    },
    { env: { GEMINI_API_KEY: 'test-key' }, fetch: mockFetch },
  )

  assert.equal(sawInlineVideo, true)
  assert.equal(out.nguonPhanTich, 'gemini')
  assert.match(out.tomTatNoiDung, /kho thông minh/i)
  assert.match(out.banA, /4\.500\.000đ/)
  assert.equal(out.cues.length, 2)
  assert.equal(out.cues[0].zoom, 1.42)

  // Fallback without API key produces deterministic cues
  const fb = await phanTichVideoVaSinhCaption(
    {
      brief: 'Giới thiệu video',
      sanPham: SP,
      quyChe: [],
      giongVan: 'Chuyên nghiệp',
      tuCam: [],
      videoBuffer: fakeMp4,
      mimeType: 'video/mp4',
      thoiLuongGiay: 18,
    },
    { env: {} },
  )
  assert.equal(fb.nguonPhanTich, 'fallback')
  assert.equal(fb.cues.length, 3)
})
