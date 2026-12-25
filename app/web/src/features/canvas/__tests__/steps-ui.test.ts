// SPDX-License-Identifier: Apache-2.0
// "Các bước": a process built and edited as cards, driven through the real StepsView with the ops applied as the editor applies them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { applyOps, connectOps } from '../model/ops.ts'
import { starterGraph } from '../model/step-ops.ts'
import { findBlocks } from '../model/blocks.ts'
import { pick } from './pick.ts'
import type { ApprovalNode, BranchNode, CanvasFinding, CanvasGraph, EndNode, GraphOp, StartNode } from '../model/types.ts'

const FIELDS = [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }, { id: 'soNgay', name: 'Số ngày nghỉ', type: 'long', required: true }]
const withFields = () => applyOps(starterGraph({ managers: ['hanh-chinh'] }), [{ op: 'setProps', id: 'start', path: 'props.fields', value: FIELDS }])
const node = <T>(g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id) as unknown as T
const to = (g: CanvasGraph, source: string, port: string) => g.edges.find((e) => e.source === source && e.port === port)?.target

// The page as Canvas.vue holds it: what it emits becomes its next props.
async function build(g: CanvasGraph, extra: Record<string, unknown> = {}) {
  const at = { g, opened: null as string | null, picked: [] as unknown[], drawn: [] as string[], fixed: [] as unknown[] }
  let page!: MountedPage
  const props = () => ({ graph: at.g, opened: at.opened, catalog: CATALOG, findings: [], ...extra })
  const again = () => page.give(props())
  page = await mountSfc('features/canvas/components/StepsView.vue', { spec: null, ...props(),
    onOps: (ops: GraphOp[]) => { at.g = applyOps(at.g, ops); void again() }, onSelect: (id: string | null) => { at.opened = id; void again() },
    onPick: (f: unknown) => at.picked.push(f), onFix: (o: unknown) => at.fixed.push(o), onDrawing: (id: string) => at.drawn.push(id) })
  return { page, at }
}
const add = async (page: MountedPage, id: string, kind: string) => {
  await page.click(id)
  ;(page.find((p) => p['data-add'] === kind)!.props.onClick as () => void)()
  await page.settle()
}

test('a new process reads as two cards and a result, and every other step is added between them, already joined', async () => {
  const { page, at } = await build(withFields())
  assert.match(page.text, /Mọi người gửi được\./)
  assert.match(page.text, /Nếu từ chối: kết thúc, bị từ chối/)
  assert.match(page.text, /Kết thúc, được duyệt/)
  await add(page, 'add-approval1-duyet', 'branch')
  const branch = at.g.nodes.find((n) => n.kind === 'branch')!.id
  assert.equal(at.opened, branch, 'the new step is open')
  assert.equal(to(at.g, 'approval1', 'duyet'), branch)
  await page.click('i-b-add')
  const row = node<BranchNode>(at.g, branch).props.rows[0]!
  assert.deepEqual(row.when, [{ var: 'soNgay', op: '==', value: '' }])
  assert.match(page.text, /So với giá trị nào\?/)
  await pick(page, 'i-b0-c0-op', 'lớn hơn')
  ;(page.need('i-b0-c0-value').props.onFocus as () => void)()
  await page.change('i-b0-c0-value', '3')
  assert.deepEqual(node<BranchNode>(at.g, branch).props.rows[0]!.when, [{ var: 'soNgay', op: '>', value: 3 }])
  assert.ok(page.el('i-b0-c0-warn'), 'the answered question keeps its room, so nothing moves away under a click')
  assert.match(page.text, /Số ngày nghỉ lớn hơn 3/)
  assert.equal(node<BranchNode>(at.g, branch).name, 'Chia theo Số ngày nghỉ', 'a split is called after what it looks at')
  await add(page, `add-${branch}-${row.id}`, 'approval')
  const second = to(at.g, branch, row.id)!
  assert.equal(node<ApprovalNode>(at.g, second).kind, 'approval')
  assert.equal(to(at.g, second, 'duyet'), 'end-approved')
})

// The leave form with a second approval over three days: the state in which the last "Thêm bước" was taken for everybody's.
async function split() {
  const { page, at } = await build(withFields())
  await add(page, 'add-approval1-duyet', 'branch')
  const branch = at.g.nodes.find((n) => n.kind === 'branch')!.id
  await page.click('i-b-add')
  await pick(page, 'i-b0-c0-op', 'lớn hơn')
  await page.change('i-b0-c0-value', '3')
  const row = node<BranchNode>(at.g, branch).props.rows[0]!.id
  await add(page, `add-${branch}-${row}`, 'approval')
  return { page, at, branch, second: to(at.g, branch, row)! }
}

