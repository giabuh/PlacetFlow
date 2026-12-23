// SPDX-License-Identifier: Apache-2.0
// What a step may see, in the browser: the checklist offers only what the server check accepts, and every edit keeps the list.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { checkGraph, checkGraphShape } from '../../../../../server/canvas/check.ts'
import { CATALOG } from './test-catalog.ts'
import { newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { createGraphState } from '../model/graph-state.ts'
import { sameGraph } from '../model/graph-equal.ts'
import { copyOf, duplicateOps, pasteNote, pasteOps, valid } from '../model/clipboard.ts'
import { readableAt } from '../model/reads.ts'
import { approvalSentence, summaryOf } from '../model/summary.ts'
import { blockFacts } from '../model/block-facts.ts'
import { reviewerSees } from '../model/data-view.ts'
import { describeFinding, resolveFindingTarget } from '../model/finding-guide.ts'
import type { ApprovalNode, CanvasFinding, CanvasGraph, CanvasNode, GraphOp, NodeKind, StaffNode, StartNode } from '../model/types.ts'

const node = (id: string, kind: NodeKind, name: string, props: object): CanvasNode => ({ id, kind, name, position: { x: 0, y: 0 }, size: { w: 96, h: 96 }, doc: '', props: structuredClone(props), parts: kind === 'approval' ? { gateway: `${id}Gw`, doneFlow: `${id}Done` } : {}, timer: null } as CanvasNode)
const field = (id: string, name: string) => ({ id, name, type: 'string', required: false })
const staffProps = (id: string, name: string) => ({ groups: ['hanh-chinh'], groupFrom: null, fields: [field(id, name)] })
const approvalProps = { groups: ['hanh-chinh'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null }
// start -> lookup1 -> staff1 -> approval1 -> approval2 -> end; staff2 only after approval1 refuses
function graph(): CanvasGraph {
  const g = newGraph({ managers: ['hanh-chinh'] });
  (g.nodes[0] as StartNode).props.fields.push(field('muc1', 'Địa chỉ') as never)
  g.lookups = [{ order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }]
  g.nodes.push(node('lookup1', 'lookup', 'Tra', {}), node('staff1', 'staff', 'Tiếp nhận', staffProps('muc2', 'Số phòng')), node('approval1', 'approval', 'Duyệt một', approvalProps),
    node('approval2', 'approval', 'Duyệt hai', approvalProps), node('staff2', 'staff', 'Lưu trả', staffProps('muc3', 'Ô sau')))
  g.edges = ([['start', 'out', 'lookup1'], ['lookup1', 'out', 'staff1'], ['staff1', 'out', 'approval1'], ['approval1', 'duyet', 'approval2'], ['approval1', 'tu-choi', 'staff2'],
    ['approval2', 'duyet', 'end-approved'], ['approval2', 'tu-choi', 'end-rejected'], ['staff2', 'out', 'end-rejected']] as const).map(([source, port, target], i) => ({ id: `f${i}`, source, port, target, label: '' }))
  return g
}
const at = <T extends CanvasNode>(g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id) as T
const sources = Object.fromEntries(CATALOG.sources!.map((s) => [s.view, s])) as never
const readFindings = (g: CanvasGraph) => checkGraph(g, { sources, templates: [], roles: null, callerGroups: [] }).findings.filter((f) => f.code.startsWith('read-'))

test('a step is offered what earlier steps entered, grouped by step, and the server accepts all of it', () => {
  const g = graph()
  const groups = readableAt(g, CATALOG, 'approval2')
  assert.deepEqual(groups.map((x) => x.name), ['Người gửi nộp hồ sơ', 'Tra dữ liệu: Hồ sơ nhân viên', 'Tiếp nhận', 'Các bước duyệt trước'])
  assert.deepEqual(groups[0].fields, [{ id: 'title', name: 'Tiêu đề' }, { id: 'muc1', name: 'Địa chỉ' }])
  assert.deepEqual(groups[2].fields, [{ id: 'muc2', name: 'Số phòng' }])
  assert.deepEqual(groups[3].fields, [{ id: 'approvalTrail', name: 'Ý kiến các bước duyệt trước' }])
  assert.equal(readableAt(g, CATALOG, 'approval1').some((x) => x.fields.some((f) => f.id === 'approvalTrail')), false, 'no approval comes before the first one')
  for (const n of ['staff1', 'approval1', 'approval2', 'staff2']) {
    const h = graph()
    at<ApprovalNode>(h, n).props.reads = readableAt(h, CATALOG, n).flatMap((x) => x.fields.map((f) => f.id))
    assert.deepEqual(readFindings(h), [], n)
  }
  assert.deepEqual(readableAt(g, CATALOG, 'staff1').map((x) => x.name), ['Người gửi nộp hồ sơ', 'Tra dữ liệu: Hồ sơ nhân viên'])
  g.edges = g.edges.filter((e) => e.target !== 'approval2')
  assert.deepEqual(readableAt(g, CATALOG, 'approval2'), [])
})

test('the card, the sentence, the side panel and the reviewer list all state a restriction', () => {
  const g = graph()
  const n = at<ApprovalNode>(g, 'approval2')
  assert.doesNotMatch(approvalSentence(n, g, CATALOG), /xem/)
  n.props.reads = ['title', 'muc2']
  assert.ok(summaryOf(n, g, CATALOG).lines.some((l) => l.text === 'Chỉ xem 2 mục đã chọn'))
  assert.match(approvalSentence(n, g, CATALOG), /Chỉ xem 2 mục đã chọn\.$/)
  assert.ok(blockFacts(n, g, { catalog: CATALOG }).rows.some((r) => r.text === 'Chỉ xem 2 mục đã chọn'))
  const map = Object.fromEntries(['title', 'muc1', 'muc2'].map((id) => [id, { producers: [id === 'muc2' ? 'staff1' : 'start'], users: [], personal: false }]))
  assert.deepEqual(reviewerSees(g, map, 'approval2'), ['title', 'muc2'])
  n.props.reads = []
  assert.ok(summaryOf(n, g, CATALOG).lines.some((l) => l.text === 'Không xem thông tin đã nhập'))
})

test('paste points reads at the pasted copies and keeps the rest', () => {
  const g = graph()
  at<ApprovalNode>(g, 'approval1').props.reads = ['title', 'muc2']
  const payload = copyOf(g, ['approval1', 'staff1'])!
  assert.equal(valid(payload), true)
  const { ops, ids } = pasteOps(g, payload, { x: 0, y: 600 })
  const after = applyOps(g, ops)
  const pasted = ids.map((id) => at(after, id))
  const staff = pasted.find((n) => n.kind === 'staff') as StaffNode
  assert.notEqual(staff.props.fields[0].id, 'muc2')
  assert.deepEqual((pasted.find((n) => n.kind === 'approval') as ApprovalNode).props.reads, ['title', staff.props.fields[0].id])
  assert.deepEqual(at<ApprovalNode>(after, 'approval1').props.reads, ['title', 'muc2'], 'the original is untouched')
  assert.equal(valid({ ...payload, nodes: [{ ...payload.nodes[0], props: { ...payload.nodes[0].props, reads: 'x' } }] }), false)
})

test('a step pasted into another process keeps only the reads that came with it, and names the rest', () => {
  const src = graph()
  src.process.key = 'nguon'
  at<ApprovalNode>(src, 'approval1').props.reads = ['title', 'muc1', 'muc2', 'hs_ma', 'approvalTrail']
  const dest = graph() // the same ids, another meaning
  dest.process.key = 'dich'
  ;(at<StartNode>(dest, 'start').props.fields.find((f) => f.id === 'muc1')!).name = 'Mức lương'
  const pasted = (to: CanvasGraph, ids: string[]) => {
    const payload = copyOf(src, ids)!
    assert.equal(valid(JSON.parse(JSON.stringify(payload))), true)
    const r = pasteOps(to, payload, { x: 0, y: 600 })
    const after = applyOps(to, r.ops)
    return { r, after, step: r.ids.map((id) => at(after, id)).find((n) => n.kind === 'approval') as ApprovalNode }
  }
  const alone = pasted(dest, ['approval1'])
  assert.deepEqual(alone.step.props.reads, ['title', 'approvalTrail'])
  assert.equal(pasteNote(alone.r), 'Đã bỏ khỏi danh sách được xem: Địa chỉ, Số phòng, dữ liệu tra cứu')
  // Fields and look-ups copied along are read under their new ids.
  const along = pasted(dest, ['approval1', 'staff1', 'lookup1'])
  const staff = along.r.ids.map((id) => at(along.after, id)).find((n) => n.kind === 'staff') as StaffNode
  assert.deepEqual(along.step.props.reads, ['title', staff.props.fields[0].id, 'hs_ma', 'approvalTrail'])
  // Nothing left means nothing is shown, never everything.
  at<ApprovalNode>(src, 'approval1').props.reads = ['muc1']
  assert.deepEqual(pasted(dest, ['approval1']).step.props.reads, [])
})

test('in its own process a pasted step keeps its reads, saved or not, unless the field changed its meaning', () => {
  for (const key of ['', 'nguon']) {
    const g = graph()
    g.process.key = key
    at<ApprovalNode>(g, 'approval1').props.reads = ['title', 'muc1', 'hs_ma']
    const payload = copyOf(g, ['approval1'])!
    const readsOf = (to: CanvasGraph, r: { ops: GraphOp[]; ids: string[] }) => (at(applyOps(to, r.ops), r.ids[0]!) as ApprovalNode).props.reads
    const back = pasteOps(g, payload, { x: 0, y: 600 })
    assert.deepEqual(readsOf(g, back), ['title', 'muc1', 'hs_ma'])
    assert.equal(pasteNote(back), '')
    assert.deepEqual(readsOf(g, duplicateOps(g, ['approval1'])!), ['title', 'muc1', 'hs_ma'])
    // Two drafts made from one template share a key.
    const twin = structuredClone(g)
    at<StartNode>(twin, 'start').props.fields.find((f) => f.id === 'muc1')!.name = 'Mức lương'
    assert.deepEqual(readsOf(twin, pasteOps(twin, payload, { x: 0, y: 600 })), ['title', 'hs_ma'])
  }
})

test('a read finding opens the step on its list', () => {
  const g = graph()
  const f: CanvasFinding = { severity: 'error', code: 'read-later', node: 'approval1', var: 'muc3', message: 'M' }
  assert.equal(describeFinding(f, g, CATALOG).actionLabel, 'Mở danh sách được xem')
  const target = resolveFindingTarget(f, g, CATALOG)
  assert.deepEqual([target.kind, (target as { section?: string }).section], ['approval', 'reads'])
  assert.equal(resolveFindingTarget({ ...f, node: 'gone' }, g, CATALOG).kind, 'missing')
})

async function form(g: CanvasGraph, id: string, act: (p: MountedPage) => Promise<unknown>, extra: object = {}) {
  const lists: GraphOp[][] = []
  const page = await mountSfc('features/canvas/forms/ApprovalForm.vue', { graph: g, node: at(g, id), catalog: CATALOG, onOps: (o: GraphOp[]) => lists.push(o), ...extra })
  await act(page)
  return lists.map((ops) => { const next = applyOps(g, ops); assert.deepEqual(checkGraphShape(next).findings, []); return at<ApprovalNode>(next, id).props.reads })
}

test('the form: restricting starts from everything, a tick edits the list, "all" removes the rule', async () => {
  const g = graph()
  const all = readableAt(g, CATALOG, 'approval2').flatMap((x) => x.fields.map((f) => f.id))
  assert.deepEqual(await form(g, 'approval2', async (p) => { assert.equal(p.el('i-read-title'), null); await p.check('i-reads-some') }), [all])
  at<ApprovalNode>(g, 'approval2').props.reads = ['title', 'gone']
  assert.deepEqual(await form(g, 'approval2', async (p) => {
    await p.check('i-read-muc2')
    await p.check('i-read-title', false)
    await p.check('i-read-gone', false)
    await p.click('i-reads-none')
    await p.check('i-reads-all')
  }), [['title', 'muc2', 'gone'], ['gone'], ['title'], [], undefined])
  at<StaffNode>(g, 'staff1').props.reads = ['title']
  assert.deepEqual(await form(g, 'staff1', (p) => p.check('i-read-muc1')), [['title', 'muc1']])
})

test('undo and redo bring a rule back exactly, and a change of reads alone counts as a change', () => {
  const g = graph()
  const st = createGraphState({ graph: g })
  const seen = () => at<ApprovalNode>(st.get().graph, 'approval2').props.reads
  st.dispatch([{ op: 'setProps', id: 'approval2', path: 'props.reads', value: ['title'] }])
  assert.equal(sameGraph(g, st.get().graph), false)
  const { reads: _drop, ...rest } = at<ApprovalNode>(st.get().graph, 'approval2').props
  st.dispatch([{ op: 'setProps', id: 'approval2', path: 'props', value: rest }])
  assert.equal(seen(), undefined)
  assert.equal(sameGraph(g, st.get().graph), true)
  st.undo()
  assert.deepEqual(seen(), ['title'])
  st.undo()
  assert.equal(seen(), undefined)
  st.redo()
  assert.deepEqual(seen(), ['title'])
})

test('a step not wired to the start cannot be restricted yet, and says why', async () => {
  const g = graph()
  g.edges = g.edges.filter((e) => e.target !== 'approval2')
  const page = await mountSfc('features/canvas/forms/ApprovalForm.vue', { graph: g, node: at(g, 'approval2'), catalog: CATALOG })
  assert.equal(page.need('i-reads-all').props.checked, true)
  assert.equal(page.need('i-reads-some').props.disabled, true)
  assert.ok(page.need('i-reads-hint'))
  assert.equal(page.el('i-reads-list') == null, true)
})
