// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linesOf, resultRows, expiresText, isExpired, loadCard, confirmCard, dropCard, type CardPhase, type CardState } from '../xac-nhan.ts'

test('linesOf shows before → after only when there is a before', () => {
  const card = { lines: [{ label: 'Hạn mức', before: '10', after: '20' }, { label: 'Tên', after: 'A' }, { label: 'Ghi chú', before: '', after: 'B' }] }
  assert.deepEqual(linesOf(card), [{ label: 'Hạn mức', text: '10 → 20' }, { label: 'Tên', text: 'A' }, { label: 'Ghi chú', text: 'B' }])
  assert.deepEqual(linesOf({}), [])
  assert.deepEqual(linesOf(null), [])
})

test('resultRows reads ok, failed with the message, and not run', () => {
  const rows = resultRows([
    { method: 'POST', path: '/a', status: 200, message: 'ok' },
    { method: 'PUT', path: '/b', status: 403, message: 'Không có quyền' },
    { method: 'PUT', path: '/c', status: 500 },
    { method: 'DELETE', path: '/d', status: null, message: '' },
  ])
  assert.deepEqual(rows.map((r) => [r.call, r.tone, r.text]), [
    ['POST /a', 'good', 'xong'], ['PUT /b', 'bad', 'Không có quyền'], ['PUT /c', 'bad', 'lỗi 500'], ['DELETE /d', 'neutral', 'chưa chạy'],
  ])
  assert.deepEqual(resultRows(undefined), [])
})

test('expiresText rounds minutes up and says when it is over', () => {
  assert.equal(expiresText(1_000_000 + 12 * 60000 - 1, 1_000_000), 'Hết hạn sau 12 phút')
  assert.equal(expiresText(1_000_000 + 1, 1_000_000), 'Hết hạn sau 1 phút')
  assert.equal(expiresText(1_000_000, 1_000_000), 'Thẻ đã hết hạn')
  assert.equal(expiresText(undefined, 5), 'Thẻ đã hết hạn')
})

const err = (status: number, message: string) => Object.assign(new Error(message), { status })
const fresh = (phase: CardPhase = 'ready'): CardState => ({ phase, card: { expiresAt: 9e12 }, results: [], note: '', error: '' })

test('isExpired follows expiresAt', () => {
  assert.equal(isExpired({ expiresAt: 5 }, 10), true)
  assert.equal(isExpired({ expiresAt: 15 }, 10), false)
  assert.equal(isExpired(null), true)
})

test('loadCard: ok, 404 gone, other error failed with the message', async () => {
  const s = fresh('loading')
  await loadCard(s, async () => ({ title: 'T' }), 'a')
  assert.equal(s.phase, 'ready')
  await loadCard(s, async () => { throw err(404, 'x') }, 'a')
  assert.equal(s.phase, 'gone')
  await loadCard(s, async () => { throw err(500, 'Máy chủ lỗi') }, 'a')
  assert.deepEqual([s.phase, s.error], ['failed', 'Máy chủ lỗi'])
  await loadCard(s, async () => { throw new Error('') }, 'a')
  assert.equal(s.error, 'Không tải được thẻ.')
})

test('loadCard drops a stale answer', async () => {
  const s = fresh('loading')
  await loadCard(s, async () => ({ title: 'T' }), 'a', () => false)
  assert.equal(s.phase, 'loading')
})

test('confirmCard: 404 reads as gone without the server text, 409 keeps it', async () => {
  const s = fresh()
  await confirmCard(s, async () => { throw err(404, 'raw 404') }, 'a')
  assert.deepEqual([s.phase, s.note], ['gone', ''])
  const t = fresh()
  await confirmCard(t, async () => { throw err(409, 'Đã dùng rồi') }, 'a')
  assert.deepEqual([t.phase, t.note], ['gone', 'Đã dùng rồi'])
})

test('confirmCard: other error goes back to ready and rethrows', async () => {
  const s = fresh()
  await assert.rejects(confirmCard(s, async () => { throw err(500, 'boom') }, 'a'), /boom/)
  assert.equal(s.phase, 'ready')
})

test('confirmCard: a double click sends once', async () => {
  const s = fresh()
  let n = 0
  const call = async () => { n++; return { results: [{ method: 'POST', path: '/a', status: 200 }] } }
  await Promise.all([confirmCard(s, call, 'a'), confirmCard(s, call, 'a')])
  assert.equal(n, 1)
  assert.equal(s.phase, 'done')
  assert.equal(s.results.length, 1)
})

test('dropCard is idempotent: a 404 still reads as dropped, other errors go back to ready', async () => {
  const s = fresh()
  await dropCard(s, async () => { throw err(404, 'x') }, 'a')
  assert.equal(s.phase, 'dropped')
  await dropCard(s, async () => { throw new Error('never called') }, 'a')
  assert.equal(s.phase, 'dropped')
  const t = fresh()
  await assert.rejects(dropCard(t, async () => { throw err(500, 'boom') }, 'a'), /boom/)
  assert.equal(t.phase, 'ready')
})
