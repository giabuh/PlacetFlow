// SPDX-License-Identifier: Apache-2.0
// Spec §9 parity: web behaviours of the old form that no other canvas test proves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { restoreOffer } from '../shared/session.js'
import { sameGraph } from '../shared/graph-equal.js'

const GRAPH = { format: 'dxos-canvas/1', nodes: [], edges: [], notes: [], tables: [], lookups: [] }
const KEEP = { payloadKey: 'graph', same: sameGraph }

test('a canvas draft remembers the version it was told it would replace, and a moved server says from and to', () => {
  const server = { graph: { ...GRAPH, process: { name: 'A' } }, version: 5 }
  const draft = { graph: { ...GRAPH, process: { name: 'B' } }, baseVersion: 5, overwrites: 5 }
  const offer = restoreOffer(draft, server, KEEP)
  assert.deepEqual([offer.moved, offer.overwrites], [false, 5])
  assert.equal(restoreOffer({ ...draft, overwrites: undefined }, server, KEEP).overwrites, null)
  const moved = restoreOffer({ ...draft, baseVersion: 3 }, server, KEEP)
  assert.deepEqual([moved.moved, moved.from, moved.to], [true, 3, 5])
})
