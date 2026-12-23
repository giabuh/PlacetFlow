// SPDX-License-Identifier: Apache-2.0
// The panel's arithmetic: the budget bar scales to the limit or past it, a path reads as words, factors group by dimension, a
// graph older than 15 minutes is stale, the small graph's rings, and which steps load the panel at all.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budgetBar, pathText, groupFactors, stale, lit, ringLayout, fetchImpact, fetchSummary, chuoiHeQua, chipNgoaiChuoi, yeuToKhac } from '../impact.ts'

test('the budget bar: shares of the limit, or of the total past it with the limit marked', () => {
  assert.deepEqual(budgetBar({ limit: 600, approved: 300, pending: 100, amount: 45 }), { approved: 50, pending: 16.7, amount: 7.5, limitAt: 100, over: false })
  assert.deepEqual(budgetBar({ limit: 50, approved: 18.5, pending: 0, amount: 45 }), { approved: 29.1, pending: 0, amount: 70.9, limitAt: 78.7, over: true })
  assert.equal(budgetBar(null), null)
})

test('a path reads node, link and fact in order', () => {
  const path = [{ node: 'Request:pi:p1', label: 'Hồ sơ này' }, { edge: 'pays' }, { node: 'Vendor:mst:1', label: 'Vân Khê' }, { edge: 'sharesContact' },
    { node: 'Record:ns_lien_he:NV-3', label: 'Liên hệ cá nhân: NV-3' }, { fact: 'cần kiểm tra' }]
  assert.equal(pathText(path), 'Hồ sơ này › Vân Khê › trùng thông tin liên hệ với › Liên hệ cá nhân: NV-3 › cần kiểm tra')
  assert.deepEqual([...lit({ path, related: ['Request:import:T-1'] })], ['Request:pi:p1', 'Vendor:mst:1', 'Record:ns_lien_he:NV-3', 'Request:import:T-1'])
  assert.deepEqual([...lit(null)], [])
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

test('only review and staff steps load the panel; a process without amount and unit shows nothing, a failure says so', async () => {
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

const BUDGET_PATH = [{ node: 'Request:pi:x', label: 'Hồ sơ này' }, { edge: 'chargedTo' }, { node: 'Budget:qtvt:2026', label: 'Ngân sách Phòng Quản trị - Vật tư 2026' }, { fact: 'đã dùng 79%' }]
const XE_NANG = {
  budget: { limit: 30_000_000, approved: 11_700_000, pending: 9_000_000, amount: 12_000_000, remaining: 6_300_000, runOut: '2026-11-13', yearEnd: '2026-12-31' },
  factors: [
    { code: 'budget.usage', dimension: 'budget', level: 'trung-binh', text: 'Nếu duyệt, … đã dùng 79% …', facts: { used: 79 }, path: BUDGET_PATH },
    { code: 'knockon.pendingShortfall', dimension: 'knockon', level: 'cao', text: 'Sau khi duyệt còn 6.300.000 đ, không đủ cho 2 đề nghị đang chờ (9.000.000 đ).', facts: { left: 6_300_000, pending: 9_000_000, count: 2 }, path: BUDGET_PATH },
    { code: 'precedent.insufficient', dimension: 'precedent', level: null, text: '…', facts: { similar: 1 }, path: [] },
  ],
}

test('the chain of approving: the case, its budget before ➜ after, the requests left short; full sentences ride along', () => {
  const mat = chuoiHeQua(XE_NANG, 'Mua xe nâng tay cho kho')
  assert.deepEqual(mat.map((m) => [m.ma, m.icon, m.nhan, m.phu ?? '', m.truoc ?? '', m.sau, m.muc]), [
    ['ho-so', 'ho-so', 'Mua xe nâng tay cho kho', '', '', '+12 tr', 'trung-tinh'],
    ['budget.usage', 'tien', 'Ngân sách Phòng Quản trị - Vật tư 2026', '/ 30 tr', '11,7 tr', '23,7 tr · 79%', 'luu-y'],
    ['knockon.pendingShortfall', 'cho', '2 đề nghị đang chờ cần 9 tr', '', 'còn 18,3 tr', 'còn 6,3 tr', 'luu-y'],
  ])
  assert.equal(mat[2].day, XE_NANG.factors[1].text)
  assert.deepEqual(mat[1].canCu, BUDGET_PATH)
  assert.deepEqual(mat[1].related, [])
})

test('a negative rest reads "âm", run-out and a recurring cost join the chain; nothing to chain gives []', () => {
  const short = { ...XE_NANG, factors: [{ ...XE_NANG.factors[1], facts: { left: -6_000_000, pending: 68_200_000, count: 8 } }] }
  assert.equal(chuoiHeQua(short, 'X').at(-1)!.sau, 'âm 6 tr')
  const deeper = { ...XE_NANG, factors: [{ ...XE_NANG.factors[1], facts: { left: -15_000_000, pending: 20_000_000, count: 3 }, related: ['Request:pi:y'] }] }
  assert.deepEqual([chuoiHeQua(deeper, 'X').at(-1)!.truoc, chuoiHeQua(deeper, 'X').at(-1)!.sau], ['âm 3 tr', 'âm 15 tr'])
  assert.deepEqual(chuoiHeQua(deeper, 'X').at(-1)!.related, ['Request:pi:y'])
  const more = { budget: null, factors: [
    { code: 'budget.runOut', dimension: 'budget', level: 'cao', text: 'r', facts: { runOut: '2026-11-20', yearEnd: '2026-12-31' }, path: [] },
    { code: 'knockon.recurring', dimension: 'knockon', level: null, text: 'k', facts: { expected: 4_000_000, when: '2027-03-10' }, path: [] },
  ] }
  assert.deepEqual(chuoiHeQua(more, 'X').map((m) => [m.ma, m.icon, m.sau, m.muc]), [
    ['ho-so', 'ho-so', '', 'trung-tinh'],
    ['budget.runOut', 'lich', '20/11/2026', 'luu-y'],
    ['knockon.recurring', 'lap', '4 tr · 03/2027', 'chua-kiem-tra'],
  ])
  assert.deepEqual(chuoiHeQua({ budget: null, factors: [XE_NANG.factors[2]] }, 'X'), [])
  assert.deepEqual(chuoiHeQua(null, 'X'), [])
})

test('a budget crowded by others is told as their need against what is left, with no before and after', () => {
  const crowded = { ...XE_NANG, factors: [XE_NANG.factors[0], { code: 'budget.crowded', dimension: 'budget', level: 'trung-binh', text: 'c', facts: { room: 18_300_000, pending: 900_000_000, count: 1 }, path: BUDGET_PATH }] }
  const last = chuoiHeQua(crowded, 'X').at(-1)!
  assert.deepEqual([last.ma, last.nhan, last.truoc, last.sau, last.muc], ['budget.crowded', '1 đề nghị khác đang chờ cần 900 tr', undefined, 'ngân sách còn 18,3 tr', 'luu-y'])
})

test('the sentence of a model is taken only for the figures on the screen', async () => {
  const get = async <T = unknown>() => ({ dau: 'a', summary: { text: 'Câu của AI', by: 'ai' } }) as T
  assert.equal((await fetchSummary(get, 't1', 'a'))!.text, 'Câu của AI')
  assert.equal(await fetchSummary(get, 't1', 'b'), null, 'the figures moved meanwhile')
  assert.equal(await fetchSummary(async () => { throw new Error('503') }, 't1', 'a'), null)
})

test('chips already in the chain are dropped from the chip row, the rest keep their order', () => {
  const goiY = { chips: [{ ma: 'budget.usage' }, { ma: 'gia' }, { ma: 'knockon.pendingShortfall' }, { ma: 'budget.nearThreshold' }] }
  const mat = chuoiHeQua(XE_NANG, 'X')
  assert.deepEqual(chipNgoaiChuoi(goiY, mat)!.chips.map((c) => c.ma), ['gia', 'budget.nearThreshold'])
  assert.equal(chipNgoaiChuoi(null, mat), null)
})

test('the other factors are those neither in the chain nor left as a chip', () => {
  const more = { ...XE_NANG, factors: [...XE_NANG.factors, { code: 'budget.nearThreshold', dimension: 'budget', level: 'cao', text: 'n' }] }
  const mat = chuoiHeQua(more, 'X')
  assert.deepEqual(yeuToKhac(more, mat, [{ ma: 'gia' }, { ma: 'budget.nearThreshold' }]).map((f) => f.code), ['precedent.insufficient'])
  assert.deepEqual(yeuToKhac(more, mat, []).map((f) => f.code), ['precedent.insufficient', 'budget.nearThreshold'])
  assert.deepEqual(yeuToKhac(null, [], []), [])
})
