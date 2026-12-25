// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { banTin, overview, tasks } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'

const SYNCED = '2026-11-07T07:29:47Z'
const EMPTY_BULLETIN = { level: null, items: [], the: [], summary: null, syncedAt: SYNCED, syncError: false, daXuLy: [] }

function provideEnv({ onNavigate = () => {}, query = {} }: { onNavigate?: (...a: unknown[]) => unknown; query?: Record<string, string> } = {}) {
  return {
    [RUN]: (_label: string, fn: () => unknown) => fn(),
    [RELOAD]: ref(0),
    [NAVIGATE]: onNavigate,
    [ROUTE]: ref({ name: 'overview', params: {}, query }),
  }
}

const LINEAGE = { metric: 'x', label: 'x', value: 5, unit: 'count', rule: 'Số hồ sơ đang mở.', period: null, previous: null, ratio: null, limited: false, more: 0, check: null, computedAt: SYNCED,
  sources: [{ name: 'Lịch sử hồ sơ', detail: '' }], items: [{ kind: 'viec', id: 't1', title: 'Mua mực máy in', at: SYNCED, note: 'quá 3 ngày', href: '#/viec/t1' }, { kind: 'vanBan', id: null, title: 'Quyết định 12', at: SYNCED, note: null, href: null }] }
type Answers = Record<string, unknown>
async function open(answers: Answers, props: Record<string, unknown> = {}, env: Parameters<typeof provideEnv>[0] = {}) {
  const calls: string[] = []
  const callApi = async (path: string) => {
    calls.push(path)
    const a = { '/ban-tin': EMPTY_BULLETIN, '/overview/nguon-goc': LINEAGE, ...answers }[path.split('?')[0]!]
    if (a instanceof Error) throw a
    return a
  }
  const page = await mountSfc('features/insights/Overview.vue', { user: { name: 'Bùi Đức Thắng', preferred_username: 'bgd.hieutruong' }, callApi, provide: provideEnv(env), ...props })
  await page.settle()
  return { page, calls }
}
const list = (value: unknown[], failed = '') => ({ news: null, value, loaded: !failed, failed, load: async () => {} })
const H = 3600_000, waits = (...hours: number[]) => hours.map((h, i) => ({ ...tasks('tp')[0]!, id: `w${i}`, title: `Đơn ${i}`, createTime: new Date(Date.now() - h * H).toISOString(), overdue: h >= 72, ownRequest: false }))

test('what waits for the reader stands first, with how much of it is late, and opens the inbox', async () => {
  const went: unknown[] = []
  const { page } = await open({ '/overview': overview('tp', 30), '/ban-tin': banTin('tp') }, { tasks: list([...waits(100, 80, 5), { ...waits(200)[0]!, id: 'sent', ownRequest: true }]) }, { onNavigate: (...a: unknown[]) => went.push(a) })
  assert.match(page.text, /3 việc đang chờ bạn, 2 việc quá 3 ngày/)
  assert.match(page.text, /Chờ lâu nhất: Đơn 0, từ 4 ngày trước\./)
  assert.ok(page.text.indexOf('Cần bạn xử lý') < page.text.indexOf('Số liệu'))
  await page.click('the-viec-cua-toi-own')
  const [name, , query] = went[0] as [string, unknown, { han: string }]
  assert.deepEqual([name, query.han], ['tasks', 'qua'])
})

test('a process administrator reads failed automatic steps and late cases of their processes, and the late ones open as a list', async () => {
  const data = overview('admin', 30), stale = data.cards.find((c) => c.id === 'stale')!.value
  const { page, calls } = await open({ '/overview': data, '/admin/processes': [{ key: 'chi-phi', name: 'Đề nghị chi phí', health: { deadLetters: 2 } }, { key: 'x', name: 'X', health: null }] })
  assert.match(page.text, /2 bước tự động bị lỗi trong Đề nghị chi phí/)
  assert.match(page.text, new RegExp(`${stale} hồ sơ chờ duyệt quá 3 ngày`))
  await page.click('the-cho-lau-mo')
  await page.click('the-cho-lau-own')
  await page.settle()
  assert.ok(calls.some((c) => c.includes('so=stale')))
  assert.match(page.text, /Mua mực máy in/)
})

