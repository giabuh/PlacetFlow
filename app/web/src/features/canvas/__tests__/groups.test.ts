// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { autoGroups, groupsOf, canGroup, groupOps, ungroupOps, toggleGroupOps, originalsOf, memberGroups, viewGraph, NOT_CHAIN, TAKEN } from '../model/groups.ts'
import { applyOps, removeOps } from '../model/ops.ts'
import { createGraphState } from '../model/graph-state.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { checkGraphShape } from '../../../../../server/canvas/shape.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../../../test/support/test-sources.ts'
import type { CanvasGraph } from '../model/types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const graphOf = (path: string): CanvasGraph => {
  const b = build(normalizeSpec(JSON.parse(readFileSync(new URL(`../../../../../processes/${path}`, import.meta.url), 'utf8'))), SOURCES)
  return canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles((b as { key?: string }).key!, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
}
const mua = graphOf('doanh-nghiep/specs/mua-sam.json')
const ok = (g: CanvasGraph): void => assert.deepEqual(checkGraphShape(g).findings, [])

test('mua-sam: two auto re-check groups, collapsed, named', () => {
  const groups = autoGroups(mua)
  assert.deepEqual(groups.map((g) => g.nodes), [['recheckLookup', 'recheckRule', 'recheckRoute'], ['bgdLookup', 'bgdRule']])
  assert.deepEqual(groups.map((g) => g.id), ['auto:recheckLookup', 'auto:bgdLookup'])
  for (const g of groups) assert.ok(g.auto && g.collapsed && g.name === 'Kiểm tra lại')
  assert.deepEqual(groupsOf(mua), groups)
  assert.deepEqual(memberGroups(mua), { recheckLookup: 'auto:recheckLookup', recheckRule: 'auto:recheckLookup', recheckRoute: 'auto:recheckLookup', bgdLookup: 'auto:bgdLookup', bgdRule: 'auto:bgdLookup' })
})

test('mua-sam: an auto group repeats the first lookup and the earlier rules on its tables', () => {
  const [a, b] = autoGroups(mua)
  assert.deepEqual(originalsOf(mua, a), ['lookup', 'rule', 'route'])
  assert.deepEqual(originalsOf(mua, b), ['lookup', 'rule'])
  assert.deepEqual(originalsOf(mua, { ...a, auto: false }), [])
})

test('bundled processes: groups start at a re-read lookup; with no re-read there is none', () => {
  for (const p of ['doanh-nghiep/specs/tam-ung.json', 'doanh-nghiep/specs/thanh-toan.json', 'specs/duyet-de-cuong.json', 'specs/duyet-to-trinh.json', 'specs/xac-nhan-sinh-vien.json']) {
    const g = graphOf(p)
    const groups = autoGroups(g)
    assert.ok(groups.length > 0, p)
    for (const x of groups) assert.ok(g.nodes.find((n) => n.id === x.nodes[0])!.kind === 'lookup' && x.nodes[0] !== 'lookup', p)
    const once = applyOps(g, removeOps(g, groups.map((x) => x.nodes[0])))
    assert.deepEqual(autoGroups(once), [], p)
  }
})

test('ungroup of an auto group sticks, and survives undo / redo', () => {
  const ops = ungroupOps(mua, 'auto:bgdLookup')
  const g = applyOps(mua, ops)
  ok(g)
  assert.deepEqual(g.ungrouped, ['auto:bgdLookup'])
  assert.deepEqual(groupsOf(g).map((x) => x.id), ['auto:recheckLookup'])
  // a later edit does not bring it back
  assert.deepEqual(groupsOf(applyOps(g, [{ op: 'setProps', id: 'issue', path: 'name', value: 'x' }])).map((x) => x.id), ['auto:recheckLookup'])
  const s = createGraphState({ graph: mua })
  s.dispatch(ops)
  s.undo()
  assert.equal(groupsOf(s.get().graph).length, 2)
  s.redo()
  assert.equal(groupsOf(s.get().graph).length, 1)
})

test('toggle stores the collapsed state of an auto group, and flips it back', () => {
  const g = applyOps(mua, toggleGroupOps(mua, 'auto:recheckLookup'))
  ok(g)
  assert.deepEqual(g.groups, [{ id: 'auto:recheckLookup', name: 'Kiểm tra lại', nodes: ['recheckLookup', 'recheckRule', 'recheckRoute'], collapsed: false, auto: true }])
  assert.equal(groupsOf(g)[0].collapsed, false)
  assert.equal(groupsOf(g)[1].collapsed, true)
  const back = applyOps(g, toggleGroupOps(g, 'auto:recheckLookup'))
  assert.equal(back.groups!.length, 1)
  assert.equal(groupsOf(back)[0].collapsed, true)
  assert.deepEqual(toggleGroupOps(mua, 'nope'), [])
})

