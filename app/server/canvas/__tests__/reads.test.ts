// SPDX-License-Identifier: Apache-2.0
// What a human step may see (props.reads): written as the taskFields data object, read back, and checked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { extractChild } from '../child.ts'
import { solutionFromGraph } from '../../studio/solution.ts'
import { remapGraph } from '../import.ts'
import { applyOps } from '../../../web/src/features/canvas/model/ops.ts'
import { prepareGraph } from '../model.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { taskFieldsOf } from '../../workflow/task-fields.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { ApprovalNode, CanvasGraph, CanvasPackage, StaffNode } from '../types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
// start -> lookup1 -> rule1 -> screen1 -> staff1 -> approval1 -> issue1 (failed: back to approval1)
function base(): CanvasGraph {
  const g = JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  g.nodes.push({ id: 'staff1', kind: 'staff', name: 'Nhập số', position: { x: 0, y: 300 }, size: { w: 96, h: 96 }, doc: '', parts: {}, timer: null,
    props: { groups: ['phong-a'], groupFrom: null, fields: [{ id: 'soPhong', name: 'Số phòng', type: 'string', required: true }, { id: 'ghiThem', name: 'Ghi thêm', type: 'string', required: false }] } })
  for (const e of g.edges) if (e.source === 'screen1') e.target = 'staff1'
  g.edges.push({ id: 'f20', source: 'staff1', port: 'out', target: 'approval1', label: '' })
  return g
}
const staff = (g: CanvasGraph) => g.nodes.find((n) => n.id === 'staff1') as StaffNode
const approval = (g: CanvasGraph) => g.nodes.find((n) => n.id === 'approval1') as ApprovalNode
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const input = (p: CanvasPackage, bpmn = p.bpmn) => ({ bpmn, dmns: Object.entries(p.dmns).map(([k, xml]) => ({ name: `${p.key}.${k}.dmn`, xml })) })
const read = (p: CanvasPackage, bpmn?: string) => packageToGraph(input(p, bpmn), ctx).graph
const rulesOf = (bpmn: string) => taskFieldsOf(parseXml(bpmn))?.rules

test('a step with reads writes them with its own writable fields, and the package is valid', () => {
  const g = base()
  staff(g).props.reads = ['title', 'cb_ho_ten']
  approval(g).props.reads = []
  const p = write(g)
  assert.deepEqual(rulesOf(p.bpmn), {
    approval1: { read: [], write: ['decision', 'comment', 'exceptionNote'] },
    staff1: { read: ['title', 'cb_ho_ten'], write: ['soPhong', 'ghiThem'] },
  })
  assert.doesNotThrow(() => validatePackage({ bpmn: p.bpmn, dmns: Object.values(p.dmns) }, SOURCES))
})

test('an approval without the exception box writes only the fields its form has', () => {
  const g = base()
  const first: ApprovalNode = structuredClone(approval(g))
  Object.assign(first, { id: 'approval0', name: 'Xem trước', parts: { gateway: 'approval0Gw', doneFlow: 'approval0Done' } })
  first.props = { ...first.props, exceptionNote: false, reads: ['title'] }
  g.nodes.push(first)
  g.edges.find((e) => e.id === 'f20')!.target = 'approval0'
  g.edges.push({ id: 'f21', source: 'approval0', port: 'duyet', target: 'approval1', label: '' }, { id: 'f22', source: 'approval0', port: 'tu-choi', target: 'end-rejected', label: '' })
  const p = write(g)
  assert.deepEqual(rulesOf(p.bpmn), { approval0: { read: ['title'], write: ['decision', 'comment'] } })
  assert.doesNotThrow(() => validatePackage({ bpmn: p.bpmn, dmns: Object.values(p.dmns) }, SOURCES))
})