test('below the cases there are two places for a new step, and each says whom it is for', async () => {
  const { page, at, branch, second } = await split()
  assert.match(page.text, /Thêm bước cho trường hợp Số ngày nghỉ lớn hơn 3/)
  assert.match(page.text, /Thêm bước cho mọi trường hợp/)
  await page.click(`add-${branch}-all`)
  assert.match(page.text, /Thêm bước nào cho mọi trường hợp\?/)
  ;(page.find((p) => p['data-add'] === 'staff')!.props.onClick as () => void)()
  await page.settle()
  const last = at.g.nodes.find((n) => n.kind === 'staff')!.id
  assert.deepEqual([to(at.g, branch, 'otherwise'), to(at.g, second, 'duyet'), to(at.g, last, 'out')], [last, last, 'end-approved'])
  assert.equal(to(at.g, second, 'tu-choi'), 'end-rejected')
  assert.match(page.text, /Thêm bước cho mọi trường hợp/, 'and between the cases and what follows them the place says the same')
})

test('a step added inside a case is named with that case where the sender’s way is shown', async () => {
  const { page, second } = await split()
  await add(page, `add-${second}-duyet`, 'staff')
  await page.click('step-edit-start')
  assert.match(page.text, /Gửi xong, đề nghị đi qua.*Chưa chọn ai điền thông tin\.\s*Chỉ khi Số ngày nghỉ lớn hơn 3/s)
})

test('where a way leads can be a step that does not exist yet', async () => {
  const { page, at } = await build(withFields(), {})
  await page.click('step-edit-approval1')
  await pick(page, 'i-way-duyet', 'Thêm bước mới…')
  assert.equal(to(at.g, 'approval1', 'duyet'), 'end-approved', 'nothing is moved before a step is chosen')
  ;(page.find((p) => p['data-add'] === 'staff')!.props.onClick as () => void)()
  await page.settle()
  const made = at.g.nodes.find((n) => n.kind === 'staff')!.id
  assert.deepEqual([to(at.g, 'approval1', 'duyet'), to(at.g, made, 'out'), at.opened], [made, 'end-approved', made])
})

test('sending back for a correction is one press: the step of the sender is made with their fields and comes back', async () => {
  const { page, at } = await build(withFields())
  await page.click('step-return-approval1')
  const back = to(at.g, 'approval1', 'bo-sung')!
  assert.deepEqual((at.g.nodes.find((n) => n.id === back) as StartNode).props.fields.map((f) => f.id), ['title', 'soNgay'])
  assert.equal(to(at.g, back, 'out'), 'approval1')
  assert.match(page.text, /Xong bước này: quay lại bước 2/)
  assert.equal(page.el(`add-${back}-out`), null, 'nothing is added after a way back')
  assert.equal(page.el('step-return-approval1'), null)
})

test('deleting a middle step joins what was around it, and the sender cannot be deleted', async () => {
  const { page, at } = await build(withFields())
  await add(page, 'add-start-out', 'staff')
  const staff = to(at.g, 'start', 'out')!
  assert.notEqual(staff, 'approval1')
  await page.click(`step-del-${staff}`)
  assert.equal(to(at.g, 'start', 'out'), 'approval1')
  assert.equal(at.opened, null)
  assert.equal(page.el('step-del-start'), null)
})

test('what is missing is asked on the card; it goes when answered, before the server is asked again', async () => {
  const missing = { severity: 'error', code: 'approval-group-missing', node: 'approval1', message: 'Bước "Duyệt" chưa chọn nhóm duyệt' } as CanvasFinding
  const { page, at } = await build(withFields(), { findings: [missing] })
  const ask = () => page.find((p) => p['data-ask'] === 'approval-group-missing')
  assert.match(page.text, /Ai duyệt bước này\?/)
  ;(ask()!.props.onClick as () => void)()
  assert.deepEqual(at.picked, [missing])
  at.g = applyOps(at.g, [{ op: 'setProps', id: 'approval1', path: 'props.groups', value: ['hanh-chinh'] }])
  await page.give({ graph: at.g })
  assert.equal(ask() ?? null, null)
})

