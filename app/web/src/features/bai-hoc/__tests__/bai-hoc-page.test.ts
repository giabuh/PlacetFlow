// SPDX-License-Identifier: Apache-2.0
// "Lý do hay bị trả lại": what a reviewer reads, and how an administrator keeps a reason from coming back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { baiHoc } from '../../../../dev/fixtures.ts'
import { NAVIGATE } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'

const KEY = 'de-nghi-chi-phi'
const GRAPH = { nodes: [{ id: 's', kind: 'start', props: { fields: [{ id: 'title', name: 'Loại chi', type: 'enum' }, { id: 'muc2', name: 'Số tiền', type: 'long' }, { id: 'attachment', name: 'Tệp đính kèm', type: 'string' }] } }], edges: [],
  tables: [{ role: 'reasons', inputs: [], rows: [] }] }
const FORM = { deXuat: { loai: 'sua_muc', muc: 'attachment', ten: 'Tệp đính kèm', batBuoc: true, goiY: 'Kèm biên bản', lyDo: '11 đề nghị bị trả lại.', boi: 'ai' }, version: 3 }
async function open({ admin = true, initial = baiHoc(KEY, admin), reply = {} as Record<string, unknown> } = {}) {
  const sent: [string, unknown][] = [], went: unknown[][] = []
  const page = await mountSfc('features/bai-hoc/BaiHoc.vue', { initial, username: 'qt', provide: { [NAVIGATE]: (...a: unknown[]) => { went.push(a) } },
    callApi: async (path: string, options?: { method?: string; body?: unknown }) => {
      if (options?.method === 'POST') sent.push([path, options.body])
      const all: Record<string, unknown> = { '/bai-hoc/de-xuat': FORM, ['/admin/canvas/process/' + KEY]: { graph: GRAPH, version: 3 }, '/admin/canvas/check': { findings: [] }, '/admin/canvas/deploy': { key: KEY, version: 4 }, ...reply }
      const r = all[path.split('?')[0]!]
      const value = typeof r === 'function' ? (r as (b: unknown) => unknown)(options?.body) : r
      if (value instanceof Error) throw value
      if (value === undefined) throw new Error('unexpected ' + path)
      return value
    } })
  await page.settle()
  const confirm = async () => { (page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: object) => void)({ preventDefault() {} }); await page.settle(); await page.settle() }
  const pick = async (way: string) => { (page.need('cach-' + way).props['onUpdate:modelValue'] as (v: string) => void)(way); await page.settle() }
  return { page, sent, went, confirm, pick }
}

test('a reason is one block: how often and where most, and the cases behind it; a reviewer has nothing else to press', async () => {
  const { page } = await open({ admin: false })
  assert.match(page.text, /Chưa có biên bản nghiệm thu/)
  assert.match(page.text, /11 lần trong 12 tháng \(7 lần từ chối, 4 lần yêu cầu bổ sung\), nhiều nhất ở Phòng Quản trị - Vật tư\./)
  assert.match(page.text, /Gần nhất 29\/10\/2026/)
  assert.ok(page.el('xem-ly-do-0'))
  assert.equal(page.el('sua-ly-do-0'), null)
  assert.doesNotMatch(page.text, /Không nhắc/)
})

test('the cases behind a reason: links to those one may open, a word about the others; a failure can be tried again', async () => {
  let up = false
  const { page } = await open({ reply: { '/bai-hoc/ho-so': () => up ? { total: 11, rows: [{ id: 'p1', title: 'Mua ghế', at: '2026-10-02T00:00:00Z', state: 'Từ chối', href: '#/ung-dung/x/ho-so/p1' }] } : apiError(502, { message: 'Chưa đọc được' }) } })
  await page.click('xem-ly-do-0')
  await page.settle()
  assert.match(page.text, /Chưa tải được hồ sơ: Chưa đọc được/)
  up = true
  await page.press('Thử lại')
  await page.settle()
  assert.ok(page.find((p) => p.href === '#/ung-dung/x/ho-so/p1'))
  assert.match(page.text, /Mua ghế/)
  assert.match(page.text, /Còn 10 hồ sơ khác/)
})

