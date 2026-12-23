// SPDX-License-Identifier: Apache-2.0
// The impact in figures: the budget bar scales to the limit or past it, a path reads as words, factors group by dimension, a
// graph older than 15 minutes is stale, the small graph's rings, and which steps ask for it at all.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budgetBar, pathText, groupFactors, stale, ringLayout, fetchImpact, fetchSummary } from '../impact.ts'

test('the budget bar: shares of the limit, or of the total past it with the limit marked', () => {
  assert.deepEqual(budgetBar({ limit: 600, approved: 300, pending: 100, amount: 45 }), { approved: 50, pending: 16.7, amount: 7.5, limitAt: 100, over: false })
  assert.deepEqual(budgetBar({ limit: 50, approved: 18.5, pending: 0, amount: 45 }), { approved: 29.1, pending: 0, amount: 70.9, limitAt: 78.7, over: true })
  assert.equal(budgetBar(null), null)
})

test('a path reads node, link and fact in order', () => {
  const path = [{ node: 'Request:pi:p1', label: 'Hồ sơ này' }, { edge: 'pays' }, { node: 'Vendor:mst:1', label: 'Vân Khê' }, { edge: 'sharesContact' },
    { node: 'Record:ns_lien_he:NV-3', label: 'Liên hệ cá nhân: NV-3' }, { fact: 'cần kiểm tra' }]
  assert.equal(pathText(path), 'Hồ sơ này › Vân Khê › trùng thông tin liên hệ với › Liên hệ cá nhân: NV-3 › cần kiểm tra')
})

test('factors group by dimension in a fixed order, empty dimensions left out', () => {
  const f = (dimension: string) => ({ dimension, code: dimension, level: 'thap', text: dimension })
  assert.deepEqual(groupFactors([f('knockon'), f('budget'), f('budget')]).map((g) => [g.title, g.factors.length]), [['Ngân sách', 2], ['Ảnh hưởng về sau', 1]])
})

test('stale after 15 minutes, or when the graph never synced', () => {
  const now = Date.parse('2026-11-01T10:00:00Z')
  assert.equal(stale('2026-11-01T09:46:00Z', now), false)
  assert.equal(stale('2026-11-01T09:44:00Z', now), true)
  assert.equal(stale(null, now), true)
})

test('rings: the request in the middle, ring 1 starts at the top, every edge has both ends', () => {
  const graph = { nodes: [{ id: 'a', ring: 0 }, { id: 'b', ring: 1 }, { id: 'c', ring: 1 }, { id: 'd', ring: 2 }],
    edges: [{ source: 'a', target: 'b', kind: 'x' }, { source: 'b', target: 'd', kind: 'y' }, { source: 'a', target: 'gone', kind: 'z' }] }
  const l = ringLayout(graph)
  assert.deepEqual(l.nodes.map((n) => [n.id, n.x, n.y]), [['a', 160, 120], ['b', 160, 72], ['c', 160, 168], ['d', 160, 216]])
  assert.deepEqual(l.edges.map((e) => [e.source, e.target]), [['a', 'b'], ['b', 'd']])
})

test('only review and staff steps ask for the impact; a process without amount and unit shows nothing, a failure says so', async () => {
  const asked: string[] = []
  const get = async (path: string) => { asked.push(path); return { level: 'cao' } }
  assert.deepEqual(await fetchImpact(get, { id: 't 1', mode: 'review' }), { impact: { level: 'cao' }, error: '' })
  assert.deepEqual(asked, ['/tasks/t%201/impact'])
  assert.deepEqual(await fetchImpact(get, { id: 't2', mode: 'supplement' }), { impact: null, error: '' })
  assert.deepEqual(await fetchImpact(get, { id: 't2', mode: 'staff', expense: false }), { impact: null, error: '' }, 'the task said there is no expense, so nothing is asked')
  assert.equal(asked.length, 1)
  const fail = (status: number, message: string) => async () => { throw Object.assign(new Error(message), { status }) }
  assert.deepEqual(await fetchImpact(fail(404, 'không có'), { id: 't3', mode: 'staff' }), { impact: null, error: '' })
  assert.deepEqual(await fetchImpact(fail(503, 'Chưa tính được tác động, hãy thử lại sau'), { id: 't4', mode: 'review' }),
    { impact: null, error: 'Chưa tính được tác động, hãy thử lại sau' })
})

test('the sentence of a model is taken only for the figures on the screen', async () => {
  const get = async <T = unknown>() => ({ dau: 'a', summary: { text: 'Câu của AI', by: 'ai' } }) as T
  assert.equal((await fetchSummary(get, 't1', 'a'))!.text, 'Câu của AI')
  assert.equal(await fetchSummary(get, 't1', 'b'), null, 'the figures moved meanwhile')
  assert.equal(await fetchSummary(async () => { throw new Error('503') }, 't1', 'a'), null)
})
