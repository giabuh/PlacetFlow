// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { applicationTemplates } from '../../studio/templates.ts'
import { wordsFrom } from '../../org/terms.ts'
import { packageToGraph } from '../read.ts'
import { changedSentences, sentencesOf, wayOf, waysText } from '../sentences.ts'
import type { ApprovalNode, CanvasGraph, CanvasSources } from '../types.ts'

const roles = [{ ma: 'quan-ly', ten: 'Phòng Quản lý' }, { ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'hcns', ten: 'Phòng Hành chính' }, { ma: 'gd', ten: 'Ban Giám đốc' }]
const sources = { ...SOURCES, can_bo: { nhan: 'Hồ sơ cán bộ', cot: { ma_cb: { nhan: 'Mã', kieu: 'text' }, nhom_truong_don_vi: { nhan: 'Nhóm trưởng', kieu: 'text' } } } } as unknown as CanvasSources
const ctx = { sources, roles, words: wordsFrom() }
const leave = (): CanvasGraph => applicationTemplates.find((m) => m.id === 'nghi-phep')!.create({ manager: 'quan-ly', starter: 'nhan-vien', steps: ['quan-ly', 'hcns'] })
const approval = (g: CanvasGraph) => g.nodes.find((n): n is ApprovalNode => n.kind === 'approval')!
const byHead = (g: CanvasGraph) => {
  g.lookups.push({ order: 1, name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' })
  Object.assign(approval(g).props, { groups: null, groupFrom: 'cb_nhom_truong_don_vi' })
  return g
}
const lines = (g: CanvasGraph) => sentencesOf(g, ctx).map((s) => [s.text, s.detail, waysText(s)].filter(Boolean).join(' | '))

test('a leave request reads as who sends, who decides and where each answer leads', () => {
  assert.deepEqual(lines(leave()).slice(0, 3), [
    'Nhân viên gửi được. | Điền: Lý do nghỉ, Nghỉ từ ngày, Đến hết ngày, Số ngày nghỉ (tự tính từ “Nghỉ từ ngày” và “Đến hết ngày”), Người nhận bàn giao',
    'Phòng Quản lý duyệt. | Duyệt thì sang bước “Ghi nhận ngày phép”; Từ chối thì kết thúc, bị từ chối',
    'Phòng Hành chính điền thêm thông tin. | Điền: Số ngày phép còn lại',
  ])
  assert.equal(wayOf(leave(), ctx), 'Nhân viên gửi → Phòng Quản lý duyệt → Phòng Hành chính điền thông tin')
})

test('everyone, the head of the sender’s unit and what is not chosen yet are said as such', () => {
  const g = byHead(leave())
  g.process.starters = null
  assert.match(wayOf(g, ctx), /^Mọi người gửi → Trưởng đơn vị của người gửi duyệt/)
  Object.assign(approval(g).props, { groupFrom: null })
  g.edges = g.edges.filter((e) => e.port !== 'duyet')
  const [, step] = sentencesOf(g, ctx).filter((s) => s.kind === 'start' || s.kind === 'approval')
  assert.deepEqual([step!.text, step!.ways[0]!.to, step!.ways[0]!.then], ['Chưa chọn ai duyệt.', null, 'chưa chọn bước tiếp theo'])
})

test('a lookup says what it is for, and that is no change of its own when another step stops using it', () => {
  const step = (g: CanvasGraph) => sentencesOf(g, ctx).find((s) => s.kind === 'lookup')!
  const g = byHead(leave())
  g.nodes.push({ id: 'tra', kind: 'lookup', name: 'Tra dữ liệu', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: {}, parts: {}, timer: null })
  assert.deepEqual([step(g).text, step(g).detail], ['Hệ thống tra Hồ sơ cán bộ theo người gửi.', 'Để biết ai là trưởng đơn vị của người gửi'])
  const later = structuredClone(g)
  Object.assign(approval(later).props, { groups: ['gd'], groupFrom: null })
  assert.equal(step(later).detail, '', 'nothing is claimed of data no step uses')
  assert.deepEqual(changedSentences(g, later, ctx).map((c) => c.id), [approval(g).id])
  later.nodes.push({ id: 'chia', kind: 'branch', name: 'Đã có đơn vị?', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: true }], reason: '' }], otherwise: true }, parts: {}, timer: null })
  assert.equal(step(later).detail, 'Để dùng ở bước “Đã có đơn vị?”')
})

test('the organization’s words are used, and a code is never shown where a name exists', () => {
  const own = { ...ctx, words: wordsFrom({ nguoiGui: 'phụ huynh', hoSo: 'đơn' }) }
  assert.match(wayOf(byHead(leave()), own), /Trưởng đơn vị của phụ huynh duyệt/)
  assert.doesNotMatch(JSON.stringify(sentencesOf(leave(), ctx).map((s) => [s.text, s.detail, waysText(s)])), /quan-ly|hcns|nhan-vien/)
})