test('without reads nothing is written; a caller policy wins for the steps it names', () => {
  assert.doesNotMatch(write(base()).bpmn, /taskFields/)
  const g = base()
  staff(g).props.reads = ['title']
  approval(g).props.reads = ['title']
  const own = { staff1: { read: ['soTien'], write: ['soPhong'] } }
  assert.deepEqual(rulesOf(graphToPackage(g, { sources: SOURCES }, own).bpmn), { ...own, approval1: { read: ['title'], write: ['decision', 'comment', 'exceptionNote'] } })
})

const REASON = 'Quy trình có quy định riêng về mục mà từng bước được xem và sửa, nên ở đây chỉ xem được.'
test('reads survive writing and reading: staff, approval and approvalTask stay editable, byte for byte', () => {
  const g = base()
  staff(g).props.reads = ['cb_ho_ten', 'title']
  approval(g).props.reads = []
  const p = write(g)
  const again = read(p)
  assert.equal(again.viewOnly, null)
  assert.deepEqual(staff(again).props.reads, ['cb_ho_ten', 'title'])
  assert.deepEqual(approval(again).props.reads, [])
  assert.deepEqual(write(again), p)
  assert.equal('reads' in staff(read(write(base()))).props, false)

  // An approval followed by a plain gateway reads as approvalTask.
  const h = base()
  const node = approval(h) as unknown as { kind: string; parts: object; props: { reads: string[] } }
  Object.assign(node, { kind: 'approvalTask', parts: {} })
  node.props.reads = ['soPhong']
  h.edges = h.edges.filter((e) => e.source !== 'approval1')
  h.edges.push({ id: 'f30', source: 'approval1', port: 'out', target: 'end-approved', label: '' })
  h.nodes = h.nodes.filter((n) => n.id !== 'issue1' && n.id !== 'end-rejected')
  h.edges = h.edges.filter((e) => e.source !== 'issue1')
  h.document = null
  const back = read(write(h))
  assert.equal(back.viewOnly, null)
  assert.equal(approval(back).kind, 'approvalTask')
  assert.deepEqual(approval(back).props.reads, ['soPhong'])
})

test('a policy the graph cannot hold keeps the process view-only', () => {
  const g = base()
  staff(g).props.reads = ['title']
  const p = write(g)
  const policy = (value: string) => p.bpmn.replace(/(id="taskFields".*?<flowable:value>).*?(<\/flowable:value>)/, (_, a, b) => a + value.replaceAll('"', '&quot;') + b)
  const refused = (value: string) => {
    const back = read(p, policy(value))
    assert.deepEqual(back.nodes, [], value)
    return back.viewOnly?.reasons
  }
  assert.equal(read(p, policy('{"staff1":{"read":["title"],"write":["ghiThem","soPhong"]}}')).viewOnly, null, 'the order of write means nothing')
  assert.deepEqual(refused('{"staff1":{"read":["title"],"write":["soPhong"]}}'), [REASON], 'a locked optional field')
  assert.ok(refused('{"staff1":{"read":["title"],"write":["ghiThem"]}}')?.length, 'a required field of its own it could not fill in')
  assert.deepEqual(refused('{"staff1":{"read":["title","title"],"write":["soPhong","ghiThem"]}}'), [REASON])
  assert.ok(refused('{"gone":{"read":[],"write":[]}}')?.length)
  assert.ok(refused('not json')?.length)
})

test('shape: reads is a list of distinct field ids on a staff or approval step only', () => {
  const bad = (set: (g: CanvasGraph) => void) => { const g = base(); set(g); return checkGraphShape(g).findings.map((f) => f.jsonPath) }
  const at = base().nodes.findIndex((n) => n.id === 'staff1')
  assert.deepEqual(bad((g) => { staff(g).props.reads = []; approval(g).props.reads = ['title', 'cb_ho_ten'] }), [])
  assert.deepEqual(bad((g) => { staff(g).props.reads = null as unknown as string[] }), [`nodes[${at}].props.reads`])
  assert.deepEqual(bad((g) => { staff(g).props.reads = ['title', 'title'] }), [`nodes[${at}].props.reads[1]`])
  assert.deepEqual(bad((g) => { staff(g).props.reads = ['a b'] }), [`nodes[${at}].props.reads[0]`])
  assert.deepEqual(bad((g) => { (g.nodes[0].props as { reads?: string[] }).reads = ['title'] }), ['nodes[0].props.reads'])
})

