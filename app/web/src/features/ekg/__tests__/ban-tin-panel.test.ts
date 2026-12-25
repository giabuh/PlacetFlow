// SPDX-License-Identifier: Apache-2.0
// "Cần bạn xử lý" at the top of the overview: one ranked list with one main button; nothing reaches the server before the reader
// confirms, and the row says what was done; what was checked can be taken back; empty and failed never look alike.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { banTin, banTinGiaoTam } from '../../../../dev/fixtures.ts'
import { NAVIGATE } from '../../../core/run.ts'

const TODAY = '2026-11-07', SYNCED = '2026-11-07T07:29:47Z'
const OVERDUE = 'overdue:duyet-to-trinh:tpReview'
const leader = () => ({ ...banTin('lead', { today: TODAY }), syncedAt: SYNCED })
const EMPTY = { level: null, items: [], the: [], summary: null, syncedAt: SYNCED, syncError: false, daXuLy: [] }
const MINE = { id: 'viec-cua-toi', ketLuan: '7 việc đang chờ bạn, 2 việc quá 3 ngày', chiTiet: 'Chờ lâu nhất: Đơn A.', nhan: 'Mở Việc cần làm', gap: true }
const LAN = { username: 'tp.kho', ten: 'Ngô Thị Lan', soHoSo: 2 }, HA = { username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 }

type Call = { path: string; method: string; body: unknown }
const answers = (more: Record<string, unknown> = {}) => {
  const calls: Call[] = []
  const all: Record<string, unknown> = { 'GET /ban-tin/nhac': { nguoiNhan: [HA, LAN], daNhac: [], kenh: null }, 'GET /ban-tin/giao-tam': banTinGiaoTam(),
    'POST /ban-tin/nhac': { daGui: 2, trangThai: 'da-xep-hang', nguoiNhan: [HA, LAN], daNhac: [], thongBao: 'Bạn đã nhắc Hoàng Thu Hà, Ngô Thị Lan về 7 hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ.' },
    'POST /ban-tin/giao-tam': { daGiao: 2 }, 'POST /ban-tin/da-kiem-tra': { ok: true }, 'POST /ban-tin/da-kiem-tra/hoan-tac': { ok: true }, ...more }
  return { calls, callApi: async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    const method = opts.method ?? 'GET', a = all[`${method} ${path.split('?')[0]}`]
    calls.push({ path, method, body: opts.body })
    if (a instanceof Error) throw a
    return a
  } }
}
const mount = (props: Record<string, unknown>) => mountSfc('features/ekg/BanTinPanel.vue', props)

test('one ranked list: the reader\'s own late work first and open, five rows, the rest behind one press', async () => {
  const data = leader()
  const page = await mount({ banTin: data, own: [MINE] })
  assert.match(page.text, /Cần bạn xử lý · \d/)
  assert.equal(page.need('the-viec-cua-toi-mo').props['aria-expanded'], true)
  assert.match(page.text, /Chờ lâu nhất: Đơn A\./)
  assert.equal(page.need(`the-${OVERDUE}-mo`).props['aria-expanded'], false)
  const last = data.the.at(-1)!
  assert.ok(!page.text.includes(last.ketLuan))
  await page.click('can-xu-ly-them')
  assert.ok(page.text.includes(last.ketLuan))
  await page.click(`the-${OVERDUE}-mo`)
  assert.equal(page.need('the-viec-cua-toi-mo').props['aria-expanded'], false, 'one row open at a time')
  assert.doesNotMatch(page.text, /anh\/chị|Mattermost|đồ thị|phiếu/i)
})

test('a leader\'s own fresh work stands under what is urgent', async () => {
  const page = await mount({ banTin: leader(), own: [{ ...MINE, gap: false, sauGap: true }] })
  assert.equal(page.need(`the-${OVERDUE}-mo`).props['aria-expanded'], true)
  assert.ok(page.text.indexOf('chờ ở bước') < page.text.indexOf(MINE.ketLuan))
})

