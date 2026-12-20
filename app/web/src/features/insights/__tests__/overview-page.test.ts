// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref, type Ref } from 'vue'
import type { BanTinResponse } from '../../../../../server/ekg/types.ts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { banTin, overview } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { clearOverviewCache } from '../overview-cache.ts'

const SYNCED = '2026-11-07T07:29:47Z'
const EMPTY_BULLETIN = { level: null, items: [], the: [], summary: null, syncedAt: SYNCED, syncError: false }

function provideEnv({ onNavigate = () => {}, query = {}, reload = ref(0) }: { onNavigate?: (route: string) => unknown; query?: Record<string, string>; reload?: Ref<number> } = {}) {
  return {
    [RUN]: (_label: string, fn: () => unknown) => fn(),
    [RELOAD]: reload,
    [NAVIGATE]: onNavigate,
    [ROUTE]: ref({ name: 'overview', params: {}, query }),
  }
}

test('leader overview: 1-row header with empty-bulletin chip, compact stat strip, clean chart & quota headers', async () => {
  const base = overview('lead', 30)
  const data = {
    ...base,
    limited: true,
    cards: [
      { id: 'running', label: 'Hồ sơ đang chạy', value: 4, note: null, trend: null },
      { id: 'stale', label: 'Hồ sơ chờ quá 3 ngày', value: 0, note: null, trend: null },
      { id: 'finished', label: 'Hồ sơ kết thúc trong kỳ', value: 7, note: null, trend: { prev: 0, pct: null } },
      { id: 'issued', label: 'Văn bản đã cấp trong kỳ', value: 6, note: null, trend: { prev: 8, pct: -25 } },
    ],
    quotas: [
      { code: 'hcth', unit: 'Hành chính - Tổng hợp', used: 1_800_000, limit: 50_000_000, left: 48_200_000 },
      { code: 'qtvt', unit: 'Quản trị - Vật tư', used: 11_700_000, limit: 30_000_000, left: 18_300_000 },
    ],
  }
  const html = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: data, initialBanTin: EMPTY_BULLETIN, user: { name: 'Bùi Đức Thắng', preferred_username: 'bgd.hieutruong' }, hoiDap: true },
    {},
    provideEnv(),
  )
  // 1. Single-row header: greeting + short dd/mm date; no "Số liệu 30 ngày gần nhất"; limited moved into UiInfo.
  assert.match(html, /Bùi Đức Thắng/)
  assert.match(html, /\b\d{2}\/\d{2}\b/)
  assert.doesNotMatch(html, /Số liệu 30 ngày gần nhất/)
  assert.match(html, /id="tong-quan-gioi-han"/)

  // 2. Empty bulletin becomes a green chip in header with synced clock in title; quiet box is suppressed.
  assert.match(html, /title="Bản tin cập nhật lúc 14:29"[^>]*>[\s\S]*?Hôm nay không có gì cần chú ý/)
  assert.doesNotMatch(html, /Hôm nay chưa có điều gì cần chú ý\./)

  // 3. Stat strip: no "Nguồn" buttons, ok chip when stale === 0, +7 and −2 chips, full label in aria-label.
  assert.doesNotMatch(html, />Nguồn</)
  assert.match(html, /id="so-lieu-stale"[\s\S]*?>ổn</)
  assert.match(html, /title="Kỳ trước: 0"[^>]*>\+7</)
  assert.match(html, /title="Kỳ trước: 8"[^>]*>−2</)
  assert.match(html, /aria-label="Nguồn của Hồ sơ kết thúc trong kỳ: 7, kỳ trước 0"/)

  // 4. Chart: title drops "(30 ngày)" and description line is gone; incoming legend shortened to "Đến".
  assert.match(html, />Lưu lượng hồ sơ</)
  assert.doesNotMatch(html, /Lưu lượng hồ sơ \(30 ngày\)/)
  assert.doesNotMatch(html, /Hồ sơ đến:\s*\d+\s*·/)
  assert.match(html, />Đến</)

  // 5. Quotas: "Định mức năm" + UiInfo, gon() + %, id="dinh-muc-<code>", no lg:row-span-2.
  assert.match(html, />Định mức năm</)
  assert.match(html, /id="dinh-muc-ghi-chu"/)
  assert.doesNotMatch(html, /lg:row-span-2/)
  assert.match(html, /id="dinh-muc-hcth"/)
  assert.match(html, /1,8 tr \/ 50 tr/)
  assert.match(html, /· 4%/)

  // When bulletin has active cards, BanTinPanel renders below header and the empty chip disappears.
  const withCards = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: data, initialBanTin: { ...banTin('lead'), syncedAt: SYNCED }, user: { name: 'Bùi Đức Thắng' }, hoiDap: true },
    {},
    provideEnv(),
  )
  assert.doesNotMatch(withCards, /id="ban-tin-trong"/)
  assert.match(withCards, /Hôm nay anh\/chị cần biết/)
})