test('a branch says its conditions and the value of a choice by name', () => {
  const g = applicationTemplates.find((m) => m.id === 'thiet-bi')!.create({ manager: 'quan-ly', starter: 'nhan-vien', steps: ['hcns', 'gd', 'hcns', 'quan-ly'] })
  const branch = sentencesOf(g, ctx).find((s) => s.kind === 'branch')!
  assert.equal(waysText(branch), 'Nếu Chi phí dự kiến lớn hơn 5.000.000 thì sang bước “Duyệt chi phí”; Các trường hợp còn lại thì sang bước “Sửa chữa”')
  const row = g.nodes.find((n) => n.kind === 'branch')!.props as { rows: { when: object[] }[] }
  row.rows[0]!.when = [{ var: 'urgency', op: '==', value: 'gap' }]
  assert.match(waysText(sentencesOf(g, ctx).find((s) => s.kind === 'branch')!), /Mức độ bằng Cần xử lý ngay/)
})

// The leave form as somebody built it who wanted "over three days the directors too", then a last step for everybody.
const long = (): CanvasGraph => {
  const g = leave()
  const at = { position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, doc: '', timer: null, parts: {} }
  g.nodes.push({ ...at, id: 'split', kind: 'branch', name: '', props: { rows: [{ id: 'r1', when: [{ var: 'days', op: '>', value: 3 }], reason: '' }], otherwise: true } },
    { ...structuredClone(approval(g)), id: 'gd', name: 'Ban Giám đốc duyệt', props: { ...structuredClone(approval(g).props), groups: ['gd'] } } as never)
  const to = (id: string, target: string) => { g.edges.find((e) => e.source === id && e.port !== 'tu-choi')!.target = target }
  const record = g.nodes.find((n) => n.kind === 'staff')!.id
  to('approve', 'split')
  const bad = g.nodes.find((n) => n.kind === 'end' && n.props.outcome === 'rejected')!.id
  g.edges.push(...[['split', 'r1', 'gd'], ['split', 'otherwise', record], ['gd', 'duyet', record], ['gd', 'tu-choi', bad]].map(([source, port, target], i) => ({ id: 'x' + i, source: source!, port: port!, target: target!, label: '' })))
  return g
}
const only = (g: CanvasGraph) => Object.fromEntries(sentencesOf(g, ctx).filter((s) => s.only).map((s) => [s.id, s.only]))

test('a step of one case says so in the check and in the list; a step where the cases meet again does not', () => {
  const g = long(), record = g.nodes.find((n) => n.kind === 'staff')!.id
  assert.equal(only(g).gd, 'chỉ khi Số ngày nghỉ lớn hơn 3')
  assert.equal(only(g)[record], undefined)
  assert.equal(wayOf(g, ctx), 'Nhân viên gửi → Phòng Quản lý duyệt → Ban Giám đốc duyệt (chỉ khi Số ngày nghỉ lớn hơn 3) → Phòng Hành chính điền thông tin')
  // The mistake a first-time builder made: the last step stands behind the directors only.
  const good = g.nodes.find((n) => n.kind === 'end' && n.props.outcome === 'approved')!.id
  g.edges.find((e) => e.source === 'split' && e.port === 'otherwise')!.target = good
  assert.equal(only(g)[record], 'chỉ khi Số ngày nghỉ lớn hơn 3')
  assert.match(wayOf(g, ctx), /Phòng Hành chính điền thông tin \(chỉ khi Số ngày nghỉ lớn hơn 3\)$/)
})

test('what is left over is said as its opposite, what follows a refusal by the refusal, and no way back makes a step conditional', () => {
  const g = long(), record = g.nodes.find((n) => n.kind === 'staff')!.id, good = g.nodes.find((n) => n.kind === 'end' && n.props.outcome === 'approved')!.id
  g.edges.find((e) => e.source === 'gd' && e.port === 'duyet')!.target = good
  assert.equal(only(g)[record], 'chỉ khi Số ngày nghỉ từ 3 trở xuống')
  g.edges.find((e) => e.source === 'gd' && e.port === 'tu-choi')!.target = 'approve'
  assert.deepEqual(only(g), { gd: 'chỉ khi Số ngày nghỉ lớn hơn 3', [record]: 'chỉ khi Số ngày nghỉ từ 3 trở xuống' })
  const refused = leave()
  const last = refused.nodes.find((n) => n.kind === 'staff')!.id
  for (const e of refused.edges) if (e.source === 'approve') e.port = e.port === 'duyet' ? 'tu-choi' : 'duyet'
  assert.equal(only(refused)[last], 'chỉ khi “Duyệt đơn” bị từ chối')
})

