// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRoute, routeOf } from '../../../core/router.ts'
import {
  AGENT_STEPS,
  buildTimelineSteps,
  buildTuVanOptions,
  kiemSoatLabel,
  kiemSoatTone,
  nextRovingIndex,
  postStatusBadge,
  readAgentStream,
  stepTone,
} from '../truyen-thong.ts'

test('route #/truyen-thong parses and round-trips cleanly', () => {
  assert.deepEqual(parseRoute('#/truyen-thong'), { name: 'truyenThong', params: {}, query: {} })
  assert.equal(routeOf('truyenThong'), '#/truyen-thong')
})

test('kiemSoatTone and kiemSoatLabel map compliance statuses consistently', () => {
  assert.equal(kiemSoatTone('hop-le'), 'good')
  assert.equal(kiemSoatTone('canh-bao'), 'wait')
  assert.equal(kiemSoatTone('chan'), 'bad')
  assert.equal(kiemSoatTone(undefined), 'neutral')
  assert.match(kiemSoatLabel('hop-le'), /Đạt chuẩn/)
  assert.match(kiemSoatLabel('chan'), /lỗi quy chế/i)
})

test('postStatusBadge and stepTone map lifecycle states', () => {
  assert.equal(postStatusBadge('da-dang').tone, 'good')
  assert.equal(postStatusBadge('cho-duyet').tone, 'current')
  assert.equal(postStatusBadge('tu-choi').tone, 'bad')
  assert.equal(postStatusBadge('nhap').tone, 'neutral')
  assert.equal(stepTone('xong'), 'good')
  assert.equal(stepTone('dang-chay'), 'current')
  assert.equal(stepTone('loi'), 'bad')
  assert.equal(stepTone('cho'), 'neutral')
})

test('buildTimelineSteps preserves canonical 6-step order and merges SSE updates', () => {
  const steps = buildTimelineSteps([
    { ma: 'viet-bai', nhan: 'Viết 2 phương án A/B', trangThai: 'dang-chay', tomTat: 'Đang viết...' },
    { ma: 'ekg', nhan: 'Đọc dữ liệu EKG', trangThai: 'xong', tomTat: 'Đã đọc 3 mục' },
    { ma: 'viet-bai', nhan: 'Viết 2 phương án A/B', trangThai: 'xong', tomTat: 'Hoàn tất A/B' },
  ])
  assert.equal(steps.length, AGENT_STEPS.length)
  assert.deepEqual(steps.map((s) => s.ma), ['ekg', 'quy-che', 'viet-bai', 've-anh', 'kiem-soat', 'trinh-duyet'])
  assert.equal(steps[0].trangThai, 'xong')
  assert.equal(steps[0].tomTat, 'Đã đọc 3 mục')
  assert.equal(steps[1].trangThai, 'cho')
  assert.equal(steps[2].trangThai, 'xong')
  assert.equal(steps[2].tomTat, 'Hoàn tất A/B')
})

test('readAgentStream decodes SSE buoc and hoan-tat events across chunk boundaries', async () => {
  const enc = new TextEncoder()
  const chunks = [
    enc.encode('event: buoc\ndata: {"ma":"ekg","nhan":"Đọc EKG","trangThai":"xong","tomTat":"OK"}\n\n'),
    enc.encode('event: hoan-tat\ndata: {"bai":{"id":"b-1"}}\n\n'),
  ]
  let idx = 0
  const body = {
    getReader: () => ({
      read: async () => (idx < chunks.length ? { done: false, value: chunks[idx++] } : { done: true, value: undefined }),
      cancel: async () => {},
    }),
  }
  const received: Array<{ event: string; data: unknown }> = []
  await readAgentStream(body, (ev) => received.push(ev))
  assert.equal(received.length, 2)
  assert.equal(received[0].event, 'buoc')
  assert.equal(received[1].event, 'hoan-tat')
})