test('items about one supplier are one row, each with its own words and buttons', async () => {
  const data = leader()
  const [a, b] = data.the.filter((c) => c.nhom)
  assert.equal(a!.nhom, b!.nhom)
  const page = await mount({ banTin: data })
  assert.equal(page.el(`the-${b!.key}-mo`), null)
  await page.click(`the-${a!.key}-mo`)
  assert.ok(page.text.includes(a!.chiTiet) && page.text.includes(b!.chiTiet))
  assert.ok(page.el(`the-${a!.key}-${a!.nut[0]!.ma}`) && page.el(`the-${b!.key}-${b!.nut[0]!.ma}`))
})

test('late reviews that wait only for the reader are not told twice; without the reader\'s own list they are', async () => {
  const late = { ...leader().the[0]!, nut: [{ ma: 'xu-ly', nhan: 'Xử lý', link: { route: 'tasks', query: {} } }] }
  const banTinMine = { ...EMPTY, the: [late] }
  assert.ok(!(await mount({ banTin: banTinMine, own: [MINE], ownWork: true })).text.includes(late.ketLuan))
  assert.ok((await mount({ banTin: banTinMine })).text.includes(late.ketLuan))
})

test('Nhắc names the people before anything is sent, then the row says so and the button is gone', async () => {
  const { calls, callApi } = answers()
  const page = await mount({ banTin: leader(), callApi })
  await page.click(`the-${OVERDUE}-nhac`)
  await page.settle()
  assert.match(page.text, /Hoàng Thu Hà \(5 hồ sơ\), Ngô Thị Lan \(2 hồ sơ\) sẽ thấy lời nhắc ngay trên việc của họ, trong Việc cần làm\./)
  assert.deepEqual(calls.map((c) => c.method), ['GET'])
  await page.press('Gửi lời nhắc')
  assert.deepEqual(calls.at(-1), { path: '/ban-tin/nhac', method: 'POST', body: { key: OVERDUE } })
  assert.ok(page.el(`the-${OVERDUE}-phan-hoi`))
  assert.match(page.text, /Bạn đã nhắc Hoàng Thu Hà, Ngô Thị Lan về 7 hồ sơ quá hạn\./)
  assert.equal(page.el(`the-${OVERDUE}-nhac`), null)
})

test('a reminder nobody would get cannot be sent; a failed read says why', async () => {
  const again = answers({ 'GET /ban-tin/nhac': { nguoiNhan: [], daNhac: [LAN] } })
  let page = await mount({ banTin: leader(), callApi: again.callApi })
  await page.click(`the-${OVERDUE}-nhac`)
  await page.settle()
  assert.match(page.text, /Hôm nay Ngô Thị Lan đã được nhắc rồi\./)
  await page.press('Gửi lời nhắc')
  assert.equal(again.calls.length, 1)
  page = await mount({ banTin: leader(), callApi: answers({ 'GET /ban-tin/nhac': new Error('Mạng chậm') }).callApi })
  await page.click(`the-${OVERDUE}-nhac`)
  await page.settle()
  assert.match(page.text, /Mạng chậm/)
  assert.doesNotMatch(page.text, /Không còn ai khác/)
})

test('Giao người khác needs a person and a reason; afterwards the row says who has it and offers to change the person, not what is done', async () => {
  const { calls, callApi } = answers()
  const page = await mount({ banTin: leader(), callApi })
  await page.click(`the-${OVERDUE}-giao-tam`)
  await page.settle()
  assert.match(page.text, /Lê Thu Hà · Chuyên viên · Phòng Hành chính - Tổng hợp/)
  await page.press('Giao')
  await page.check('giao-tam-nguoi-cv.hcth')
  await page.input('ban-tin-ly-do', 'ab')
  await page.press('Giao')
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
  await page.input('ban-tin-ly-do', 'Chị Lan nghỉ phép')
  await page.press('Giao')
  assert.deepEqual(calls.at(-1)!.body, { key: OVERDUE, viec: ['task-od1', 'task-od2'], username: 'cv.hcth', lyDo: 'Chị Lan nghỉ phép' })
  assert.match(page.text, /Bạn đã giao 2 hồ sơ cho Lê Thu Hà lúc \d\d:\d\d\./)
  assert.ok(page.el(`the-${OVERDUE}-giao-tam`))
  assert.match(page.text, /Đổi người/)
  assert.equal(page.el(`the-${OVERDUE}-nhac`), null)
})

