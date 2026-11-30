// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import * as web from '../model/contract.ts'
import * as server from '../../../../../server/canvas/model.ts'
import { FILE_NAME } from '../../../../../server/workflow/deploy.ts'
import { LIMITS } from '../../../../../server/builder/spec-normalize.ts'
import { keyFromName } from '../../../../../server/builder/spec-normalize.ts'
import * as meanings from '../../../../../server/workflow/meanings.ts'
import { readFileSync } from 'node:fs'
import type { CanvasGraph, CanvasNode } from '../model/types.ts'

const fixture = (n: string): CanvasGraph => JSON.parse(readFileSync(new URL(`../../../../../server/canvas/__tests__/fixtures/${n}.json`, import.meta.url), 'utf8'))

test('constants equal the server', () => {
  for (const k of ['FORMAT', 'KINDS', 'HUMAN', 'AUTOMATIC', 'ISSUE', 'TIMER_KINDS', 'DECISION_ORDER', 'PREFIX', 'NODE_SIZE', 'NOTE_SIZE'] as const) {
    assert.deepEqual(web[k], server[k], k)
  }
  for (const k of ['NEW_ID', 'ROW_ID'] as const) assert.equal(web[k].source, server[k].source, k)
  assert.equal(web.FILE_NAME.source, FILE_NAME.source)
  assert.equal(web.LOOKUP_LIMIT, LIMITS.lookups)
})

test('helpers behave like the server on a real graph', () => {
  const g = fixture('minimal')
  g.nodes[1].timer = { id: 'approval1Timer', duration: 'PT1H', edge: null }
  g.nodes.push({ id: 'gw1', kind: 'branch', props: { rows: [{ id: 'r1', when: [], reason: '' }], otherwise: true }, parts: { dmn: { task: 'gw1Dmn', flow: 'gw1DmnDone' } }, timer: null } as unknown as CanvasNode)
  for (const n of g.nodes) assert.deepEqual(web.portsOf(n), server.portsOf(n), n.id)
  assert.deepEqual(web.usedIds(g), server.usedIds(g))
  assert.equal(web.nextId(web.usedIds(g), 'approval'), server.nextId(server.usedIds(g), 'approval'))
  const used = new Set(['aGw'])
  assert.equal(web.partId('a', 'Gw', used), 'aGw2')
  assert.equal(server.partId('a', 'Gw', new Set(['aGw'])), 'aGw2')
})

test('usedIds reserves lookup data objects by rank', () => {
  const g = fixture('minimal')
  g.lookups = [{ order: 7, name: 'b', view: 'v', column: 'c', from: 'initiator' }, { order: 3, name: 'a', view: 'v', column: 'c', from: 'initiator' }]
  assert.ok(web.usedIds(g).has('lookup_1_a') && web.usedIds(g).has('lookup_2_b'))
  assert.deepEqual(web.usedIds(g), server.usedIds(g))
})

test('baseOf equals the server on bundled and edge keys', () => {
  for (const k of ['mau-thu', 'duyet-de-cuong', 'duyet-to-trinh', 'xac-nhan-sinh-vien', 'nhap', 'Nhap', 'a-b-c', 'x-', keyFromName('Nhà P'), keyFromName('Xin nghỉ phép năm'), 'a'.repeat(70), `${'a'.repeat(54)}-b`]) {
    assert.equal(web.baseOf(k), server.baseOf(k), k)
  }
})

test('field meanings and their labels equal the server', () => {
  assert.deepEqual(web.MEANINGS, meanings.MEANINGS)
  assert.deepEqual(web.MEANING_LABEL, meanings.MEANING_LABEL)
})
