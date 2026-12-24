// SPDX-License-Identifier: Apache-2.0
// The three design tools (catalogue, send a part of a new process, try cases on the draft), run against a fake context that
// answers like the routes, plus one pass through the real door for the tool list.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { thietKeTools, NOTE_TEXT } from '../tools/thiet-ke.ts'
import { PARAMETERS } from '../../builder/proposal-prompts.ts'
import { NOTE_CODES } from '../../builder/proposal-repair.ts'
import { harness } from './helper.ts'
import type { HttpMethod, McpTool, ToolCtx, ToolResponse } from '../types.ts'

const by = Object.fromEntries(thietKeTools.map((t) => [t.name, t]))
const link = (h: string) => `http://x/#/${h}`
const ID = '11111111-1111-4111-8111-111111111111'
const ans = (r: unknown) => (typeof r === 'number' ? { status: r, body: null } : { status: 200, body: r })
// routes: 'METHOD path' -> answer or a function of the body; every call is recorded.
const ctx = (routes: Record<string, unknown>) => {
  const seen: Array<[string, string, unknown]> = []
  const call = (method: HttpMethod) => async (p: string, b?: unknown) => { seen.push([method, p, b]); const r = routes[`${method} ${p}`]; return r === undefined ? { status: 404, body: null } : ans(typeof r === 'function' ? r(b) : r) }
  return { link, get: call('GET'), post: call('POST'), seen } as unknown as ToolCtx & { seen: Array<[string, string, unknown]> }
}
const catalog = {
  sources: [{ view: 'nhan_su', nhan: 'Nhân sự', cot: { ma: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, cap: { nhan: 'Cấp', kieu: 'number', thu_tu: 2 } }, ca_nhan: true, cot_nhom_duyet: [] }],
  roles: [{ ma: 'truong-phong', ten: 'Trưởng phòng' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị' }],
  templates: [{ code: 'giay-de-nghi', label: 'Giấy đề nghị' }],
}
const kept = { fields: [{ id: 'muc1', name: 'Nội dung', type: 'string' }], lookups: [{ view: 'nhan_su', name: 'ns' }], rules: 1, approvals: [{ name: 'Trưởng phòng duyệt' }] }
const sent = { nhap: ID, ten: 'Đề nghị', phan: 1, kept, notes: [], failed: false, complete: false }

test('danh_muc_thiet_ke shows sources, columns, roles and templates and no data row', async () => {
  const r = await by.danh_muc_thiet_ke.run({}, ctx({ 'GET /api/admin/builder/catalog': catalog }))
  for (const s of ['nhan_su', 'Nhân sự', 'cap', 'truong-phong', 'giay-de-nghi']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('quan-tri-quy-trinh'))
  assert.ok(!r.isError)
})

test('danh_muc_thiet_ke drops whole lines, never half of one, and says how many', async () => {
  const sources = Array.from({ length: 200 }, (_, i) => ({ ...catalog.sources[0], view: `nguon_${i}`, nhan: 'N'.repeat(60) }))
  const r = await by.danh_muc_thiet_ke.run({}, ctx({ 'GET /api/admin/builder/catalog': { ...catalog, sources } }))
  assert.ok(r.text.length <= 8000)
  assert.match(r.text, /còn \d+ dòng/)
  assert.ok(r.text.split('\n').every((l) => !l.startsWith('- nguon_') || l.endsWith(')')))
})

test('soan_quy_trinh describes the three parts in order and the schema offers each part', () => {
  const t = by.soan_quy_trinh
  assert.match(t.description, /theo thứ tự/)
  assert.equal((t.input.properties as Record<string, { type?: string }>).noiDung.type, 'object')
  for (const n of [1, 2, 3] as const) assert.ok(t.description.includes(JSON.stringify(PARAMETERS[n])), `schema ${n}`)
  assert.deepEqual((t.input.properties as Record<string, { enum?: number[] }>).phan.enum, [1, 2, 3])
  assert.deepEqual((t.input.required as string[]).sort(), ['noiDung', 'phan'])
  assert.equal(t.kind, 'draft')
})

test('soan_quy_trinh sends the part and returns the ids later parts use', async () => {
  const c = ctx({ 'POST /api/admin/canvas/nhap': sent })
  const r = await by.soan_quy_trinh.run({ phan: 1, noiDung: { name: 'Đề nghị', fields: [] } }, c)
  assert.deepEqual(c.seen[0], ['POST', '/api/admin/canvas/nhap', { phan: 1, noiDung: { name: 'Đề nghị', fields: [] } }])
  for (const s of [ID, 'muc1', 'Nội dung', 'nhan_su', 'Trưởng phòng duyệt']) assert.ok(r.text.includes(s), s)
  assert.deepEqual(r.log, { cau: `soan_quy_trinh ${ID} phan 1` })
  assert.ok(!r.isError)
})

test('soan_quy_trinh passes nhap on and prints a note as code, params and a sentence', async () => {
  const c = ctx({ 'POST /api/admin/canvas/nhap': { ...sent, phan: 2, notes: [{ step: 3, kind: 'check', code: 'source_unknown', params: { view: 'x_y' } }] } })
  const r = await by.soan_quy_trinh.run({ nhap: ID, phan: 2, noiDung: { lookups: [], rules: [] } }, c)
  assert.equal((c.seen[0][2] as { nhap?: string }).nhap, ID)
  assert.ok(r.text.includes('source_unknown') && !r.text.includes('{"view"') && r.text.includes('«x_y» không có trong danh mục'))
})

test('soan_quy_trinh says which part to send again when the repair gave up', async () => {
  const c = ctx({ 'POST /api/admin/canvas/nhap': { ...sent, phan: 2, failed: true, notes: [{ step: 3, kind: 'fill', code: 'part_failed', params: { part: 2, steps: [3, 4] } }] } })
  const r = await by.soan_quy_trinh.run({ nhap: ID, phan: 2, noiDung: 5 }, c)
  assert.ok(r.text.includes('Phần này chưa dùng được, hãy gửi lại phần 2') && !r.text.includes('bước 3'))
})

test('soan_quy_trinh after part 3 returns errors, warnings, approval ids and the canvas link', async () => {
  const c = ctx({ 'POST /api/admin/canvas/nhap': { ...sent, phan: 3, complete: true, keyStatus: 'new', steps: [{ id: 'duyet_1', name: 'Trưởng phòng duyệt' }],
    findings: [{ severity: 'error', message: 'Thiếu mẫu văn bản' }, { severity: 'warning', message: 'Bước nên có nhóm' }] } })
  const r = await by.soan_quy_trinh.run({ nhap: ID, phan: 3, noiDung: {} }, c)
  for (const s of ['Thiếu mẫu văn bản', 'Bước nên có nhóm', 'duyet_1: «Trưởng phòng duyệt»', 'new', link(`khung-ve?ban-nhap=${ID}`)]) assert.ok(r.text.includes(s), s)
  assert.ok(r.text.indexOf('Lỗi') < r.text.indexOf('Thiếu mẫu') && r.text.indexOf('Thiếu mẫu') < r.text.indexOf('Cảnh báo'))
})

test('soan_quy_trinh shows the server message for a part sent out of order', async () => {
  const r = await by.soan_quy_trinh.run({ nhap: ID, phan: 3, noiDung: {} }, { post: async () => ({ status: 400, body: { message: 'Hãy gửi phần trước đó trước' } }) } as unknown as ToolCtx)
  assert.ok(r.isError && r.text.includes('Hãy gửi phần trước đó trước'))
})

test('every note code has a sentence', () => {
  for (const code of NOTE_CODES) assert.equal(typeof NOTE_TEXT[code], 'function', code)
  assert.ok(NOTE_TEXT.unsupported_ask({ what: 'timer' }).includes('hẹn giờ') && NOTE_TEXT.unsupported_ask({ what: 'zzz' }))
  for (const code of NOTE_CODES) assert.ok(NOTE_TEXT[code]({ name: 'a', label: 'b', view: 'v', reason: 'r', level: 'l', group: 'g', steps: [1], part: 1 }), code)
})

const graph = { nodes: [{ id: 'bd', name: 'Bắt đầu' }, { id: 'duyet_1', name: 'Trưởng phòng duyệt' }, { id: 'kt', name: 'Xong' }] }
const draft = { spec: { name: 'Đề nghị' }, notes: [{ code: 'x' }], aiCriteria: ['a'], ghi: [] }
const route = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  [`GET /api/admin/canvas/nhap/${ID}`]: draft,
  'POST /api/admin/canvas/from-spec': { graph: { raw: true }, notes: [], aiCriteria: [] },
  'POST /api/admin/canvas/check': { graph, findings: [], keyStatus: 'new' },
  ...over,
})
const values = { muc1: 'Họp' }