test('Giao người khác never offers a person the case they sent; without that case they can be chosen', async () => {
  const { calls, callApi } = answers()
  const page = await mount({ banTin: leader(), callApi })
  await page.click(`the-${OVERDUE}-giao-tam`)
  await page.settle()
  assert.equal(page.el('giao-tam-nguoi-nv.hcth'), null)
  assert.match(page.text, /Đang giữ: Phạm Trưởng Phòng/)
  assert.match(page.text, /Vì sao không thấy một người\?/)
  assert.match(page.text, /Không có trong danh sách: Phạm Trưởng Phòng \(đang giữ hồ sơ này\); Trần Thị Bích \(người gửi không tự duyệt\)\./)
  assert.ok(page.text.indexOf('Đinh Công Sơn') < page.text.indexOf('Bạn (Nguyễn Hiệu Trưởng)') && page.text.indexOf('Bạn (Nguyễn Hiệu Trưởng)') < page.text.indexOf('Lê Thu Hà'), 'heads, leaders, staff')
  await page.check('giao-tam-viec-task-od1', false)
  await page.check('giao-tam-nguoi-nv.hcth')
  assert.doesNotMatch(page.text, /người gửi không tự duyệt/)
  await page.check('giao-tam-viec-task-od1')
  await page.input('ban-tin-ly-do', 'Chị Lan nghỉ phép')
  assert.equal(page.el('giao-tam-nguoi-nv.hcth'), null)
  await page.press('Giao')
  assert.equal(calls.some((c) => c.method === 'POST'), false, 'the choice was taken back, so nothing is sent')
})

test('nobody fits every ticked case: the panel says so and hands them over one by one, the leader among the people', async () => {
  const [a, b] = ['task-od1', 'task-od2'], list = banTinGiaoTam()
  const goiY = list.goiY.flatMap((p) => (p.username === 'tp.qtvt' ? { ...p, viec: [a] } : p.toi ? { ...p, viec: [b] } : []))
  const { calls, callApi } = answers({ 'GET /ban-tin/giao-tam': { ...list, goiY, vang: [{ ten: 'Đinh Công Sơn', vi: 'giu', viec: [b] }, { ten: 'Nguyễn Hiệu Trưởng', vi: 'gui', viec: [a], toi: true }] }, 'POST /ban-tin/giao-tam': { daGiao: 1 } })
  const taken: string[] = []
  const page = await mount({ banTin: leader(), callApi, onTaken: () => taken.push('x') })
  await page.click(`the-${OVERDUE}-giao-tam`)
  await page.settle()
  assert.match(page.text, /Không có một người nào nhận được cả 2 hồ sơ đã chọn\./)
  await page.click('giao-tam-tung-ho-so')
  await page.check('giao-tam-nguoi-tp.qtvt')
  assert.equal(page.el('giao-tam-nguoi-bgd.hieutruong'), null)
  await page.input('ban-tin-ly-do', 'Chị Lan nghỉ phép')
  await page.press('Giao')
  assert.match(page.text, /Bạn đã giao “Tờ trình mua máy chiếu phòng B2\.04” cho Đinh Công Sơn/)
  assert.match(page.text, /đây là hồ sơ cuối/)
  assert.equal(page.el('giao-tam-nguoi-tp.qtvt'), null)
  await page.check('giao-tam-nguoi-bgd.hieutruong')
  await page.press('Giao')
  assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => c.body), [{ key: OVERDUE, viec: [a], username: 'tp.qtvt', lyDo: 'Chị Lan nghỉ phép' }, { key: OVERDUE, viec: [b], username: 'bgd.hieutruong', lyDo: 'Chị Lan nghỉ phép' }])
  assert.match(page.text, /Bạn đã nhận “Tờ trình in ấn tài liệu hội nghị” lúc \d\d:\d\d\. Mở Việc cần làm để quyết định\./)
  assert.deepEqual(taken, ['x'], 'the inbox is read again')
})