test('a figure opens the cases it counts; how it is worked out is folded, without names of engines', async () => {
  const { page, calls } = await open({ '/overview': overview('lead', 30) })
  await page.click('so-lieu-nut-stale')
  await page.settle()
  assert.ok(calls.some((c) => c.startsWith('/overview/nguon-goc?') && c.includes('so=stale')))
  assert.ok(page.find((p) => p.href === '#/viec/t1'))
  assert.ok(page.text.indexOf('Mua mực máy in') < page.text.indexOf('Cách tính con số này'))
  assert.doesNotMatch(page.text, /Flowable|Nguồn của/)
  assert.match(String(page.need('so-lieu-nut-stale').props.class), /text-red-deep/)
})

test('a case that waits for its sender says so in the list behind a figure', async () => {
  const item = { kind: 'viec', id: 't1', title: 'Mua đồ', at: SYNCED, note: null, href: null, locked: true, holder: null, since: null, with: 'sender' }
  const { page } = await open({ '/overview': overview('lead', 30), '/overview/nguon-goc': { ...LINEAGE, items: [item] } })
  await page.click('so-lieu-nut-running')
  await page.settle()
  assert.match(page.text, /Mua đồ[\s\S]*Người gửi đang bổ sung/)
})

test('a list that fails can be asked for again', async () => {
  const { page, calls } = await open({ '/overview': overview('lead', 30), '/overview/nguon-goc': new Error('Mạng chậm') })
  await page.click('so-lieu-nut-running')
  await page.settle()
  assert.match(page.text, /Mạng chậm/)
  await page.press('Thử lại')
  assert.equal(calls.filter((c) => c.includes('so=running')).length, 2)
})

test('the figures and the work each fail on their own, with a way to try again', async () => {
  const down = await open({ '/overview': new Error('Mạng chậm') }, { tasks: list(waits(1)) })
  assert.match(down.page.text, /Chưa tải được số liệu: Mạng chậm/)
  assert.match(down.page.text, /1 việc đang chờ bạn/)
  const blind = await open({ '/overview': overview('lead', 30), '/ban-tin': new Error('Mất mạng') })
  assert.match(blind.page.text, /Chưa đọc được hết việc cần xử lý: Mất mạng/)
  assert.doesNotMatch(blind.page.text, /không có việc nào cần bạn/)
  assert.ok(blind.page.el('so-lieu-running'))
  const inbox = await open({ '/overview': overview('tp', 30) }, { tasks: list([], 'Lỗi hộp việc') })
  assert.match(inbox.page.text, /Chưa đọc được hết việc cần xử lý: Lỗi hộp việc/)
})

test('budgets nearest to their limit come first; the weekly bars and the recent events wait behind one press', async () => {
  const quotas = [{ code: 'a', unit: 'Phòng A', used: 1, limit: 50, left: 49 }, { code: 'b', unit: 'Phòng B', used: 29, limit: 30, left: 1 }]
  const html = await renderSfc('features/insights/Overview.vue', { initialData: { ...overview('lead', 30), quotas, limited: true }, initialBanTin: EMPTY_BULLETIN, user: { name: 'An' } }, {}, provideEnv())
  assert.ok(html.indexOf('id="dinh-muc-b"') < html.indexOf('id="dinh-muc-a"'))
  assert.match(html, /id="tong-quan-gioi-han"/)
  const more = html.indexOf('Xem thêm số liệu')
  assert.ok(html.indexOf('id="luu-luong"') > more && html.indexOf('Vừa diễn ra') > more && html.indexOf('Theo ứng dụng') < more)
  assert.doesNotMatch(html, /<details[^>]* open/)
})

test('whoever keeps the budgets sees what each unit has left, without the list of what was spent; nobody else sees that there is one', async () => {
  const { page } = await open({ '/overview': overview('kt', 30) })
  assert.match(page.text, /Ngân sách năm theo đơn vị[\s\S]*Phòng Quản trị - Vật tư[\s\S]*còn lại 800\.000 đ[\s\S]*Còn lại 31\.500\.000 đ/)
  assert.equal(page.find((p) => /mở danh sách/.test(String(p['aria-label'])) && /Vật tư/.test(String(p['aria-label']))), null)
  const lead = await open({ '/overview': overview('lead', 30) })
  assert.ok(lead.page.find((p) => /Vật tư: đã dùng .* mở danh sách/.test(String(p['aria-label']))))
  assert.doesNotMatch((await open({ '/overview': overview('ctsv', 30) })).page.text, /Ngân sách|hạn mức/)
})

