// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PF } from '../content.mjs'
import { pickRun, matchAnswer, stepsOf, curveOf, sizeOf, docIdFrom } from '../logic.js'

const ID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'

test('docIdFrom accepts a bare id or a /v/ link, nothing else', () => {
  assert.equal(docIdFrom(ID), ID)
  assert.equal(docIdFrom(` http://localhost:9080/v/${ID}?moc=7.ab `), ID)
  assert.equal(docIdFrom('http://x/v/not-an-id'), null)
  assert.equal(docIdFrom('hello'), null)
})

test('pickRun picks the runs by their keywords', () => {
  const dn = PF.sectors.dn.runs
  assert.equal(pickRun('Mua 5 laptop 80 triệu', dn), 0)
  assert.equal(pickRun('tạm ứng đi công tác', dn), 1)
  assert.equal(pickRun('thanh toán hóa đơn', dn), 2)
  assert.equal(pickRun('Nộp đề cương môn học', PF.sectors.truong.runs), 2)
})

test('stepsOf resolves patched and replaced processes from their base', () => {
  const p = PF.processes
  assert.equal(stepsOf('mua-sam', p).length, 9)
  assert.equal(stepsOf('tam-ung', p).length, 9)
  assert.ok(stepsOf('de-cuong', p).length > 0)
})

test('matchAnswer answers a suggested question and falls back otherwise', () => {
  const chat = PF.sectors.dn.chat
  assert.equal(matchAnswer(chat[0].q, chat), chat[0])
  assert.deepEqual(matchAnswer('zzzz qqqq', chat), {})
})

test('curveOf joins two nodes and bows out around a node in between', () => {
  const node = (id, x, y) => ({ id, x, y, ...sizeOf(id) })
  const [a, b, c] = [node('a', 100, 50), node('b', 100, 300), node('c', 100, 170)]
  assert.match(curveOf(a, b, [a, b]).d, /^M100,50 C100,50 100,300 100,300$/)
  assert.match(curveOf(a, b, [a, b, c]).d, /C-10,50 -10,300/)
})