test('Đã kiểm tra needs a reason and reads the list again; one\'s own mark can be taken back', async () => {
  const { calls, callApi } = answers()
  const data = leader(), card = data.the.find((c) => c.code === 'sharedContact')!
  let reloads = 0
  const reload = async () => { reloads++ }
  const page = await mount({ banTin: data, callApi, reload })
  await page.click(`the-${card.key}-mo`)
  await page.click(`the-${card.key}-da-kiem-tra`)
  await page.press('Lưu')
  assert.equal(calls.length, 0)
  await page.input('ban-tin-ly-do', 'Đã gọi xác minh')
  await page.press('Lưu')
  assert.deepEqual([calls.length, reloads], [1, 1])
  const mark = { key: card.key, ketLuan: card.ketLuan, nguoi: 'Nguyễn Hiệu Trưởng', luc: SYNCED, lyDo: 'Đã gọi xác minh', cuaToi: true }
  const after = await mount({ banTin: { ...EMPTY, daXuLy: [mark, { ...mark, key: 'x', cuaToi: false }] }, callApi, reload })
  assert.match(after.text, /Đã xử lý hôm nay \(2\)/)
  assert.match(after.text, /Nguyễn Hiệu Trưởng đã kiểm tra lúc 14:29: Đã gọi xác minh/)
  assert.equal(after.el('hoan-tac-x'), null)
  await after.click(`hoan-tac-${card.key}`)
  await after.settle()
  assert.deepEqual(calls.at(-1), { path: '/ban-tin/da-kiem-tra/hoan-tac', method: 'POST', body: { key: card.key } })
  assert.equal(reloads, 2)
})

test('a link opens the place of the item; a question goes to the assistant, and is not offered without one', async () => {
  const data = leader(), opened: unknown[] = [], asked: unknown[] = []
  const budget = data.the.find((c) => c.code === 'budgetRunOut')!
  const props = { banTin: { ...data, the: [data.the[0]!, budget] }, onOpen: (l: unknown) => opened.push(l), onHoi: (q: unknown) => asked.push(q), provide: { [NAVIGATE]: (...a: unknown[]) => opened.push(a) } }
  const page = await mount(props)
  await page.click(`the-${OVERDUE}-xem`)
  const link = data.the[0]!.nut.at(-1)!.link!
  assert.deepEqual(opened, [link, [link.route, {}, link.query]])
  await page.click(`the-${budget.key}-mo`)
  await page.click(`the-${budget.key}-hoi`)
  assert.deepEqual(asked, [budget.nut.at(-1)!.cau])
  const without = await mount({ ...props, canAsk: false })
  await without.click(`the-${budget.key}-mo`)
  assert.equal(without.el(`the-${budget.key}-hoi`), null)
})

test('nothing to do, not read yet, and not readable are three different things', async () => {
  assert.match((await mount({ banTin: EMPTY })).text, /Hôm nay không có việc nào cần bạn\./)
  assert.match((await mount({ banTin: EMPTY })).text, /Dữ liệu lúc 14:29/)
  const wait = await mount({ loading: true })
  assert.doesNotMatch(wait.text, /không có việc/)
  let again = 0
  const failed = await mount({ failed: 'Mạng chậm', reload: async () => { again++ } })
  assert.match(failed.text, /Chưa đọc được hết việc cần xử lý: Mạng chậm/)
  assert.doesNotMatch(failed.text, /không có việc/)
  await failed.press('Thử lại')
  assert.equal(again, 1)
  assert.match((await mount({ banTin: { ...EMPTY, syncError: true } })).text, /Dữ liệu tổ chức chưa cập nhật được/)
})

test('only a model\'s summary is offered, and it is folded', async () => {
  const data = leader()
  const page = await mount({ banTin: data })
  const text = (data.summary as { text: string }).text
  assert.ok(!page.text.includes(text))
  await page.press('Tóm tắt của trợ lý')
  assert.ok(page.text.includes(text))
  assert.doesNotMatch((await mount({ banTin: { ...data, summary: { text: 'x', by: 'template' } } })).text, /Tóm tắt/)
})
