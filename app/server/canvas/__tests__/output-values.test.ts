// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { slugCode, sameName, cellOf, valueOfCell, valueLabel, branchChoices, approverEligible, choicesFromCells, usage, hasCatchAll } from '../output-values.ts'
import type { OutputValue, OutputLike } from '../output-values.ts'

const o = { name: 'capDuyet', type: 'string', label: 'Cấp duyệt', values: [
  { from: 'group', code: 'ban-giam-doc', label: 'BGĐ' }, { from: 'data', var: 'cb_nhom_truong_don_vi', label: 'Trưởng đơn vị' }] as OutputValue[] }
const table = (rows: [string, string][], out: OutputLike & { values: OutputValue[] } = o, role = 'value') => ({ role, hit: 'FIRST', inputs: [{ var: 'x' }], outputs: [out], rows: rows.map(([c, v]) => ({ cells: [c], out: [v] })) })

test('slugCode / sameName', () => {
  assert.equal(slugCode('Trưởng đơn vị của người gửi', []), 'truong-don-vi-cua-nguoi-gui')
  assert.equal(slugCode('Gấp', ['gap']), 'gap-2')
  assert.equal(slugCode('Gấp', ['gap', 'gap-2']), 'gap-3')
  assert.equal(slugCode('  ', []), 'gia-tri')
  assert.ok(slugCode('a'.repeat(100), []).length <= 64)
  assert.ok(sameName('ban giam doc', 'Ban Giám đốc'))
})

test('cells and labels', () => {
  assert.equal(cellOf(o.values![0]), '"ban-giam-doc"')
  assert.equal(cellOf(o.values![1]), 'cb_nhom_truong_don_vi')
  assert.equal(cellOf({ from: 'custom', code: 2 }), '2')
  assert.equal(cellOf({ from: 'custom', code: true }), 'true')
  assert.equal(valueOfCell(o, 'cb_nhom_truong_don_vi'), o.values![1])
  assert.equal(valueOfCell(o, '""'), null)
  assert.equal(valueOfCell(o, '"zzz"'), null)
  assert.equal(valueLabel(o.values![0], [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]), 'Ban Giám đốc')
  assert.equal(valueLabel(o.values![0], null), 'BGĐ')
  assert.deepEqual(branchChoices(o, null), [{ value: 'ban-giam-doc', label: 'BGĐ' }])
})

test('approverEligible', () => {
  const t = table([['> 1', '"ban-giam-doc"'], ['-', '"ban-giam-doc"']])
  assert.equal(approverEligible(t, t.outputs[0]), true)
  const t2 = table([['> 1', '"ban-giam-doc"']])
  assert.equal(approverEligible(t2, t2.outputs[0]), false)
  const custom = { ...o, values: [{ from: 'custom', code: 'a', label: 'A' }] as OutputValue[] }
  assert.equal(approverEligible(table([['-', '"a"']], custom), custom), false)
  assert.equal(approverEligible(table([['-', '"ban-giam-doc"']], o, 'reasons'), o), false)
  const uniq = { ...t, hit: 'UNIQUE' }
  assert.equal(approverEligible(uniq, uniq.outputs[0]), false)
  assert.equal(approverEligible({ ...uniq, hit: 'FIRST' }, uniq.outputs[0]), true)
  const one = { ...table([['-', '"ban-giam-doc"']]), hit: 'UNIQUE' }
  assert.equal(approverEligible(one, o), true)
  assert.equal(hasCatchAll({ inputs: [], rows: [{ cells: [], out: [] }] } as { inputs: unknown[]; rows: { cells: string[]; out: string[] }[] }), true)
})

test('choicesFromCells values', () => {
  const t = table([['a', '"ban-giam-doc"'], ['b', '"truong-phong"'], ['c', '""'], ['d', '"ban-giam-doc"']])
  assert.deepEqual(choicesFromCells(t, 0, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]).values, [
    { from: 'group', code: 'ban-giam-doc', label: '' }, { from: 'custom', code: 'truong-phong', label: 'truong-phong' }])
  assert.equal(choicesFromCells(table([['a', '"Ban GD"']]), 0, []).values[0].code, 'ban-gd')
})

test('choicesFromCells reads a role name as the group, a partial name stays custom', () => {
  const t = (x: string) => ({ rows: [{ out: [`"${x}"`] }] })
  assert.deepEqual(choicesFromCells(t('Ban Giám đốc'), 0, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]).values, [{ from: 'group', code: 'ban-giam-doc', label: '' }])
  const v = choicesFromCells(t('Hành chính'), 0, [{ ma: 'hanh-chinh', ten: 'Phòng Hành chính' }]).values[0]
  assert.equal(v.from, 'custom')
  assert.notEqual(v.code, 'hanh-chinh')
})

test('usage', () => {
  const t = table([['a', '"ban-giam-doc"'], ['b', '"ban-giam-doc"'], ['c', 'cb_nhom_truong_don_vi']])
  const graph = { nodes: [{ kind: 'branch', props: { rows: [{ when: [
    { var: 'capDuyet', op: '==', value: 'ban-giam-doc' }, { var: 'capDuyet', op: '<', value: 'ban-giam-doc' }, { var: 'other', op: '==', value: 'ban-giam-doc' }] }] } }] }
  const u = usage(graph, t, t.outputs[0])
  assert.equal(u.get('ban-giam-doc'), 3)
  assert.equal(u.get('data:cb_nhom_truong_don_vi'), 1)
})

test('choicesFromCells maps old cell text to the matching cell', () => {
  const t = table([['-', '"Trưởng phòng"'], ['-', '"ban-giam-doc"']].map(([c, v]): [string, string] => [c, v]))
  const { values, cellMap } = choicesFromCells(t, 0, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }])
  assert.deepEqual(values.map((v) => v.code), ['truong-phong', 'ban-giam-doc'])
  assert.deepEqual([...cellMap], [['"Trưởng phòng"', '"truong-phong"'], ['"ban-giam-doc"', '"ban-giam-doc"']])
})

test('F2/F12: choicesFromCells keeps every code unique, in either order', () => {
  const t = (...texts: string[]) => ({ rows: texts.map((x) => ({ out: [`"${x}"`] })) })
  for (const order of [['Trưởng phòng', 'truong-phong'], ['truong-phong', 'Trưởng phòng'], ['A', 'a'], ['a', 'A']]) {
    const { values, cellMap } = choicesFromCells(t(...order), 0, [])
    assert.equal(new Set(values.map((v) => v.code)).size, 2)
    assert.equal(new Set(order.map((x) => cellMap.get(`"${x}"`))).size, 2)
  }
  const r = choicesFromCells(t('Ban Giám đốc', 'ban-giam-doc'), 0, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }])
  assert.deepEqual(r.values.map((v: OutputValue) => [v.from, v.code]), [['group', 'ban-giam-doc']])
  assert.equal(r.cellMap.get('"Ban Giám đốc"'), '"ban-giam-doc"')
})

test('F10: an unlabelled boolean value reads Có / Không', () => {
  assert.equal(valueLabel({ from: 'custom', code: true, label: '' }, null), 'Có')
  assert.equal(valueLabel({ from: 'custom', code: false, label: '' }, null), 'Không')
})