test('an approver read from data that may be missing is asked as a question, with the repair under it', async () => {
  const ops: GraphOp[] = [{ op: 'setProps', id: 'approval1', path: 'props.exceptionNote', value: true }]
  const risk = { severity: 'warning', code: 'group-may-be-empty', node: 'approval1', var: 'cb_found', message: 'Nhóm duyệt của "Duyệt" lấy từ dữ liệu "Nhân sự" có thể trống: không ai nhận được việc', fix: { label: 'Ban Giám đốc duyệt thay', note: 'Khi không có dữ liệu, Ban Giám đốc duyệt thay. Sẽ thêm 2 bước.', ops } } as unknown as CanvasFinding
  const { page, at } = await build(withFields(), { findings: [risk] })
  assert.match(page.text, /Không tìm ra người duyệt thì ai nhận việc\?/)
  assert.match(page.text, /Khi không có dữ liệu, Ban Giám đốc duyệt thay\. Sẽ thêm 2 bước\./, 'what will be added is said before the press')
  await page.press('Ban Giám đốc duyệt thay')
  assert.deepEqual(at.fixed, [ops])
  const split = { id: 'gw', kind: 'branch', name: 'Có dữ liệu?', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, doc: '', props: { rows: [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: false }], reason: '' }], otherwise: true }, parts: {}, timer: null }
  const g = { ...at.g, nodes: [...at.g.nodes, split], edges: [...at.g.edges.map((e) => (e.target === 'approval1' ? { ...e, target: 'gw' } : e)), { id: 'g1', source: 'gw', port: 'otherwise', target: 'approval1', label: '' }] }
  await page.give({ graph: g })
  assert.doesNotMatch(page.text, /Không tìm ra người duyệt/, 'the question goes with the repair, before the server answers')
})

test('a way the list cannot change safely is still said, and leads to the drawing', async () => {
  let g = withFields()
  g = applyOps(g, connectOps(g, { source: 'approval1', port: 'tu-choi', target: 'start' }))
  g = { ...g, edges: [...g.edges, { id: 'x2', source: 'approval1', port: 'duyet', target: 'end-rejected', label: '' }] }
  const { page, at } = await build(g)
  assert.match(page.text, /Sửa trong Sơ đồ/)
  await page.press('Sửa trong Sơ đồ')
  assert.deepEqual(at.drawn, ['approval1'])
})

test('a step says its rules one per line, three of them at first, and not a second time while it is open', async () => {
  const table = { key: 'quy_tac', file: 'q', name: 'Cấp duyệt', role: 'value', hit: 'FIRST', inputs: [{ var: 'soNgay', type: 'number', label: '' }], outputs: [{ name: 'capDuyet', type: 'string', label: '' }],
    rows: [1, 2, 3, 4, 5].map((n) => ({ id: 'r' + n, cells: ['> ' + n], out: ['"Cấp ' + n + '"'], note: '' })) }
  const rule = { id: 'rule1', kind: 'rule', name: 'Quy tắc', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, doc: '', props: { table: 'quy_tac' }, parts: {}, timer: null }
  let g = withFields()
  g = { ...g, tables: [table], nodes: [...g.nodes, rule], edges: [...g.edges.map((e) => (e.target === 'approval1' ? { ...e, target: 'rule1' } : e)), { id: 'g1', source: 'rule1', port: 'out', target: 'approval1', label: '' }] } as unknown as CanvasGraph
  const { page } = await build(g)
  assert.match(page.text, /Nếu Số ngày nghỉ lớn hơn 1 thì Cấp duyệt là Cấp 1/)
  assert.doesNotMatch(page.text, /Cấp 1;/)
  assert.match(page.text, /và 2 quy tắc khác/)
  await page.click('step-edit-rule1')
  assert.doesNotMatch(page.text, /thì Cấp duyệt là/)
  assert.match(page.text, /và 2 quy tắc khác, xem trong “Sửa quy tắc”/, 'the open step says that it does not list all of them')
})

test('a phone reads the steps and changes nothing', async () => {
  const { page } = await build(withFields(), { readonly: true })
  assert.match(page.text, /Nếu từ chối: kết thúc, bị từ chối/)
  for (const id of ['step-edit-start', 'step-del-approval1', 'add-start-out', 'step-return-approval1']) assert.equal(page.el(id), null, id)
})

test('"Báo cho": each result names its groups below the steps, says what they may read, and none is no setting', async () => {
  const { page, at } = await build(withFields())
  assert.match(page.text, /Khi có kết quả[\s\S]*Được duyệt[\s\S]*Chưa báo cho nhóm nào\.[\s\S]*Bị từ chối/)
  await page.click('tell-edit-end-approved')
  assert.equal(at.opened, 'end-approved')
  assert.match(page.text, /Người trong nhóm đọc được những gì người gửi đã điền và kết quả, trong 30 ngày/)
  ;(page.need('tell-end-approved-q').props.onFocus as () => void)()
  await page.settle()
  ;(page.need('tell-end-approved-o-hanh-chinh').props.onClick as () => void)()
  await page.settle()
  assert.deepEqual(node<EndNode>(at.g, 'end-approved').props, { outcome: 'approved', tell: ['hanh-chinh'] })
  assert.match(page.text, /Báo cho Hành chính\./)
  await page.press('Bỏ hết')
  assert.deepEqual(node<EndNode>(at.g, 'end-approved').props, { outcome: 'approved' })
})