const findings = (g: CanvasGraph) => checkGraph(prepareGraph(g, { sources: SOURCES }), ctx).findings.filter((f) => f.code.startsWith('read-'))
const other = (id: string): StaffNode => ({ ...structuredClone(staff(base())), id, name: id, props: { groups: ['phong-a'], groupFrom: null, fields: [{ id: `o_${id}`, name: 'Ô khác', type: 'string', required: false }] } })

test('reads of anything that came before, required or not, is fine', () => {
  const g = base()
  staff(g).props.reads = ['title', 'note', 'cb_ho_ten', 'cb_found']
  approval(g).props.reads = ['ghiThem', 'soPhong']
  assert.deepEqual(findings(g), [])
})

test('earlier opinions can be read only after an approval step, and survive the round trip', () => {
  const g = base()
  g.edges = g.edges.filter((e) => !(e.source === 'issue1' && e.target === 'approval1')) // no way back to the approval
  g.edges.push({ id: 'f40', source: 'issue1', port: 'failed', target: 'end-rejected', label: '' })
  approval(g).props.reads = ['title', 'approvalTrail']
  assert.deepEqual(findings(g).map((f) => [f.code, f.node, f.var]), [['read-later', 'approval1', 'approvalTrail']], 'its own opinion is not an earlier one')
  staff(g).props.reads = ['approvalTrail', 'comment']
  assert.deepEqual(findings(g).filter((f) => f.node === 'staff1').map((f) => [f.code, f.var]), [['read-missing', undefined], ['read-later', 'approvalTrail']])

  const first: ApprovalNode = structuredClone(approval(base()))
  Object.assign(first, { id: 'approval0', name: 'Xem trước', parts: { gateway: 'approval0Gw', doneFlow: 'approval0Done' } })
  first.props = { ...first.props, exceptionNote: false }
  delete staff(g).props.reads
  g.nodes.push(first)
  g.edges.find((e) => e.id === 'f20')!.target = 'approval0'
  g.edges.push({ id: 'f21', source: 'approval0', port: 'duyet', target: 'approval1', label: '' }, { id: 'f22', source: 'approval0', port: 'tu-choi', target: 'end-rejected', label: '' })
  assert.deepEqual(findings(g), [])
  const p = write(g)
  const back = read(p)
  assert.equal(back.viewOnly, null)
  assert.deepEqual(approval(back).props.reads, ['title', 'approvalTrail'])
  assert.deepEqual(write(back), p)
})

test('a removed field is an error whose fix drops only the dead references, and never widens the step', () => {
  const g = base()
  approval(g).props.reads = ['title', 'gone1', 'gone2']
  staff(g).props.reads = ['gone1']
  const found = findings(g)
  assert.deepEqual(found.map((f) => [f.severity, f.code, f.node, f.message]), [
    ['error', 'read-missing', 'approval1', 'Bước "Phòng A duyệt" cho xem 2 mục không còn trong quy trình: hãy chọn lại các mục được xem'],
    ['error', 'read-missing', 'staff1', 'Bước "Nhập số" cho xem 1 mục không còn trong quy trình: hãy chọn lại các mục được xem'],
  ])
  const fixed = applyOps(g as never, found.flatMap((f) => f.fix!.ops) as never) as unknown as CanvasGraph
  assert.deepEqual(approval(fixed).props.reads, ['title'])
  assert.deepEqual(staff(fixed).props.reads, [], 'still restricted')
  assert.deepEqual(findings(fixed), [])
})