test('AgentSkillHub hides non-Facebook skills and legacy routing fields, keeping core auto-reply controls and canvas link', async () => {
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const { NAVIGATE } = await import('../../../core/run.ts')
  const cfgData = {
    cauHinh: {
      che_do: 'sandbox',
      page_id: '',
      page_name: 'Demo Page',
      nguon_slug: '',
      quy_che_ma: 'quy-che-truyen-thong',
      quy_trinh_duyet: 'duyet-truyen-thong',
      quy_trinh_khach: 'ghi-danh-hoc-vien',
      nguoi_nhan_mac_dinh: 'nv.tuvansinh',
      giong_van: 'Lịch sự, rõ ràng',
      tu_cam: [],
      mau_tra_loi_cong_khai: '',
      mau_du_phong: '',
      brief_mau: [],
      bat_typing: true,
      bat_gui_anh_bot: true,
      bat_quick_replies: true,
      so_tin_nho: 8,
      phut_tu_tra_ve: 30,
      bat_cham_soc: true,
      bat_kenh_khach: true,
    },
    nguon: { slug: '', daXacNhanEkg: true, items: [] },
    quyChe: [],
    skills: [
      { ma: 'fb-main', ten: 'Facebook · Bài tuyển sinh', nen_tang: 'facebook', mo_ta: 'Chốt inbox', huong_dan_ai: 'Viết rõ', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 1200, mac_dinh: true, hoat_dong: true },
      { ma: 'tt-short', ten: 'TikTok · Hook 3s', nen_tang: 'tiktok', mo_ta: 'Ngắn', huong_dan_ai: 'Ngắn', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 400, mac_dinh: false, hoat_dong: true },
      { ma: 'zalo-oa', ten: 'Zalo OA · Tin chăm sóc', nen_tang: 'zalo', mo_ta: 'Zalo', huong_dan_ai: 'Zalo', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 600, mac_dinh: false, hoat_dong: true },
    ],
    coTokenFacebook: false,
    coQuyenCauHinh: true,
  }
  const html = await renderSfc('features/truyen-thong/AgentSkillHub.vue', { cfgData }, {}, { [NAVIGATE]: () => {} })
  assert.match(html, /Bài tuyển sinh/)
  assert.doesNotMatch(html, /TikTok|Hook 3s|Zalo OA/)
  assert.doesNotMatch(html, /tt-gioi-han-khach|Số khách tối đa|Đội ngũ tư vấn nhận khách|Cách chia khách cho tư vấn viên/)
  assert.match(html, /Chia khách theo bảng luật trên khung vẽ/)
  assert.match(html, /id="tt-open-canvas"/)
  assert.match(html, /id="tt-phut-tu-tra-ve"/)
  assert.match(html, /id="tt-giong-van"/)
  assert.match(html, /Chăm sóc tự động/)

  const noCanvasHtml = await renderSfc('features/truyen-thong/AgentSkillHub.vue', { cfgData, canOpenCanvas: false }, {}, { [NAVIGATE]: () => {} })
  assert.doesNotMatch(noCanvasHtml, /id="tt-open-canvas"/)
  assert.match(noCanvasHtml, /Chia khách theo bảng luật trên khung vẽ/)
})

test('nextRovingIndex handles ArrowLeft/ArrowRight/Home/End and optional vertical arrows with wrapping', () => {
  assert.equal(nextRovingIndex('ArrowRight', 0, 3), 1)
  assert.equal(nextRovingIndex('ArrowRight', 2, 3), 0)
  assert.equal(nextRovingIndex('ArrowLeft', 0, 3), 2)
  assert.equal(nextRovingIndex('Home', 2, 3), 0)
  assert.equal(nextRovingIndex('End', 0, 3), 2)
  assert.equal(nextRovingIndex('ArrowDown', 0, 3, false), null)
  assert.equal(nextRovingIndex('ArrowDown', 0, 3, true), 1)
  assert.equal(nextRovingIndex('ArrowUp', 0, 3, true), 2)
  assert.equal(nextRovingIndex('ArrowRight', 0, 1), null)
  assert.equal(nextRovingIndex('Enter', 0, 3), null)
})

test('buildTuVanOptions formats "Họ tên (username)" and omits admin toi unless roster is empty', () => {
  const withRoster = buildTuVanOptions({
    fromHoiThoai: [
      { username: 'nv.tuvanq1', ten: 'Nguyễn Thảo Vy' },
      { username: 'nv.tuvanbt', ten: 'Trần Minh Quân' },
      { username: 'nv.raw', ten: 'nv.raw' },
    ],
    toi: 'quan.tri',
  })
  assert.deepEqual(withRoster, [
    { username: 'nv.tuvanq1', label: 'Nguyễn Thảo Vy (nv.tuvanq1)' },
    { username: 'nv.tuvanbt', label: 'Trần Minh Quân (nv.tuvanbt)' },
    { username: 'nv.raw', label: 'nv.raw' },
  ])

  const fallbackEmpty = buildTuVanOptions({
    fromHoiThoai: [],
    fromConfig: [],
    defaultUser: '',
    nhom: { choNguoi: [], dangTuVan: [], chamSoc: [], tuDong: [] },
    toi: 'quan.tri',
  })
  assert.deepEqual(fallbackEmpty, [{ username: 'quan.tri', label: 'quan.tri' }])

  // Authoritative live fromHoiThoai (ns_can_bo) name must not be overwritten by stale fromConfig
  const liveWins = buildTuVanOptions({
    fromHoiThoai: [
      { username: 'nv.tuvanq1', ten: 'Nguyễn Thảo Vy (Mới)' },
      { username: 'nv.tuvanbt', ten: '' },
    ],
    fromConfig: [
      { username: 'nv.tuvanq1', ten: 'Tên Cũ Trong Config' },
      { username: 'nv.tuvanbt', ten: 'Trần Minh Quân' },
    ],
  })
  assert.deepEqual(liveWins, [
    { username: 'nv.tuvanq1', label: 'Nguyễn Thảo Vy (Mới) (nv.tuvanq1)' },
    { username: 'nv.tuvanbt', label: 'Trần Minh Quân (nv.tuvanbt)' },
  ])
})
