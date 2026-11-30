// SPDX-License-Identifier: Apache-2.0
// Block groups are a view only (spec 2026-11-11 nhom-khoi §1, §4): they pass the shape gate, survive the draft, the
// server's preparation and an export / import round trip, and never change the deployed package.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkGraphShape } from '../shape.ts'
import { prepareGraph, renameNodes } from '../model.ts'
import { canonGraph, packageToGraph, graphToPackage } from '../codec.ts'
import { zipStore } from '../zip.ts'
import { VIEW_FILE, viewFile, withView } from '../view-file.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../test/support/test-sources.ts'
import { readZip, VIEW_FILE as WEB_VIEW_FILE } from '../../../web/src/features/canvas/model/zip-read.ts'
import { createAutosave, readDraft, draftFits } from '../../../web/src/features/canvas/model/session.ts'
import { groupOps, toggleGroupOps, ungroupOps, groupsOf } from '../../../web/src/features/canvas/model/groups.ts'
import { applyOps } from '../../../web/src/features/canvas/model/ops.ts'
import type { CanvasGraph, CanvasGroup } from '../types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const b = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../processes/doanh-nghiep/specs/mua-sam.json', import.meta.url), 'utf8'))), SOURCES) as ReturnType<typeof build> & { key: string }
const mua = canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles(b.key, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
// one manual group, one auto group expanded, one auto group dissolved
const grouped: CanvasGraph = (() => {
  let g: CanvasGraph = applyOps(mua, groupOps(mua, ['rule', 'route'], 'Kiểm tra đầu'))
  g = applyOps(g, toggleGroupOps(g, 'auto:recheckLookup'))
  return applyOps(g, ungroupOps(g, 'auto:bgdLookup'))
})()
const errs = (g: unknown) => checkGraphShape(g).findings.map((f) => f.jsonPath)

type LooseGroup = Omit<CanvasGroup, 'collapsed'> & { collapsed: unknown; extra?: number }
type LooseGrouped = Omit<CanvasGraph, 'groups'> & { groups: LooseGroup[] | Record<string, unknown> }

test('the shape gate takes groups and ungrouped as optional and checks them', () => {
  assert.deepEqual(errs(grouped), [])
  assert.deepEqual(errs(mua), [])
  const bad = (fn: (g: LooseGrouped) => void) => { const g = structuredClone(grouped) as unknown as LooseGrouped; fn(g); return errs(g) }
  assert.deepEqual(bad((g) => { (g.groups as LooseGroup[])[0].nodes.push('nope') }), ['graph.groups[0].nodes[2]'])
  assert.deepEqual(bad((g) => { (g.groups as LooseGroup[])[0].nodes = ['rule'] }), ['graph.groups[0].nodes'])
  assert.deepEqual(bad((g) => { (g.groups as LooseGroup[])[0].id = 'a b' }), ['graph.groups[0].id'])
  assert.deepEqual(bad((g) => { (g.groups as LooseGroup[])[1].id = (g.groups as LooseGroup[])[0].id }), ['graph.groups[1].id'])
  assert.deepEqual(bad((g) => { (g.groups as LooseGroup[])[0].extra = 1 }), ['graph.groups[0].extra'])
  assert.deepEqual(bad((g) => { (g.groups as LooseGroup[])[0].collapsed = 'yes' }), ['graph.groups[0].collapsed'])
  assert.deepEqual(bad((g) => { g.ungrouped = ['nhom1'] }), ['graph.ungrouped[0]'])
  assert.deepEqual(bad((g) => { g.groups = {} }), ['graph.groups'])
})

test('server preparation keeps groups; a node rename follows into them', () => {
  const p = prepareGraph(grouped, { sources: SOURCES })
  assert.deepEqual([p.groups, p.ungrouped], [grouped.groups, grouped.ungrouped])
  assert.deepEqual(renameNodes(grouped, new Map([['rule', 'rule2']])).groups![0].nodes, ['rule2', 'route'])
})

test('deploy output is the same with or without groups', () => {
  const plain = graphToPackage(prepareGraph(mua, ctx), ctx)
  const withGroups = graphToPackage(prepareGraph(grouped, ctx), ctx)
  assert.deepEqual(withGroups, plain)
})

test('the draft keeps groups', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) }
  const save = createAutosave({ storage, key: 'k', timers: { setTimeout: () => 1, clearTimeout: () => {} } } as unknown as Parameters<typeof createAutosave>[0])
  save.schedule({ graph: grouped, baseVersion: 3 })
  save.flush()
  const draft = readDraft(storage, 'k', { payloadKey: 'graph', fits: (d: unknown) => draftFits(d as Record<string, unknown>, { payloadKey: 'graph' }) } as Parameters<typeof readDraft>[2]) as { graph: CanvasGraph }
  assert.deepEqual([draft.graph.groups, draft.graph.ungrouped], [grouped.groups, grouped.ungrouped])
  assert.deepEqual(groupsOf(draft.graph), groupsOf(grouped))
})

test('export / import: the view file rides beside the package, read back onto the imported graph', async () => {
  assert.equal(WEB_VIEW_FILE, VIEW_FILE)
  assert.equal(viewFile(mua), null)
  const files = packageFiles(b.key, b).map((f) => ({ name: f.name, data: f.xml }))
  const zip = zipStore([...files, viewFile(grouped)!])
  const read = await readZip(zip)
  assert.deepEqual(read.map((f) => f.name), [...files.map((f) => f.name), VIEW_FILE])
  const back = withView(mua, read.find((f) => f.name === VIEW_FILE)!.content!)
  assert.deepEqual([back.groups, back.ungrouped], [grouped.groups, grouped.ungrouped])
  assert.deepEqual(groupsOf(back), groupsOf(grouped))
})

test('a view file never refuses an import: bad JSON or shape is ignored, missing members are dropped', () => {
  assert.equal(withView(mua, '{not json'), mua)
  assert.equal(withView(mua, 'null'), mua)
  assert.equal(withView(mua, JSON.stringify({ groups: [{ id: 'a b', name: '', nodes: ['rule', 'route'], collapsed: true, auto: false }], ungrouped: [] })), mua)
  const gone = withView(mua, JSON.stringify({ groups: [
    { id: 'nhom1', name: 'x', nodes: ['rule', 'route', 'nope'], collapsed: true, auto: false },
    { id: 'nhom2', name: 'y', nodes: ['screen', 'nope'], collapsed: true, auto: false },
  ], ungrouped: [] }))
  assert.deepEqual(gone.groups!.map((g) => [g.id, g.nodes]), [['nhom1', ['rule', 'route']]])
})

test('zipStore takes the view file beside ten package files, and no other name', () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ name: `t${i}.dmn`, data: 'x' }))
  assert.doesNotThrow(() => zipStore([...ten, { name: VIEW_FILE, data: '{}' }]))
  assert.throws(() => zipStore([...ten, { name: 'u.dmn', data: 'x' }]), /too many/)
  assert.throws(() => zipStore([{ name: VIEW_FILE, data: '{}' }, { name: VIEW_FILE, data: '{}' }]), /too many/)
  assert.throws(() => zipStore([{ name: 'other.json', data: '{}' }]), /bad name/)
})