test('activity feed groups consecutive ago() strings, maps icons & text, keeps <time datetime> and aria-label, and folds past 5', async () => {
  const now = Date.now()
  const t1 = new Date(now - 2 * 3600_000).toISOString()
  const t2 = new Date(now - 2 * 3600_000 - 60_000).toISOString()
  const t3 = new Date(now - 5 * 3600_000).toISOString()
  const base = overview('lead', 30)
  const activity = [
    { at: t1, text: 'Hoàng Văn Dũng đã duyệt "Mua mực máy in"', kind: 'quyet-dinh', decision: 'duyet', who: 'Hoàng Văn Dũng', title: 'Mua mực máy in', count: 1 },
    { at: t2, text: 'Bùi Đức Thắng đã từ chối "Mua kệ sắt"', kind: 'quyet-dinh', decision: 'tu-choi', who: 'Bùi Đức Thắng', title: 'Mua kệ sắt', count: 1 },
    { at: t2, text: 'Trần Thị Bình yêu cầu bổ sung "Giấy xác nhận"', kind: 'quyet-dinh', decision: 'bo-sung', who: 'Trần Thị Bình', title: 'Giấy xác nhận', count: 1 },
    { at: t3, text: 'Đã cấp 3 văn bản "Duyệt tờ trình"', kind: 'cap', decision: null, who: null, title: 'Duyệt tờ trình', count: 3 },
    { at: t3, text: 'Đã thu hồi văn bản "Giấy xác nhận"', kind: 'thu-hoi', decision: null, who: null, title: 'Giấy xác nhận', count: 1 },
    { at: t3, text: 'Sự kiện lạ chưa biết mã', kind: 'khac-la', decision: null, who: null, title: '', count: 1 },
  ]
  const page = await mountSfc('features/insights/Overview.vue', {
    user: { name: 'Bùi Đức Thắng', preferred_username: 'bgd.hieutruong' },
    callApi: async (path: string) => (path === '/ban-tin' ? EMPTY_BULLETIN : { ...base, activity }),
    provide: provideEnv(),
  })
  // Group heading "2 giờ trước" appears once for the 3 consecutive items, not 3 times.
  assert.equal((page.text.match(/2 giờ trước/g) ?? []).length, 1)
  assert.match(page.text, /Hoàng Văn Dũng · Mua mực máy in/)
  // Viewer's own name becomes "Bạn · title".
  assert.match(page.text, /Bạn · Mua kệ sắt/)
  assert.match(page.text, /Trần Thị Bình · Giấy xác nhận/)
  assert.match(page.text, /Cấp 3 văn bản · Duyệt tờ trình/)
  assert.match(page.text, /Thu hồi 1 văn bản · Giấy xác nhận/)
  // 6th item is folded behind "Xem thêm 1".
  assert.doesNotMatch(page.text, /Sự kiện lạ chưa biết mã/)
  assert.match(page.text, /Xem thêm 1/)
  await page.click('vua-dien-ra-them')
  assert.match(page.text, /Sự kiện lạ chưa biết mã/)
  assert.match(page.text, /Thu gọn/)
  page.unmount()

  // SSR verify <time datetime> and icon aria-label.
  const html = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: { ...base, activity: activity.slice(0, 4) }, initialBanTin: EMPTY_BULLETIN, user: { name: 'Bùi Đức Thắng' } },
    {},
    provideEnv(),
  )
  assert.equal((html.match(/<time\b[^>]*datetime="/g) ?? []).length, 4)
  assert.match(html, /aria-label="Hoàng Văn Dũng đã duyệt &quot;Mua mực máy in&quot;"/)
  assert.match(html, />✓</)
  assert.match(html, />✕</)
  assert.match(html, />↩</)
  assert.match(html, />▤</)
})

test('process table merges approval columns into 2-color bar + ✓/✕ source links, folds zero-activity rows, and has 3-line phone rows', async () => {
  const base = overview('lead', 30)
  const table = [
    { key: 'duyet-to-trinh', name: 'Duyệt tờ trình', running: 4, approved: 5, rejected: 2, avgHours: 0.04, aiWarnRate: 91 },
    { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', running: 0, approved: 0, rejected: 0, avgHours: null, aiWarnRate: null },
    { key: 'de-nghi-khac', name: 'Đề nghị hành chính khác', running: 0, approved: 0, rejected: 0, avgHours: null, aiWarnRate: null },
  ]
  const html = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: { ...base, table }, initialBanTin: EMPTY_BULLETIN, user: { name: 'Bùi Đức Thắng' } },
    {},
    provideEnv(),
  )
  assert.match(html, /id="quy-trinh-ghi-chu"/)
  assert.match(html, />Kết quả trong kỳ</)
  assert.doesNotMatch(html, />Tỷ lệ duyệt</)
  assert.doesNotMatch(html, />Đã duyệt</)
  assert.doesNotMatch(html, />Từ chối</)
  assert.match(html, /title="Tỷ lệ duyệt 71%"/)
  assert.match(html, /aria-label="Nguồn của Đã duyệt, Duyệt tờ trình: 5"/)
  assert.match(html, /aria-label="Nguồn của Từ chối, Duyệt tờ trình: 2"/)
  assert.match(html, /▸ 2 quy trình chưa có hồ sơ trong kỳ/)
  // Zero rows stay hidden initially.
  assert.match(html, /id="quy-trinh-trong-ban"[^>]*hidden/)
  // Phone 3-line view has "4 đang chạy" and "TB ... · AI cảnh báo 91%".
  assert.match(html, /4 đang chạy/)
  assert.match(html, /AI cảnh báo/)

  // Clicking the fold toggle reveals the zero-activity rows.
  const page = await mountSfc('features/insights/Overview.vue', {
    user: { name: 'Bùi Đức Thắng' },
    callApi: async (path: string) => (path === '/ban-tin' ? EMPTY_BULLETIN : { ...base, table }),
    provide: provideEnv(),
  })
  assert.equal(page.need('quy-trinh-trong-ban').props.hidden, true)
  await page.click('quy-trinh-an-nut')
  assert.equal(page.need('quy-trinh-trong-ban').props.hidden, undefined)
  assert.match(page.text, /▾ 2 quy trình chưa có hồ sơ trong kỳ/)
  page.unmount()
})