test('what the server says about a result stands under the choice of groups, so nothing moves under the pointer when it goes', async () => {
  const empty = { severity: 'warning', code: 'org-role-no-holder', node: 'end-approved', message: 'Nhóm "Thủ quỹ" chưa có ai giữ: không ai được báo' } as CanvasFinding
  const { page } = await build(applyOps(withFields(), [{ op: 'setProps', id: 'end-approved', path: 'props', value: { outcome: 'approved', tell: ['hanh-chinh'] } }]), { findings: [empty] })
  await page.click('tell-edit-end-approved')
  assert.match(page.text, /Báo cho[\s\S]*Bỏ hết[\s\S]*không ai được báo[\s\S]*Bị từ chối/)
  let held = 0
  ;(page.need('tell-end-approved-q') as unknown as { focus: () => void }).focus = () => { held++ }
  await page.press('Bỏ hết')
  assert.equal(held, 1, 'the keyboard stays with the choice')
})

// Presses a group of the open approval.
const group = async (page: MountedPage, code: string) => {
  ;(page.need('i-grp-q').props.onFocus as () => void)()
  await page.settle()
  ;(page.need('i-grp-o-' + code).props.onClick as () => void)()
  await page.settle()
}

test('an approval is called after the group that approves until somebody names it; two of one group are told apart', async () => {
  const { page, at } = await build(withFields())
  const nameOf = (id: string) => node<ApprovalNode>(at.g, id).name
  await page.click('step-edit-approval1')
  await group(page, 'ban-giam-doc')
  assert.equal(nameOf('approval1'), 'Ban Giám đốc duyệt')
  assert.doesNotMatch(page.text, /Ban Giám đốc duyệt\s*Ban Giám đốc duyệt\./, 'and does not say it twice')
  await add(page, 'add-approval1-duyet', 'approval')
  const second = to(at.g, 'approval1', 'duyet')!
  assert.equal(nameOf(second), 'Duyệt')
  await group(page, 'ban-giam-doc')
  assert.equal(nameOf(second), 'Ban Giám đốc duyệt 2')
  await group(page, 'hanh-chinh')
  assert.match(nameOf(second), / hoặc .* duyệt$/)
  await group(page, 'ban-giam-doc')
  assert.equal(nameOf(second), 'Hành chính duyệt')
  await group(page, 'hanh-chinh')
  assert.equal(nameOf(second), 'Duyệt', 'nobody approves: nobody to call it after')
  await page.change('i-name', 'Ký duyệt lần cuối')
  await group(page, 'hanh-chinh')
  assert.equal(nameOf(second), 'Ký duyệt lần cuối')
})

test('an approval by the head of the unit is called so, and choosing a group again calls it after the group', async () => {
  const catalog = { ...CATALOG, sources: [{ view: 'can_bo', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'], cot: { ma_cb: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, nhom_truong_don_vi: { nhan: 'Nhóm duyệt', kieu: 'text', thu_tu: 2 } } }] }
  const { page, at } = await build(withFields(), { catalog })
  await page.click('step-edit-approval1')
  ;(page.need('i-who-head').props.onChange as () => void)()
  await page.settle()
  assert.equal(node<ApprovalNode>(at.g, 'approval1').name, 'Trưởng đơn vị duyệt')
  ;(page.need('i-who-fixed').props.onChange as () => void)()
  await page.settle()
  await group(page, 'hanh-chinh')
  assert.equal(node<ApprovalNode>(at.g, 'approval1').name, 'Hành chính duyệt')
})

test('looking for "thông báo", "báo" or "cho biết" among the steps leads to the results and adds no step', async () => {
  const titles = (q: string) => findBlocks(q).flatMap((g) => g.blocks.map((b) => b.title))
  for (const q of ['thông báo', 'thong bao', 'báo', 'cho biết', 'Báo cho']) assert.equal(titles(q)[0], 'Báo cho một nhóm', q)
  assert.ok(!titles('duyệt').includes('Báo cho một nhóm'))
  const { page, at } = await build(withFields())
  const before = at.g
  await page.click('add-approval1-duyet')
  await page.click('add-approval1-duyet-more')
  await page.press('Báo cho một nhóm' + findBlocks('báo cho')[0]!.blocks[0]!.desc)
  assert.deepEqual([at.opened, at.g], ['end-approved', before])
  assert.ok(page.el('tell-end-approved-q'))
})

test('a phone reads who is told and changes nothing', async () => {
  const { page } = await build(applyOps(withFields(), [{ op: 'setProps', id: 'end-approved', path: 'props', value: { outcome: 'approved', tell: ['hanh-chinh', 'ban-giam-doc'] } }]), { readonly: true })
  assert.match(page.text, /Báo cho Hành chính, Ban Giám đốc\./)
  assert.equal(page.el('tell-edit-end-approved'), null)
})