test('chay_thu_quy_trinh maps cases onto try-batch and prints each path', async () => {
  const c = ctx(route({ 'POST /api/admin/canvas/try-batch': { results: [{ path: [{ node: 'bd', port: 'out', edge: 'e1', why: '' }, { node: 'duyet_1', port: 'duyet', edge: 'e2', why: 'Duyệt' }, { node: 'kt', port: null, edge: null, why: '' }],
    reasons: ['Số người trên 20'], outcome: 'approved', stoppedAt: null }] } }))
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values }] }, c)
  const fromSpec = c.seen.find((s) => s[1].endsWith('from-spec'))![2]
  assert.deepEqual(fromSpec, { spec: draft.spec, notes: draft.notes, aiCriteria: draft.aiCriteria, ghi: draft.ghi })
  assert.deepEqual(c.seen.find((s) => s[1].endsWith('/check'))![2], { graph: { raw: true }, baseVersion: null })
  const batch = c.seen.find((s) => s[1].endsWith('try-batch'))![2] as { graph: unknown; baseVersion: unknown; runs: unknown[] }
  assert.deepEqual(batch.graph, graph)
  assert.equal(batch.baseVersion, null)
  assert.deepEqual(batch.runs[0], { values, looked: {}, choices: {}, timeouts: [], staffValues: {} })
  for (const s of ['Trưởng phòng duyệt', 'Số người trên 20', 'approved']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.isError)
})