test('reviewer merges waiting + quick into action card with Mở hộp việc, shortens labels, and opens Nguồn on figure press', async () => {
  const navigated: string[] = []
  const calls: string[] = []
  const tpData = {
    ...overview('tp', 30),
    cards: [
      { id: 'waiting', label: 'Việc đang chờ tôi', value: 3, note: '1 việc quá 3 ngày', trend: null },
      { id: 'quick', label: 'AI đánh giá "Hợp lệ", duyệt nhanh được', value: 2, note: null, trend: null },
      { id: 'handled', label: 'Tôi đã xử lý trong kỳ', value: 5, note: null, trend: { prev: 2, pct: 150 } },
      { id: 'issued', label: 'Văn bản nhóm tôi cấp trong kỳ', value: 4, note: null, trend: { prev: 4, pct: 0 } },
    ],
  }
  const page = await mountSfc('features/insights/Overview.vue', {
    user: { name: 'Hoàng Văn Dũng', preferred_username: 'tp.hcth' },
    callApi: async (path: string) => {
      calls.push(path)
      if (path === '/ban-tin') return EMPTY_BULLETIN
      if (path.startsWith('/overview/nguon-goc?')) {
        return { metric: 'waiting', label: 'Việc đang chờ tôi', value: 3, unit: 'count', rule: 'Số việc đang chờ.', period: null, previous: null, ratio: null, limited: false, sources: [], items: [] }
      }
      return tpData
    },
    provide: provideEnv({ onNavigate: (route) => navigated.push(route) }),
  })
  assert.match(page.text, /việc đang chờ bạn/)
  assert.match(page.text, /trong đó[\s\S]*2[\s\S]*duyệt nhanh được/)
  assert.match(page.text, /AI: Hợp lệ/)
  assert.match(page.text, /Tôi đã xử lý/)
  assert.match(page.text, /Văn bản phòng cấp/)
  assert.equal(page.need('so-lieu-nut-issued').props['aria-label'], 'Nguồn của Văn bản nhóm tôi cấp trong kỳ: 4, kỳ trước 4')

  await page.click('mo-hop-viec')
  assert.deepEqual(navigated, ['tasks'])

  await page.click('so-lieu-nut-waiting')
  assert.ok(calls.some((p) => p.startsWith('/overview/nguon-goc?') && p.includes('so=waiting')))
  assert.match(page.text, /Số việc đang chờ\./)
  page.unmount()
})