test('canGroup accepts a single-entry single-exit chain and refuses the rest', () => {
  assert.deepEqual(canGroup(mua, ['route', 'rule']), { ok: true })
  assert.deepEqual(canGroup(mua, ['recheckRoute', 'recheckLookup', 'recheckRule']), { ok: true })
  assert.deepEqual(canGroup(mua, ['lookup', 'rule']), { ok: true }) // any number of edges into the first member (start, resubmit)
  assert.deepEqual(canGroup(mua, ['rule', 'route']), { ok: true })
  assert.deepEqual(canGroup(mua, ['route', 'lookup']), { ok: false, reason: NOT_CHAIN }) // wired the other way round
  assert.deepEqual(canGroup(mua, ['rule', 'route', 'screen']), { ok: true }) // the last member may leave by several ports (timer)
  assert.deepEqual(canGroup(mua, ['lookup', 'route']), { ok: false, reason: NOT_CHAIN }) // not joined
  assert.deepEqual(canGroup(mua, ['lookup', 'screen']), { ok: false, reason: NOT_CHAIN }) // not joined
  assert.equal(canGroup(mua, ['lookup']).ok, false)
  assert.equal(canGroup(mua, ['start', 'lookup']).ok, false)
  assert.deepEqual(canGroup(mua, ['screen', 'gwEntryTp']), { ok: false, reason: NOT_CHAIN }) // two edges between them (timer)
  assert.deepEqual(canGroup(mua, ['gwEntryTp', 'tpReview']), { ok: false, reason: NOT_CHAIN }) // more than one way out
  assert.deepEqual(canGroup(mua, ['rule', 'route', 'nonote', 'end-rejected#x']), { ok: true }) // notes and copies are left out
})

test('groupOps adds a collapsed manual group in chain order; it wins over an auto group it overlaps', () => {
  const g = applyOps(mua, groupOps(mua, ['route', 'rule'], ' Kiểm tra đầu '))
  ok(g)
  assert.deepEqual(g.groups, [{ id: 'nhom1', name: 'Kiểm tra đầu', nodes: ['rule', 'route'], collapsed: true, auto: false }])
  assert.deepEqual(canGroup(g, ['rule', 'route']), { ok: false, reason: TAKEN })
  assert.deepEqual(groupOps(g, ['rule', 'route']), [])
  const h = applyOps(mua, groupOps(mua, ['recheckRule', 'recheckRoute']))
  assert.deepEqual(groupsOf(h).map((x) => x.id), ['nhom1', 'auto:bgdLookup'])
  assert.equal(groupsOf(h)[0].name, 'Nhóm 1')
  const back = applyOps(h, ungroupOps(h, 'nhom1'))
  assert.deepEqual(back.groups, [])
  assert.equal(groupsOf(back).length, 2)
})

test('removing a block dissolves its group unless the rest is still a chain; a broken chain dissolves on rebuild', () => {
  const g = applyOps(mua, groupOps(mua, ['recheckLookup', 'recheckRule', 'recheckRoute']))
  assert.deepEqual(groupsOf(g).map((x) => x.id), ['nhom1', 'auto:bgdLookup'])
  const less = applyOps(g, removeOps(g, ['recheckRoute']))
  ok(less)
  assert.deepEqual(less.groups, []) // recheckRule lost its way out: the stored group goes, not just the view
  assert.deepEqual(groupsOf(less).map((x) => x.id), ['auto:bgdLookup'])
  const auto = applyOps(mua, toggleGroupOps(mua, 'auto:recheckLookup'))
  assert.deepEqual(applyOps(auto, removeOps(auto, ['recheckRule'])).groups, [])
  const un = applyOps(mua, ungroupOps(mua, 'auto:bgdLookup'))
  assert.deepEqual(applyOps(un, removeOps(un, ['bgdLookup'])).ungrouped, [])
  const two = applyOps(mua, groupOps(mua, ['rule', 'route']))
  assert.deepEqual(applyOps(two, removeOps(two, ['route'])).groups, [])
  const cut = applyOps(two, [{ op: 'removeEdge', id: 'toRoute' }])
  assert.equal(groupsOf(cut).some((x) => x.id === 'nhom1'), false)
})

test('viewGraph folds a collapsed group into one node with its edges rewired', () => {
  const v = viewGraph(mua)
  assert.ok(!v.nodes.some((n) => ['recheckLookup', 'recheckRule', 'recheckRoute', 'bgdLookup', 'bgdRule'].includes(n.id)))
  const r = v.nodes.find((n) => n.id === 'group:auto:recheckLookup')!
  assert.equal(r.kind, 'rule')
  assert.deepEqual(r.position, mua.nodes.find((n) => n.id === 'recheckLookup')!.position)
  assert.equal(v.edges.find((e) => e.id === 'approvedTp')!.target, 'group:auto:recheckLookup')
  assert.equal(v.edges.find((e) => e.id === 'toAfterTp')!.source, 'group:auto:recheckLookup')
  assert.ok(!v.edges.some((e) => e.id === 'recheckRuleTp' || e.id === 'recheckRouteTp'))
  assert.equal(v.edges.length, mua.edges.length - 3)
})
