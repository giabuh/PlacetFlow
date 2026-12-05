// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONG_KHAI_DEFAULTS, isCongKhai, isPersonal } from '../../../../../server/workflow/cong-khai.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { MAC_DINH, batCongKhai, chuanTienTo, datCaNhan, datCongKhai, datDinhDang, datDinhDanh, datGoiSo, datLuuTru, gioiHan, kieuCaNhanOf, maTuTen, tatCongKhai } from '../model/cong-khai.ts'
import type { CanvasField, CanvasGraph, GraphOp } from '../model/types.ts'

const graph = (name = 'Đăng ký hộ tịch'): CanvasGraph => { const g = newGraph({ managers: [] }); g.process.name = name; return g }
// Applies the ops and insists the result is a graph the server's shape check accepts.
const ap = (g: CanvasGraph, ops: GraphOp[]): CanvasGraph => { const sau = applyOps(g, ops); assert.deepEqual(checkGraphShape(sau).findings, []); return sau }
const F: CanvasField = { id: 'cccd', name: 'Số căn cước công dân', type: 'string', required: true }

test('the service code comes from the name: no accents, no spaces, at most 40 characters', () => {
  assert.equal(maTuTen('Đăng ký hộ tịch'), 'dang-ky-ho-tich')
  assert.equal(maTuTen('  Khám bệnh (BHYT) '), 'kham-benh-bhyt')
  assert.equal(maTuTen(''), 'dich-vu')
  assert.equal(maTuTen('---'), 'dich-vu')
  const dai = maTuTen('Thủ tục cấp lại giấy chứng nhận đăng ký kết hôn cho công dân')
  assert.ok(dai.length <= 40 && !dai.endsWith('-'))
  for (const ten of ['Đăng ký hộ tịch', '', dai, 'A  B']) assert.ok(isCongKhai({ ma: maTuTen(ten), ...MAC_DINH }), ten)
})

test('the defaults are the server\'s', () => {
  const { tienTo, ...con } = MAC_DINH
  assert.equal(tienTo, 'A')
  assert.deepEqual(con, { ...CONG_KHAI_DEFAULTS })
})

test('turning "Công khai" on asks for groups; turning it off leaves no trace', () => {
  const g = graph()
  const on = ap(g, batCongKhai(g))
  assert.deepEqual(on.process.congKhai, { ma: 'dang-ky-ho-tich', ...MAC_DINH })
  assert.deepEqual(on.process.starters, [], 'a public service names who issues on site: never "everyone"')
  const giu = graph(); giu.process.starters = ['kiosk']
  assert.deepEqual(ap(giu, batCongKhai(giu)).process.starters, ['kiosk'])
  const off = ap(on, tatCongKhai(on))
  assert.equal('congKhai' in off.process, false)
  assert.equal(off.process.name, 'Đăng ký hộ tịch')
  assert.deepEqual(ap(on, datCongKhai(on, { tranTuXa: 50 })).process.congKhai, { ma: 'dang-ky-ho-tich', ...MAC_DINH, tranTuXa: 50 })
})

test('retention is a number of days or nothing', () => {
  const g = graph()
  const co = ap(g, datLuuTru(g, 30))
  assert.equal(co.process.luuTru, 30)
  assert.equal('luuTru' in ap(co, datLuuTru(co, null)).process, false)
})

test('a staff block is called by number or not', () => {
  let g = graph()
  const { id, ops } = newBlockOps(g, 'staff', { x: 300, y: 0 })
  g = applyOps(g, ops)
  const node = () => g.nodes.find((n) => n.id === id)!
  g = ap(g, datGoiSo(node(), true))
  assert.equal((node().props as { dispatch?: true }).dispatch, true)
  g = ap(g, datGoiSo(node(), false))
  assert.equal('dispatch' in node().props, false)
})

test('personal data of a field: three kinds, and back to none', () => {
  assert.equal(kieuCaNhanOf(F), '')
  const cccd = datCaNhan(F, 'cccd')
  assert.deepEqual(cccd.personal, { mode: 'hash', kind: 'cccd', identity: true })
  assert.equal(kieuCaNhanOf(cccd), 'cccd')
  const che = datCaNhan(cccd, 'che')
  assert.deepEqual(che.personal, { mode: 'mask' }, 'a masked field never identifies')
  const bam = datDinhDang(datDinhDanh(datCaNhan(F, 'bam'), true), { chars: 'alnum', min: 10, max: 15 })
  assert.deepEqual(bam.personal, { mode: 'hash', identity: true, format: { chars: 'alnum', min: 10, max: 15 } })
  assert.equal(kieuCaNhanOf(bam), 'bam')
  assert.deepEqual(datDinhDang(datDinhDanh(bam, false), null).personal, { mode: 'hash' })
  assert.deepEqual(datCaNhan(bam, 'cccd').personal, { mode: 'hash', kind: 'cccd', identity: true }, 'the citizen identity kind carries its own format')
  for (const f of [cccd, che, bam]) assert.ok(isPersonal(f.personal))
  assert.equal('personal' in datCaNhan(bam, ''), false)
  assert.deepEqual(datCaNhan(bam, ''), F)
})

test('what the author types is brought into range', () => {
  assert.deepEqual(['a', 'ab1', 'xyz', '', '9'].map(chuanTienTo), ['A', 'AB', 'XY', 'A', 'A'])
  assert.deepEqual([gioiHan('50', 0, 5000), gioiHan('-3', 0, 5000), gioiHan('99999', 0, 5000), gioiHan('x', 1, 10), gioiHan('2.6', 1, 10)], [50, 0, 5000, 1, 3])
})