test('one dialog offers both ways; the form change opens a draft and puts nothing into use', async () => {
  const kept = new Map<string, string>()
  globalThis.localStorage = { setItem: (k: string, v: string) => { kept.set(k, v) } } as unknown as Storage
  const { page, sent, went, confirm } = await open()
  await page.click('sua-ly-do-0')
  await page.settle()
  assert.ok(page.el('cach-bieu-mau') && page.el('cach-quy-tac') && page.el('nhac-khi-dien'))
  assert.match(page.text, /AI gợi ý/)
  await confirm()
  assert.deepEqual(went.map((x) => [x[0], x[1]]), [['canvasOpen', { key: KEY }]])
  assert.equal(kept.size, 1)
  assert.ok(!sent.some(([path]) => path.includes('deploy')))
})

test('a rule is checked and put into use with one press; remarks are shown first and a second press goes on', async () => {
  const item = { ...baiHoc(KEY).items[0]!, rule: { text: 'x', category: 'thiet-bi', min: 1, version: 4, by: 'qt', at: '' } }
  let findings: object[] = [{ severity: 'warning', message: 'Bảng có dòng trùng' }]
  const { page, sent, confirm, pick } = await open({ reply: { '/admin/canvas/check': () => ({ findings }), '/bai-hoc/luat': { item } } })
  await page.click('sua-ly-do-0')
  await page.settle()
  await pick('quy-tac')
  await confirm()
  assert.match(page.text, /Bảng có dòng trùng/)
  assert.ok(!sent.some(([path]) => path.includes('deploy')), 'a remark is read before it is passed over')
  findings = []
  await confirm()
  assert.deepEqual(sent.map(([path]) => path), ['/bai-hoc/de-xuat', '/admin/canvas/check', '/admin/canvas/deploy', '/bai-hoc/luat'])
  assert.deepEqual(sent.at(-1)![1], { quyTrinh: KEY, ma: item.ma, version: 4, text: 'Chưa có biên bản nghiệm thu', category: 'thiet-bi', min: 21_000_000 })
  assert.match(page.text, /Đã đưa bản 4 vào sử dụng/)
  assert.match(page.text, /Đã có quy tắc từ bản 4/)
  assert.equal(page.focused, 'ly-do-xong')
})

test('an error of the check stops it; a version somebody else put into use meanwhile is said and nothing is recorded', async () => {
  const wrong = await open({ reply: { '/admin/canvas/check': { findings: [{ severity: 'error', message: 'Bước Duyệt chưa có người' }] } } })
  await wrong.page.click('sua-ly-do-0'); await wrong.page.settle()
  await wrong.pick('quy-tac')
  await wrong.confirm(); await wrong.confirm()
  assert.match(wrong.page.text, /Bước Duyệt chưa có người/)
  assert.ok(!wrong.sent.some(([path]) => path.includes('deploy')))
  const late = await open({ reply: { '/admin/canvas/deploy': apiError(409, { message: 'Đã có bản mới hơn' }) } })
  await late.page.click('sua-ly-do-0'); await late.page.settle()
  await late.pick('quy-tac')
  await late.confirm()
  assert.match(late.page.text, /Đã có bản mới hơn/)
  assert.ok(!late.sent.some(([path]) => path === '/bai-hoc/luat'))
})

test('the reminder to senders is a switch that counts at once', async () => {
  const item = { ...baiHoc(KEY).items[0]!, hidden: true }
  const { page, sent } = await open({ reply: { '/bai-hoc/an': { item } } })
  await page.click('sua-ly-do-0')
  await page.settle()
  await page.check('nhac-khi-dien', false)
  await page.settle()
  assert.deepEqual(sent.at(-1), ['/bai-hoc/an', { quyTrinh: KEY, ma: item.ma, an: true }])
  assert.match(page.text, /Không nhắc người gửi/)
})

test('no way to offer, no process, no answer', async () => {
  const none = await open({ initial: { ...baiHoc(KEY), reasonsTable: false }, reply: { '/bai-hoc/de-xuat': { deXuat: null, version: 3 } } })
  await none.page.click('sua-ly-do-0')
  await none.page.settle()
  assert.match(none.page.text, /Chưa có gợi ý sửa nào/)
  assert.equal(none.page.el('cach-quy-tac'), null)
  await none.page.click('sua-ly-do-mo')
  assert.deepEqual(none.went, [['canvasOpen', { key: KEY }]])
  assert.match((await open({ initial: { processes: [], quyTrinh: null, quanTri: false, fields: null, reasonsTable: false, items: [] } as never })).page.text, /chưa phụ trách quy trình nào/)
  const down = await open({ initial: null as never, reply: { '/bai-hoc': apiError(502, { message: 'Chưa đọc được bài học' }) } })
  assert.match(down.page.text, /Chưa tải được các lý do/)
})