test('chay_thu_quy_trinh passes looked and choices through', async () => {
  const c = ctx(route({ 'POST /api/admin/canvas/try-batch': { results: [{ path: [], reasons: [], outcome: 'approved', stoppedAt: null }] } }))
  await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values, traCuu: { ns: { cap: 2 } }, quyetDinh: { duyet_1: 'tu-choi' } }] }, c)
  const run = (c.seen.find((s) => s[1].endsWith('try-batch'))![2] as { runs: Array<{ looked: unknown; choices: unknown }> }).runs[0]
  assert.deepEqual([run.looked, run.choices], [{ ns: { cap: 2 } }, { duyet_1: 'tu-choi' }])
})

test('chay_thu_quy_trinh prints a case with missing input as that case\'s error', async () => {
  const c = ctx(route({ 'POST /api/admin/canvas/try-batch': { results: [{ path: [{ node: 'bd', port: 'out', edge: null, why: '' }], reasons: [], outcome: 'approved', stoppedAt: null },
    { error: { message: 'Hãy điền đủ giá trị để chạy thử', findings: [{ message: 'Thiếu Nội dung' }] } }] } }))
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values }, { giaTri: {} }] }, c)
  const [one, two] = r.text.split(/Ca 2/)
  assert.ok(one.includes('Ca 1') && one.includes('approved'))
  assert.ok(two.includes('Hãy điền đủ giá trị để chạy thử') && two.includes('Thiếu Nội dung'))
})

test('chay_thu_quy_trinh prints where a case stopped', async () => {
  const c = ctx(route({ 'POST /api/admin/canvas/try-batch': { results: [{ path: [], reasons: [], outcome: 'stopped', stoppedAt: { node: 'duyet_1', message: 'Không có trường hợp nào khớp' } }] } }))
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values }] }, c)
  assert.ok(r.text.includes('Không có trường hợp nào khớp') && r.text.includes('Trưởng phòng duyệt'))
})

test('chay_thu_quy_trinh on a draft with errors returns the findings', async () => {
  const c = ctx(route({ 'POST /api/admin/canvas/try-batch': () => ({ status: 400 }) }))
  c.post = async <T = unknown>(p: string): Promise<ToolResponse<T>> => (p.endsWith('try-batch') ? { status: 400, body: { message: 'Bản nháp còn lỗi', findings: [{ message: 'Thiếu mẫu văn bản' }] } as T } : ans(route()[`POST ${p}`]) as ToolResponse<T>)
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values }] }, c)
  assert.ok(r.isError)
  for (const s of ['Bản nháp còn lỗi', 'Thiếu mẫu văn bản', 'Hãy sửa bản nháp trước khi chạy thử']) assert.ok(r.text.includes(s), s)
})

test('chay_thu_quy_trinh says when the minute limit is hit', async () => {
  const c = ctx(route())
  c.post = async <T = unknown>(p: string): Promise<ToolResponse<T>> => (p.endsWith('try-batch') ? { status: 429, body: { message: 'x' } as T } : ans(route()[`POST ${p}`]) as ToolResponse<T>)
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values }] }, c)
  assert.ok(r.isError && r.text.includes('Đã chạy thử quá nhiều lần trong một phút, hãy đợi một lát'))
})

test('a person without the role gets a plain refusal from each tool', async () => {
  const no = { get: async () => ({ status: 403, body: null }), post: async () => ({ status: 403, body: null }), link } as unknown as ToolCtx
  for (const [name, args] of [['danh_muc_thiet_ke', {}], ['soan_quy_trinh', { phan: 1, noiDung: {} }], ['chay_thu_quy_trinh', { nhap: ID, ca: [{ giaTri: {} }] }]] as Array<[string, Record<string, unknown>]>) {
    const r = await by[name].run(args, no)
    assert.equal(r.text, 'Bạn không có quyền với việc này.', name)
  }
})