test('requester view uses compact header, stat strip, grouped activity, and keeps Đề nghị đang chạy table', async () => {
  const svData = overview('sv', 30)
  const html = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: svData, initialBanTin: { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false }, user: { name: 'Nguyễn Văn An', preferred_username: '2280600001' } },
    {},
    provideEnv(),
  )
  assert.doesNotMatch(html, /Số liệu 30 ngày gần nhất/)
  assert.doesNotMatch(html, />Nguồn</)
  assert.match(html, /id="so-lieu-running"/)
  assert.match(html, />Đề nghị đang chạy</)
  assert.match(html, /Bạn gửi · /)
})

test('Kênh khách hàng 3-stat strip hides on error or batKenhKhach=false and renders the 3 figures when enabled', async () => {
  const base = overview('lead', 30)
  const navigated: string[] = []

  const hiddenErr = await mountSfc('features/insights/Overview.vue', {
    user: { name: 'Bùi Đức Thắng' },
    callApi: async (path: string) => {
      if (path === '/ban-tin') return EMPTY_BULLETIN
      if (path.startsWith('/truyen-thong/kpi')) throw new Error('404')
      return base
    },
    provide: provideEnv(),
  })
  assert.doesNotMatch(hiddenErr.text, /Khách mới từ kênh/)
  hiddenErr.unmount()

  const hiddenOff = await mountSfc('features/insights/Overview.vue', {
    user: { name: 'Bùi Đức Thắng' },
    callApi: async (path: string) => {
      if (path === '/ban-tin') return EMPTY_BULLETIN
      if (path.startsWith('/truyen-thong/kpi')) {
        return {
          baiDaDang: 3, khachTuFacebook: 12, loiQuyCheDaChan: 5, tongBinhLuan: 24, tongTinNhan: 18,
          batKenhKhach: false, khachMoi7Ngay: 9, choNguoi: 4, biChan7Ngay: 2,
        }
      }
      return base
    },
    provide: provideEnv(),
  })
  assert.doesNotMatch(hiddenOff.text, /Khách mới từ kênh/)
  hiddenOff.unmount()

  const shown = await mountSfc('features/insights/Overview.vue', {
    user: { name: 'Bùi Đức Thắng' },
    callApi: async (path: string) => {
      if (path === '/ban-tin') return EMPTY_BULLETIN
      if (path.startsWith('/truyen-thong/kpi')) {
        return {
          baiDaDang: 3, khachTuFacebook: 12, loiQuyCheDaChan: 5, tongBinhLuan: 24, tongTinNhan: 18,
          batKenhKhach: true, khachMoi7Ngay: 9, choNguoi: 4, biChan7Ngay: 2,
        }
      }
      return base
    },
    provide: provideEnv({ onNavigate: (r) => navigated.push(r) }),
  })
  assert.match(shown.text, /Kênh khách hàng/)
  assert.doesNotMatch(shown.text, /Kênh khách hàng AI/)
  assert.match(shown.text, /9\s*Khách mới từ kênh \(7 ngày\)/)
  assert.match(shown.text, /4\s*Việc đang chờ người/)
  assert.match(shown.text, /2\s*Câu bị Quy chế chặn \(7 ngày\)/)
  await shown.click('mo-truyen-thong')
  assert.deepEqual(navigated, ['truyenThong'])
  shown.unmount()
})