test('a sender without a row of their own is said as somebody in no unit', () => {
  const g = byHead(long())
  const split = g.nodes.find((n) => n.id === 'split')!.props as { rows: { when: object[] }[] }
  split.rows[0]!.when = [{ var: 'cb_found', op: '==', value: false }]
  assert.equal(only(g).gd, 'chỉ khi người gửi chưa thuộc đơn vị nào')
  assert.match(waysText(sentencesOf(g, ctx).find((s) => s.id === 'split')!), /^Nếu người gửi chưa thuộc đơn vị nào thì/)
})

test('the line of a process begins with the usual way; who stands in for an exception comes after', () => {
  const g = byHead(leave())
  const at = { position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, doc: '', timer: null, parts: {} }
  g.nodes.push({ ...at, id: 'split', kind: 'branch', name: '', props: { rows: [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: false }], reason: '' }], otherwise: true } },
    { ...structuredClone(approval(g)), id: 'gd', props: { ...structuredClone(approval(g).props), groups: ['gd'], groupFrom: null } } as never)
  g.edges.find((e) => e.target === 'approve')!.target = 'split'
  g.edges.push(...[['split', 'r1', 'gd'], ['split', 'otherwise', 'approve'], ['gd', 'duyet', g.edges.find((e) => e.source === 'approve' && e.port === 'duyet')!.target]].map(([source, port, target], i) => ({ id: 'x' + i, source: source!, port: port!, target: target!, label: '' })))
  assert.equal(wayOf(g, ctx), 'Nhân viên gửi → Trưởng đơn vị của người gửi duyệt → Ban Giám đốc duyệt (chỉ khi người gửi chưa thuộc đơn vị nào) → Phòng Hành chính điền thông tin')
})

test('two versions differ only in the sentences that changed; moving a block changes none', () => {
  const before = leave(), after = structuredClone(before)
  after.nodes.forEach((n) => { n.position.x += 40 })
  after.process.name = 'Tên khác'
  assert.deepEqual(changedSentences(before, after, ctx), [])
  approval(after).props.groups = ['gd']
  assert.deepEqual(changedSentences(before, after, ctx).map((c) => [c.id, c.before?.split('.')[0], c.after?.split('.')[0]]), [['approve', 'Phòng Quản lý duyệt', 'Ban Giám đốc duyệt']])
  const gone = structuredClone(before)
  gone.nodes = gone.nodes.filter((n) => n.id !== 'record')
  gone.edges = gone.edges.filter((e) => e.source !== 'record').map((e) => (e.target === 'record' ? { ...e, target: 'end-approved' } : e))
  assert.deepEqual(changedSentences(before, gone, ctx).map((c) => [c.id, c.after === null]), [['approve', false], ['record', true]])
  assert.deepEqual(changedSentences(gone, before, ctx).map((c) => [c.id, c.before === null]), [['approve', false], ['record', true]])
})

test('every bundled process and template reads whole: each step once, the sender first, nothing undefined', () => {
  const graphs = applicationTemplates.map((m) => m.create({ manager: 'quan-ly', starter: 'nhan-vien', steps: m.steps.map(() => 'hcns') }))
  for (const dir of ['processes', 'examples']) {
    const names = readdirSync(dir, { recursive: true }) as string[]
    for (const f of names.filter((n) => n.endsWith('.bpmn20.xml') && !n.includes('he-thong'))) {
      const stem = f.slice(0, -'.bpmn20.xml'.length)
      const dmns = names.filter((n) => n.startsWith(stem + '.') && n.endsWith('.dmn')).map((n) => ({ name: n.split('/').at(-1)!, xml: readFileSync(join(dir, n), 'utf8') }))
      graphs.push(packageToGraph({ bpmn: readFileSync(join(dir, f), 'utf8'), dmns }, { sources: SOURCES as unknown as CanvasSources, templates: [] }).graph)
    }
  }
  assert.ok(graphs.length > 8)
  for (const g of graphs) {
    const all = sentencesOf(g, { ...ctx, sources: SOURCES as unknown as CanvasSources })
    assert.deepEqual([all.length, all[0]?.kind], [g.nodes.length, 'start'], g.process.key)
    assert.equal(new Set(all.map((s) => s.id)).size, all.length)
    for (const x of all) assert.doesNotMatch([x.text, x.detail, waysText(x)].join(' '), /undefined|null|\$\{/, g.process.key + ' ' + x.id)
    if (process.env.SAY) console.log('\n' + g.process.name + '\n' + wayOf(g, ctx) + '\n' + all.map((x) => ' - ' + [x.text, x.detail, waysText(x)].join(' | ')).join('\n'))
  }
})