test('a field entered later or on another branch is an error, dropped one at a time', () => {
  const g = base()
  const [side, late] = [other('staffB'), other('staffC')]
  g.nodes.push(side, late, { ...structuredClone(staff(g)), id: 'gw1', kind: 'branch', name: 'Rẽ', props: { rows: [{ id: 'a', when: [{ var: 'title', op: '==', value: 'x' }], reason: '' }], otherwise: true } } as never)
  g.edges.find((e) => e.target === 'staff1' && e.port === 'out')!.target = 'gw1'
  g.edges.find((e) => e.id === 'f7')!.target = 'staffC'
  for (const [id, source, port, target] of [['g1', 'gw1', 'a', 'staffB'], ['g2', 'gw1', 'otherwise', 'staff1'], ['g3', 'staffB', 'out', 'approval1'], ['g4', 'staffC', 'out', 'end-rejected']]) g.edges.push({ id, source, port, target, label: '' })
  staff(g).props.reads = ['title', 'o_staffB', 'o_staffC']
  approval(g).props.reads = ['o_staffB', 'soPhong']
  const found = findings(g)
  assert.deepEqual(found.map((f) => [f.severity, f.code, f.node, f.var]), [['error', 'read-later', 'staff1', 'o_staffB'], ['error', 'read-later', 'staff1', 'o_staffC']])
  assert.equal(found[0].message, 'Bước "Nhập số" cho xem "Ô khác", nhưng mục này chưa được nhập trước khi tới bước đó: hãy bỏ mục này khỏi danh sách được xem')
  assert.deepEqual(staff(applyOps(g as never, found[0].fix!.ops as never) as unknown as CanvasGraph).props.reads, ['title', 'o_staffC'])
})

test('a lookup column renamed while importing is renamed in reads too', () => {
  const g = base()
  staff(g).props.reads = ['title', 'cb_ho_ten']
  g.imports = { unresolved: [{ id: 'u1', kind: 'column', value: 'ho_ten', lookup: 'cb', uses: [], mappedTo: null }] }
  assert.deepEqual(staff(remapGraph(g, { u1: 'don_vi' })).props.reads, ['title', 'cb_don_vi'])
  staff(g).props.reads = ['cb_don_vi', 'cb_ho_ten']
  assert.deepEqual(staff(remapGraph(g, { u1: 'don_vi' })).props.reads, ['cb_don_vi'])
})

test('the forms with a queue or a passkey keep their rule, and the package is valid', () => {
  const g = base()
  staff(g).props.reads = ['title']
  staff(g).props.dispatch = true
  approval(g).props.reads = ['title']
  approval(g).props.confirm = 'passkey'
  const p = write(g)
  assert.doesNotThrow(() => validatePackage({ bpmn: p.bpmn, dmns: Object.values(p.dmns) }, SOURCES))
  const again = read(p)
  assert.equal(again.viewOnly, null)
  assert.deepEqual([staff(again).props, approval(again).props], [staff(g).props, approval(g).props])
})

test('what cannot carry a restriction refuses the step instead of showing it everything', () => {
  const plain = (id: string, reads?: string[]) => ({ ...other(id), props: { ...other(id).props, ...(reads && { reads }) } })
  const g = base()
  g.lookups = []; g.tables = []; g.screening = null; g.document = null
  const start = g.nodes.find((n) => n.kind === 'start')!
  start.props = { fields: [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }] }
  const end = g.nodes.find((n) => n.id === 'end-approved')!
  const set = (reads?: string[]) => {
    g.nodes = [start, plain('s1'), plain('s2', reads), end]
    g.edges = [['start', 's1'], ['s1', 's2'], ['s2', 'end-approved']].map(([source, target], i) => ({ id: `f${i}`, source, port: 'out', target, label: '' }))
  }
  const group = { id: 'nhom1', name: 'Nhập', auto: false, collapsed: false, nodes: ['s1', 's2'] }
  set()
  assert.doesNotThrow(() => extractChild(g, group, '1.0.0', [], []))
  assert.doesNotThrow(() => solutionFromGraph(g, 'mau-thu', '1.0.0'))
  set([])
  assert.throws(() => extractChild(g, group, '1.0.0', [], []), /giới hạn/)
  assert.throws(() => solutionFromGraph(g, 'mau-thu', '1.0.0'), /Gói mẫu/)
})