test('core overview keeps ERP annual quotas, full process table (including HR/finance), and risk bulletin visible', async () => {
  const base = overview('lead', 30)
  const data = {
    ...base,
    quotas: [{ code: 'hcth', unit: 'Hành chính', used: 1_000_000, limit: 10_000_000, left: 9_000_000 }],
    table: [
      { key: 'duyet-truyen-thong', name: 'Duyệt bài truyền thông', running: 1, approved: 2, rejected: 0, avgHours: 1, aiWarnRate: 0 },
      { key: 'nghi-phep', name: 'Đơn xin nghỉ phép', running: 2, approved: 1, rejected: 0, avgHours: 2, aiWarnRate: 0 },
    ],
  }
  const html = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: data, initialBanTin: { ...banTin('lead'), syncedAt: SYNCED }, user: { name: 'Quản trị' } },
    {},
    provideEnv(),
  )
  assert.match(html, />Định mức năm</)
  assert.match(html, /Hôm nay anh\/chị cần biết/)
  assert.match(html, /Duyệt bài truyền thông/)
  assert.match(html, /Đơn xin nghỉ phép/)
})

test('useCache caches risk bulletin and overview across unmount/remount, skips second /ban-tin, and RELOAD refreshes in place without clearing on error', async () => {
  clearOverviewCache()
  try {
    const base = overview('lead', 30)
    const firstBulletin: BanTinResponse = { ...banTin('lead'), syncedAt: SYNCED }
    const sampleCard = firstBulletin.the[0] as Record<string, unknown>
    const refreshedBulletin: BanTinResponse = { ...firstBulletin, the: [{ ...sampleCard, ketLuan: 'Bản tin mới sau khi làm mới' }] }
    let banTinCalls = 0
    let failNextBanTin = false
    let nextBulletin: BanTinResponse = firstBulletin
    let holdOverview = false

    // 1. First mount loads /ban-tin once and caches both bulletin and overview figures.
    const first = await mountSfc('features/insights/Overview.vue', {
      user: { name: 'Bùi Đức Thắng', preferred_username: 'bgd.hieutruong' },
      useCache: true,
      callApi: async (path: string) => {
        if (path === '/ban-tin') {
          banTinCalls++
          return nextBulletin
        }
        if (path.startsWith('/truyen-thong/kpi')) throw new Error('404')
        return base
      },
      provide: provideEnv(),
    })
    assert.equal(banTinCalls, 1)
    assert.match(first.text, new RegExp(`Hôm nay anh/chị cần biết ${firstBulletin.the.length} việc`))
    first.unmount()

    // 2. Remount for same user renders cached bulletin + overview immediately even while /overview revalidates, with NO second /ban-tin call.
    const reload = ref(0)
    let releaseOverview: () => void = () => {}
    holdOverview = true
    const second = await mountSfc('features/insights/Overview.vue', {
      user: { name: 'Bùi Đức Thắng', preferred_username: 'bgd.hieutruong' },
      useCache: true,
      callApi: async (path: string) => {
        if (path === '/ban-tin') {
          banTinCalls++
          if (failNextBanTin) throw new Error('network error')
          return nextBulletin
        }
        if (path.startsWith('/truyen-thong/kpi')) throw new Error('404')
        if (holdOverview) {
          return new Promise((resolve) => { releaseOverview = () => resolve(base) })
        }
        return base
      },
      provide: provideEnv({ reload }),
    })
    assert.equal(banTinCalls, 1)
    assert.match(second.text, new RegExp(`Hôm nay anh/chị cần biết ${firstBulletin.the.length} việc`))
    assert.match(second.text, /Lưu lượng hồ sơ/)

    holdOverview = false
    releaseOverview()
    await second.settle()

    // 3. RELOAD forces a fresh /ban-tin request and updates cards in place.
    nextBulletin = refreshedBulletin
    reload.value++
    await second.settle()
    assert.equal(banTinCalls, 2)
    assert.match(second.text, /Hôm nay anh\/chị cần biết 1 việc/)
    assert.match(second.text, /Bản tin mới sau khi làm mới/)

    // 4. RELOAD failure keeps existing bulletin cards visible instead of wiping them.
    failNextBanTin = true
    reload.value++
    await second.settle()
    assert.equal(banTinCalls, 3)
    assert.match(second.text, /Hôm nay anh\/chị cần biết 1 việc/)
    assert.match(second.text, /Bản tin mới sau khi làm mới/)

    second.unmount()
  } finally {
    clearOverviewCache()
  }
})

