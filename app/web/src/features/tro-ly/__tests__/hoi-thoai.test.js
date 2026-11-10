// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTalk, writeTalk, clampSpot, suggestionsFor, KEEP } from '../hoi-thoai.js'

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }

test('the talk comes back for the same sign-in only, per user, and keeps the last messages', () => {
  const s = memory()
  writeTalk(s, 'giamdoc', 'sid-1', [{ ai: false, text: 'a' }])
  assert.deepEqual(readTalk(s, 'giamdoc', 'sid-1'), [{ ai: false, text: 'a' }])
  assert.deepEqual(readTalk(s, 'giamdoc', 'sid-2'), [])
  assert.deepEqual(readTalk(s, 'nv.mkt', 'sid-1'), [])
  writeTalk(s, 'giamdoc', 'sid-1', Array.from({ length: KEEP + 5 }, (_, i) => ({ ai: false, text: String(i) })))
  assert.equal(readTalk(s, 'giamdoc', 'sid-1').length, KEEP)
  assert.deepEqual(readTalk(null, 'giamdoc', 'sid-1'), [])
  assert.deepEqual(readTalk({ getItem: () => '{bad' }, 'giamdoc', 'sid-1'), [])
})

test('the launcher never leaves the screen', () => {
  assert.deepEqual(clampSpot({ right: -40, bottom: 5000 }, 1440, 900), { right: 8, bottom: 836 })
  assert.deepEqual(clampSpot({ right: 100, bottom: 100 }, 1440, 900), { right: 100, bottom: 100 })
})

test('suggestions skip what was already asked', () => {
  assert.deepEqual(suggestionsFor(['a', 'b', 'c', 'd'], [{ ai: false, text: 'b' }, { ai: true, text: 'c' }]), ['a', 'c', 'd'])
})

test('the previous turn sent with a question is the last answer of the talk, short, with the question it asked back', async () => {
  const { truocTu } = await import('../hoi-thoai.js')
  const parse = (s) => JSON.parse(decodeURIComponent(s.slice('&truoc='.length)))
  assert.equal(truocTu([]), '')
  assert.equal(truocTu([{ ai: false, text: 'x' }]), '')
  assert.equal(truocTu([{ ai: true, error: 'x' }]), '')
  const tin = [{ ai: false, text: 'Ngân sách?' }, { ai: true, cau: 'Ngân sách?', answer: { answer: { text: 'Anh/chị hỏi đơn vị nào?', by: 'hoi-lai' }, hoiLai: { cau: 'Anh/chị hỏi đơn vị nào?', can: 'don_vi' } } }]
  assert.deepEqual(parse(truocTu(tin)), { cau: 'Ngân sách?', traLoi: 'Anh/chị hỏi đơn vị nào?', hoiLai: { cau: 'Anh/chị hỏi đơn vị nào?', can: 'don_vi' } })
  const t = parse(truocTu([{ ai: true, cau: 'q', answer: { hieuLa: 'Câu đầy đủ?', answer: { text: 'a'.repeat(900), by: 'ai' } } }]))
  assert.equal(t.cau, 'Câu đầy đủ?')
  assert.equal(t.traLoi.length, 600)
})
