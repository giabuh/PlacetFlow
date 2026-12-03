// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soTien: unknown, cachDocLinh = 'linh') => handle({ config: { cachDocLinh }, inputs: { soTien } })
const say = (n: number, m?: string) => run(n, m).writes.bangChu

test('ví dụ trong yêu cầu', () => {
  assert.equal(say(1200000), 'Một triệu hai trăm nghìn đồng')
  assert.equal(say(105), 'Một trăm linh năm đồng')
  assert.equal(say(21), 'Hai mươi mốt đồng')
  assert.equal(say(15), 'Mười lăm đồng')
  assert.equal(say(25), 'Hai mươi lăm đồng')
  assert.equal(say(1000000000), 'Một tỷ đồng')
  assert.equal(say(0), 'Không đồng')
})
test('linh hay lẻ', () => { assert.equal(say(105, 'le'), 'Một trăm lẻ năm đồng'); assert.equal(say(1000005, 'le'), 'Một triệu không trăm lẻ năm đồng') })
test('hàng chục và đơn vị', () => {
  assert.equal(say(11), 'Mười một đồng')
  assert.equal(say(5), 'Năm đồng')
  assert.equal(say(91), 'Chín mươi mốt đồng')
  assert.equal(say(110), 'Một trăm mười đồng')
  assert.equal(say(101), 'Một trăm linh một đồng')
})
test('nhóm giữa bằng 0', () => {
  assert.equal(say(1000), 'Một nghìn đồng')
  assert.equal(say(1010), 'Một nghìn không trăm mười đồng')
  assert.equal(say(1000005), 'Một triệu không trăm linh năm đồng')
  assert.equal(say(2000000), 'Hai triệu đồng')
  assert.equal(say(1001000000000), 'Một nghìn không trăm linh một tỷ đồng')
  assert.equal(say(1000000000005), 'Một nghìn tỷ không trăm linh năm đồng')
})
test('số lớn nhất', () => assert.equal(say(999999999999999), 'Chín trăm chín mươi chín nghìn chín trăm chín mươi chín tỷ chín trăm chín mươi chín triệu chín trăm chín mươi chín nghìn chín trăm chín mươi chín đồng'))
test('không hợp lệ', () => {
  for (const v of [-1, 1e15, 1.5, null, 'abc', undefined]) assert.deepEqual(run(v), { port: 'khongHopLe', writes: { bangChu: '' } })
  assert.equal(run(5, 'x').port, 'khongHopLe')
})