test('useCache isolates cached risk bulletin per user so another username never sees the first user cache', async () => {
  clearOverviewCache()
  try {
    const base = overview('lead', 30)
    const leadBulletin: BanTinResponse = { ...banTin('lead'), syncedAt: SYNCED }
    const sampleCard = leadBulletin.the[0] as Record<string, unknown>
    const userABulletin: BanTinResponse = {
      ...leadBulletin,
      the: [{ ...sampleCard, ketLuan: 'Cảnh báo riêng của Giám đốc A' }],
    }
    const userBBulletin: BanTinResponse = {
      ...leadBulletin,
      the: [{ ...sampleCard, ketLuan: 'Cảnh báo riêng của Trưởng phòng B' }],
    }

    const pageA = await mountSfc('features/insights/Overview.vue', {
      user: { name: 'Giám đốc A', username: 'bgd.a' },
      useCache: true,
      callApi: async (path: string) => {
        if (path === '/ban-tin') return userABulletin
        if (path.startsWith('/truyen-thong/kpi')) throw new Error('404')
        return base
      },
      provide: provideEnv(),
    })
    assert.match(pageA.text, /Cảnh báo riêng của Giám đốc A/)
    pageA.unmount()

    let userBBanTinCalls = 0
    let resolveUserBBanTin: (value: unknown) => void = () => {}
    const pageB = await mountSfc('features/insights/Overview.vue', {
      user: { name: 'Trưởng phòng B', username: 'tp.b' },
      useCache: true,
      callApi: async (path: string) => {
        if (path === '/ban-tin') {
          userBBanTinCalls++
          return new Promise((resolve) => { resolveUserBBanTin = resolve })
        }
        if (path.startsWith('/truyen-thong/kpi')) throw new Error('404')
        return base
      },
      provide: provideEnv(),
    })
    assert.equal(userBBanTinCalls, 1)
    assert.doesNotMatch(pageB.text, /Cảnh báo riêng của Giám đốc A/)

    resolveUserBBanTin(userBBulletin)
    await pageB.settle()
    assert.match(pageB.text, /Cảnh báo riêng của Trưởng phòng B/)
    pageB.unmount()
  } finally {
    clearOverviewCache()
  }
})
