// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { PF } from '../content.mts'
import { pickRun, matchAnswer, stepsOf, curveOf, sizeOf, docIdFrom, withSample, enterpriseOnly } from '../logic.ts'

const mau = JSON.parse(readFileSync(new URL('../../../../public/landing/mau.json', import.meta.url), 'utf8'))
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
  assert.equal(pickRun('Nộp đề cương môn học', mau.sectors.truong.runs), 2)
})

test('pickRun drafts nothing for a question or an unrelated sentence', () => {
  const dn = PF.sectors.dn.runs
  assert.equal(pickRun('Mua 5 laptop 80 triệu thì ai duyệt?', dn), -1)
  assert.equal(pickRun('Tạm ứng xong bao lâu phải hoàn', dn), -1)
  assert.equal(pickRun('mua laptop được không', dn), -1)
  assert.equal(pickRun('xin chào', dn), -1)
  assert.equal(pickRun('Mua 2 máy in khoảng 10 triệu', dn), 0)
})

test('stepsOf resolves patched and replaced processes from their base', () => {
  const p = withSample(PF, mau).processes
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
  const node = (id: string, x: number, y: number) => ({ id, x, y, ...sizeOf(id) })
  const [a, b, c] = [node('a', 100, 50), node('b', 100, 300), node('c', 100, 170)]
  assert.match(curveOf(a, b, [a, b]).d, /^M100,50 C100,50 100,300 100,300$/)
  assert.match(curveOf(a, b, [a, b, c]).d, /C-10,50 -10,300/)
})

test('the sample adds the school sector and accounts; the clean content has neither', () => {
  const all = withSample(PF, mau)
  assert.ok(all.sectors.truong.runs.length && all.graph.truong && all.sectors.dn.roles!.length)
  assert.equal(all.sectors.dn.chat.find((c) => c.lock)!.lock, 'tp.mkt')
  assert.match(all.processes['mua-sam'].steps![0].who, /nv\.mkt/)
  const clean = enterpriseOnly(PF)
  assert.equal(clean.sectors.truong, undefined)
  assert.equal(clean.sectors.dn.roles, undefined)
  assert.ok(clean.sectors.dn.chat.every((c) => !c.lock))
})
