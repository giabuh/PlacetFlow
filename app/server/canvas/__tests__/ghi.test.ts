// SPDX-License-Identifier: Apache-2.0
// The write blocks the assistant proposed, drawn on a graph spec.ts made: right before the approved result, so the canvas
// check finds them after the last approval.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { withWrites } from '../ghi.ts'
import { specToGraph } from '../spec.ts'
import { checkGraph } from '../check.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasWriteProps } from '../types.ts'

const spec = normalizeSpec(JSON.parse(readFileSync(new URL('../../../processes/specs/duyet-de-cuong.json', import.meta.url), 'utf8')))
const ctx = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: true }
const W = (column: string): CanvasWriteProps => ({ view: 'hoc_phan', op: 'sua', key: { column: 'ma_hp', from: 'title' }, fields: [{ column, from: null, value: 'x' }] })

test('a proposed write goes right before the approved result; none leaves the graph as it was', () => {
  const g = specToGraph(spec, { sources: SOURCES })
  assert.equal(withWrites(g, []), g)
  const w = withWrites(g, [W('ten_hp'), W('bo_mon')])
  const writes = w.nodes.filter((n) => n.kind === 'write')
  assert.deepEqual(writes.map((n) => [n.name, n.props]), [['Ghi vào dữ liệu phòng ban', W('ten_hp')], ['Ghi vào dữ liệu phòng ban 2', W('bo_mon')]])
  const approved = w.nodes.find((n) => n.kind === 'end' && n.props.outcome === 'approved')!
  assert.deepEqual(w.edges.filter((e) => e.target === approved.id).map((e) => e.source), [writes[1].id])
  assert.deepEqual(w.edges.filter((e) => e.source === writes[0].id).map((e) => e.target), [writes[1].id])
  assert.equal(w.edges.filter((e) => e.target === writes[0].id).length, g.edges.filter((e) => e.target === approved.id).length)
  assert.deepEqual(checkGraph(w, ctx).findings.filter((f) => f.code.startsWith('write-')), [])
})