test('chay_thu_quy_trinh asks for 1 to 12 cases', () => {
  const ca = (by.chay_thu_quy_trinh.input.properties as Record<string, { minItems?: number; maxItems?: number }>).ca
  assert.deepEqual([ca.minItems, ca.maxItems], [1, 12])
})

test('tools/list through the door carries the three design tools by default', async (t) => {
  const { rpc } = await harness(t, { tools: null as unknown as McpTool[], user: { roles: ['quan-tri-quy-trinh'] } })
  const names = ((await rpc('tools/list')).json.result as { tools: Array<{ name: string }> }).tools.map((x) => x.name)
  for (const n of ['danh_muc_thiet_ke', 'soan_quy_trinh', 'chay_thu_quy_trinh']) assert.ok(names.includes(n), n)
})

test('soan_quy_trinh lets the repair judge a body the schema would not accept', async () => {
  const c = ctx({ 'POST /api/admin/canvas/nhap': { ...sent, notes: [{ step: 1, kind: 'fill', code: 'field_type_unknown', params: { name: 'Lạ' } }] } })
  const r = await by.soan_quy_trinh.run({ phan: 1, noiDung: { name: 'A', fields: [{ name: 'Lạ', type: 'khong-co' }] } }, c)
  assert.equal(c.seen.length, 1)
  assert.ok(r.text.includes('Đã bỏ mục «Lạ» vì kiểu không dùng được'))
})

test('chay_thu_quy_trinh does not blame the draft for a wrong decision', async () => {
  const c = ctx(route())
  c.post = async <T = unknown>(p: string): Promise<ToolResponse<T>> => (p.endsWith('try-batch') ? { status: 400, body: { message: 'Lựa chọn không hợp lệ' } as T } : ans(route()[`POST ${p}`]) as ToolResponse<T>)
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values, quyetDinh: { duyet_1: 'x' } }] }, c)
  assert.ok(r.isError && r.text.includes('Lựa chọn không hợp lệ') && r.text.includes('quyetDinh') && !r.text.includes('sửa bản nháp'))
})

test('chay_thu_quy_trinh tries with the default manager and everyone as senders, and says so', async () => {
  const c = ctx(route({
    'POST /api/admin/canvas/from-spec': { graph: { process: { name: 'Đề nghị', managers: [], starters: [] } }, notes: [] },
    'GET /api/admin/builder/catalog': { roles: [{ ma: 'nhan-vien' }, { ma: 'quan-tri-quy-trinh' }, { ma: 'phong-dao-tao', phong_ban: 'Đào tạo' }] },
    'POST /api/admin/canvas/try-batch': { results: [{ path: [], reasons: [], outcome: 'approved', stoppedAt: null }] },
  }))
  c.user = { roles: ['quan-tri-quy-trinh', 'nhan-vien', 'phong-dao-tao'] } as ToolCtx['user']
  const r = await by.chay_thu_quy_trinh.run({ nhap: ID, ca: [{ giaTri: values }] }, c)
  const sentToCheck = (c.seen.find((s) => s[1].endsWith('/check'))![2] as { graph: { process: { managers: unknown; starters: unknown } } }).graph.process
  assert.deepEqual([sentToCheck.managers, sentToCheck.starters], [['phong-dao-tao'], null])
  assert.ok(r.text.includes('Chạy thử với nhóm quản lý mặc định và mọi người cùng gửi'))
})

test('soan_quy_trinh lists the managers and starters findings under the canvas heading, not among the errors', async () => {
  const c = ctx({ 'POST /api/admin/canvas/nhap': { ...sent, phan: 3, complete: true, keyStatus: 'new', steps: [],
    findings: [{ severity: 'error', code: 'managers-empty', message: 'Hãy chọn nhóm quản lý' }, { severity: 'error', code: 'starters-empty', message: 'Hãy chọn nhóm được gửi' }, { severity: 'error', code: 'x', message: 'Thiếu mẫu' }] } })
  const r = await by.soan_quy_trinh.run({ nhap: ID, phan: 3, noiDung: {} }, c)
  const [errs, canvas] = r.text.split('Chọn trên khung vẽ khi mở bản nháp:')
  assert.ok(errs.includes('Thiếu mẫu') && !errs.includes('nhóm quản lý'))
  assert.ok(canvas.includes('Hãy chọn nhóm quản lý') && canvas.includes('Hãy chọn nhóm được gửi'))
})
