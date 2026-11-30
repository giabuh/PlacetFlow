// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'

const OV = 'features/canvas/forms/RuleOverview.vue'
const labelOf = (id: string) => (({ muc1: 'Số tiền', muc2: 'Loại', ok: 'Hợp lệ', muc3: 'Mức' } as Record<string, string>)[id] ?? id)
const table = (over?: Record<string, unknown>) => ({
  key: 't1', name: 'Cấp duyệt theo tiền', role: 'value', hit: 'FIRST',
  inputs: [{ var: 'muc1', type: 'number', label: '' }, { var: 'muc2', type: 'string', label: '' }, { var: 'ok', type: 'boolean', label: '' }],
  outputs: [{ name: 'cap', type: 'string', label: 'Cấp duyệt' }],
  rows: [
    { id: 'r1', cells: ['<= 5000000', '== "x"', '== true'], out: ['"Trưởng phòng"'], note: '' },
    { id: 'r2', cells: ['> muc3', '-', '!= false'], out: ['"Giám đốc"'], note: '' },
    { id: 'r3', cells: ['-', 'bằng gì đó', '-'], out: ['3'], note: '' },
    { id: 'r4', cells: ['-', '-', '-'], out: ['"Tổng giám đốc"'], note: '' },
  ],
  ...over,
})
const mount = (t: unknown, extra: Record<string, unknown> = {}) => mountSfc(OV, { spec: null, table: t, labelOf, ...extra })
const all = (n: MountedElement): string => n.text + n.children.map(all).join('')
const rowText = (p: MountedPage, i: number) => p.need(`i-ov-row${i}`).children.filter((c) => c.tag === 'td').map((c) => all(c).trim()).join('|')

test('RuleOverview: number, string, boolean, reference, raw and no-condition cells', async () => {
  const p = await mount(table())
  assert.match(p.text, /Cấp duyệt theo tiền/)
  assert.match(p.text, /Tính ra một giá trị/)
  for (const h of ['Số tiền', 'Loại', 'Hợp lệ', 'Cấp duyệt']) assert.ok(p.text.includes(h), h)
  assert.match(rowText(p, 0), /^1\|≤ 5\.000\.000\|= "x"\|= Đúng\|Trưởng phòng$/)
  assert.match(rowText(p, 1), /^2\|> Mức\|bất kỳ\|≠ Sai\|Giám đốc$/)
  assert.match(rowText(p, 2), /\|bất kỳ\|bằng gì đó\|bất kỳ\|3$/)
})

test('RuleOverview: the last no-condition row of a first-match value table reads "Còn lại"; other tables read "bất kỳ"', async () => {
  const p = await mount(table())
  assert.match(rowText(p, 3), /^4\|Còn lại\|Tổng giám đốc$/)
  const u = await mount(table({ hit: 'UNIQUE' }))
  assert.match(rowText(u, 3), /bất kỳ\|bất kỳ\|bất kỳ/)
  assert.ok(!u.text.includes('Còn lại'))
})

test('RuleOverview: reasons table header, empty table, clickable rows', async () => {
  const r = await mount(table({ role: 'reasons', hit: 'COLLECT', outputs: [{ name: 'reason', type: 'string', label: '' }], rows: [{ id: 'r1', cells: ['> 1', '-', '-'], out: ['"Vượt mức"'], note: '' }] }))
  assert.match(r.text, /Liệt kê lý do/)
  assert.ok(r.text.includes('Lý do') && !r.text.includes('Còn lại'))
  const empty = await mount(table({ rows: [], inputs: [] }))
  assert.match(empty.text, /Chưa có quy tắc nào\./)
  const picks: number[] = []
  const c = await mount(table(), { clickable: true, onPick: (i: number) => picks.push(i) })
  await c.click('i-ov-row2')
  assert.deepEqual(picks, [2])
  const still = await mount(table(), { onPick: (i: number) => picks.push(i) })
  await still.click('i-ov-row1')
  assert.deepEqual(picks, [2])
})

test('RuleOverview: a result reads by its value name when nameOf is given', async () => {
  const p = await mount(table(), { nameOf: (n: string, v: string) => (v === 'Giám đốc' ? 'Ban Giám đốc' : v) })
  assert.match(rowText(p, 1), /Ban Giám đốc$/)
  assert.match(rowText(p, 0), /Trưởng phòng$/)
})

test('RuleOverview: a data-valued result reads by the data label, not the variable id', async () => {
  const t = table({ outputs: [{ name: 'cap', type: 'string', label: 'Cấp duyệt', values: [{ from: 'data', var: 'muc3' }] }],
    rows: [{ id: 'r1', cells: ['-', '-', '-'], out: ['muc3'], note: '' }] })
  const p = await mount(t, { labelOf: (id: string) => (({ muc3: 'Nhóm của người gửi' } as Record<string, string>)[id] ?? id) })
  assert.match(rowText(p, 0), /Nhóm của người gửi$/)
  assert.ok(!rowText(p, 0).includes('muc3'))
})