test('the leadership reads once whether the organization got faster; a head reads how many requests of the unit went past them', async () => {
  const lead = await open({ '/overview': { ...overview('lead', 30), speed: { avgHours: 18, before: 22, count: 64, countBefore: 62 } } })
  assert.match(lead.page.text, /một hồ sơ xử lý trung bình 18 giờ, nhanh hơn 4 giờ so với 30 ngày trước/)
  assert.ok(lead.page.text.indexOf('Tính chung mọi ứng dụng') < lead.page.text.indexOf('Theo ứng dụng'))
  const young = overview('lead', 30), few = { ...young, speed: { avgHours: 7, before: null, count: 3, countBefore: 0 }, table: young.table!.map((r) => ({ ...r, avgHoursBefore: null })) }
  assert.equal((await open({ '/overview': few })).page.text.match(/để so|chưa so được/g)!.length, 1, 'said once')
  const head = await open({ '/overview': { ...overview('tp', 30), passedOver: 2 } })
  assert.match(head.page.text, /Chưa gồm 2 hồ sơ đang xử lý của đơn vị bạn đã chuyển thẳng lên cấp trên duyệt, không qua bạn\./)
  assert.equal(head.page.el('nhanh-hay-cham'), null)
  assert.equal((await open({ '/overview': { ...overview('tp', 30), passedOver: 0 } })).page.el('chua-gom'), null)
})

test('applications with late cases come first, those without any case are only named', async () => {
  const row = (key: string, more: object) => ({ key, name: key.toUpperCase(), running: 0, overdue: 0, completed: 0, approved: 0, rejected: 0, approvalRate: null, avgHours: null, aiWarnRate: null, ...more })
  const table = [row('a', { running: 9 }), row('b', { running: 2, overdue: 1 }), row('c', {})]
  const html = await renderSfc('features/insights/Overview.vue', { initialData: { ...overview('lead', 30), table }, initialBanTin: EMPTY_BULLETIN, user: { name: 'An' } }, {}, provideEnv())
  assert.ok(html.indexOf('id="quy-trinh-b"') < html.indexOf('id="quy-trinh-a"') && html.indexOf('id="quy-trinh-a"') < html.indexOf('id="quy-trinh-c"'))
  assert.match(html, /1 ứng dụng chưa có hồ sơ trong 30 ngày/)
  assert.match(html, /aria-label="Chờ quá 3 ngày, B: 1, mở danh sách"/)
  assert.doesNotMatch(html, /cảnh báo|Tỷ lệ duyệt/)
})

test('activity feed groups consecutive ago() strings, maps icons & text, keeps <time datetime>, and folds past 5', async () => {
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
  assert.match(page.text, /Hoàng Văn Dũng duyệt · Mua mực máy in/)
  // Viewer's own name becomes "Bạn · title".
  assert.match(page.text, /Bạn từ chối · Mua kệ sắt/)
  assert.match(page.text, /Trần Thị Bình yêu cầu bổ sung · Giấy xác nhận/)
  assert.match(page.text, /Cấp 3 văn bản · Duyệt tờ trình/)
  assert.match(page.text, /Thu hồi 1 văn bản · Giấy xác nhận/)
  // 6th item is folded behind "Xem thêm 1".
  assert.doesNotMatch(page.text, /Sự kiện lạ chưa biết mã/)
  assert.match(page.text, /Xem thêm 1/)
  await page.click('vua-dien-ra-them')
  assert.match(page.text, /Sự kiện lạ chưa biết mã/)
  assert.match(page.text, /Thu gọn/)
  page.unmount()

  // SSR verify <time datetime> and icons.
  const html = await renderSfc(
    'features/insights/Overview.vue',
    { initialData: { ...base, activity: activity.slice(0, 4) }, initialBanTin: EMPTY_BULLETIN, user: { name: 'Bùi Đức Thắng' } },
    {},
    provideEnv(),
  )
  assert.equal((html.match(/<time\b[^>]*datetime="/g) ?? []).length, 4)
  assert.match(html, /data-icon="check"/)
  assert.match(html, /data-icon="x"/)
  assert.match(html, /data-icon="undo-2"/)
  assert.match(html, /data-icon="file-text"/)
})

test('a requester sees their running requests as a table', async () => {
  const html = await renderSfc('features/insights/Overview.vue', { initialData: overview('sv', 30), initialBanTin: EMPTY_BULLETIN, user: { name: 'Nguyễn Văn An' } }, {}, provideEnv())
  assert.match(html, /id="so-lieu-running"/)
  assert.match(html, /Đề nghị đang xử lý/)
  assert.match(html, /Bạn gửi · /)
})
