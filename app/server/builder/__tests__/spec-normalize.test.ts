// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeSpec, keyFromName, camel, canonical, processKeyFromName, MAX_PROCESS_KEY } from '../spec-normalize.ts'
import { MAX_PROCESS_KEY as VALIDATOR_MAX } from '../../workflow/validate.ts'

test('a process key from a long Vietnamese name fits the cap, stays valid and differs per name', () => {
  assert.equal(MAX_PROCESS_KEY, VALIDATOR_MAX)
  const a = processKeyFromName('Đề nghị thuê dịch vụ ngoài')
  const b = processKeyFromName('Đề nghị thuê dịch vụ ngoài trường')
  for (const k of [a, b]) assert.ok(k.length <= MAX_PROCESS_KEY && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(k), k)
  assert.match(a, /^de-nghi-thue(-[a-z0-9]+)?-[a-z0-9]{4}$/)
  assert.notEqual(a, b)
  assert.equal(a, processKeyFromName('Đề nghị thuê dịch vụ ngoài'))
})

const base = (over: Record<string, unknown> = {}) => ({ name: 'Đề nghị', fields: [], approvals: [], lookups: [], ...over })
const field = (over: Record<string, unknown>) => ({ name: 'Mục', type: 'string', required: false, ...over })

test('the module has no import, so web tests can import it through Node', () => {
  assert.doesNotMatch(readFileSync(new URL('../spec-normalize.ts', import.meta.url), 'utf8'), /^\s*import\s/m)
})

test('a key comes from the name: lowercase ASCII with hyphens, never nhap, always within the decision key limit', () => {
  assert.equal(keyFromName('Đề nghị cấp đồ dùng'), 'de-nghi-cap-do-dung')
  assert.equal(keyFromName('  ĐƠN   xin -- nghỉ! '), 'don-xin-nghi')
  assert.equal(keyFromName('2026 Kế hoạch'), 'qt-2026-ke-hoach')
  assert.equal(keyFromName('Nháp'), 'qt-nhap')
  assert.equal(keyFromName('!!!'), '')
  const long = keyFromName(`${'Đề nghị '.repeat(30)}`)
  assert.ok(long.length <= 64 && camel(long).length <= 55 && !long.endsWith('-'), long)
})

test('ids already set stay; the rest are assigned without touching the counters backwards', () => {
  const out = normalizeSpec(base({ nextFieldNo: 5, nextStepNo: 7, fields: [field({ id: 'docType', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] }), field({ id: 'title', required: true }), field({})],
    approvals: [{ id: 'ctsvReview', name: 'A' }, { name: 'B' }], lookups: [{ name: 'sv', view: 'students' }, { view: 'can_bo' }] }))
  assert.deepEqual(out.fields.map((f) => f.id), ['docType', 'title', 'muc5'])
  assert.equal(out.nextFieldNo, 6)
  assert.deepEqual(out.approvals.map((a) => a.id), ['ctsvReview', 'buoc7Review'])
  assert.equal(out.nextStepNo, 8)
  assert.deepEqual(out.lookups.map((l) => l.name), ['sv', 'cb'])
})

test('a counter never falls behind an id in use, so a deleted field cannot be rebound to a new one', () => {
  const out = normalizeSpec(base({ nextFieldNo: 1, fields: [field({ id: 'title', required: true }), field({ id: 'muc9' }), field({})] }))
  assert.equal(out.fields[2].id, 'muc10')
  const later = normalizeSpec({ ...out, fields: out.fields.filter((f) => f.id !== 'muc10').concat(field({}) as typeof out.fields[number]) })
  assert.equal(later.fields.at(-1)!.id, 'muc11')
})

test('title is the first required text field, attachment the single file, and neither is ever note', () => {
  const out = normalizeSpec(base({ fields: [field({ type: 'long', required: true }), field({ required: false }), field({ required: true }), field({ type: 'file' })] }))
  assert.deepEqual(out.fields.map((f) => f.id), ['muc1', 'muc2', 'title', 'attachment'])
  assert.ok(!out.fields.some((f) => f.id === 'note'))
})

// Review Focus 2: the form previews on every step change, so an item has muc<n> before the person ticks "required".
test('an item that already has a generated id becomes title when it is ticked required, and attachment when it becomes a file', () => {
  const first = normalizeSpec(base({ fields: [field({ name: 'Nội dung' }), field({ name: 'Báo giá' })] }))
  assert.deepEqual(first.fields.map((f) => f.id), ['muc1', 'muc2'])
  first.fields[0].required = true
  first.fields[1].type = 'file'
  const second = normalizeSpec(first)
  assert.deepEqual(second.fields.map((f) => f.id), ['title', 'attachment'])
  assert.equal(second.nextFieldNo, 3)
})

test('choices get stable ids from their labels, unique within the item', () => {
  const out = normalizeSpec(base({ fields: [field({ type: 'enum', values: [{ name: 'Văn phòng phẩm' }, { name: 'Văn phòng phẩm' }, { id: 'giu', name: 'Khác' }, { name: '!!!' }] })] }))
  assert.deepEqual(out.fields[0].values!.map((v) => v.id), ['van-phong-pham', 'van-phong-pham-2', 'giu', 'gia-tri-4'])
})

test('a lookup name is letters only, unique, and never a JUEL word', () => {
  const out = normalizeSpec(base({ lookups: [{ view: 'can_bo' }, { view: 'can_bo' }, { view: 'loai_e' }, { view: 'nguon_2' }] }))
  assert.deepEqual(out.lookups.map((l) => l.name), ['cb', 'cba', 'lea', 'n'])
  for (const l of out.lookups) assert.match(l.name, /^[a-z]+$/)
})

test('text is trimmed and NFC, a flag that is off is dropped, key order is canonical', () => {
  const out = normalizeSpec(base({ name: ' Đè ', openToAll: false, lookups: [{ name: 'cb', view: 'can_bo', missingOk: false }], ai: { attachment: false, criteria: [], fields: [], context: [] } }))
  assert.equal(out.name, 'Đè')
  assert.ok(!('openToAll' in out) && !('missingOk' in out.lookups[0]) && !('attachment' in out.ai!))
  assert.deepEqual(Object.keys(out), [...Object.keys(out)].sort())
  assert.equal(JSON.stringify(canonical({ b: 1, a: { d: 1, c: 2 } })), '{"a":{"c":2,"d":1},"b":1}')
})

test('the result does not change on a second run, and any JSON value is accepted without throwing', () => {
  const once = normalizeSpec(base({ fields: [field({ required: true }), field({})], approvals: [{ name: 'A' }] }))
  assert.deepEqual(normalizeSpec(once), once)
  for (const junk of [null, 5, 'x', [], { fields: 'x', approvals: 5, lookups: {} }, { fields: [null, 1], approvals: [null], lookups: [7] }]) {
    assert.equal(typeof normalizeSpec(junk), 'object')
  }
  let deep: unknown[] = []
  for (let i = 0; i < 100000; i++) deep = [deep]
  assert.doesNotThrow(() => normalizeSpec({ fields: deep }))
  assert.equal(Object.getPrototypeOf(normalizeSpec(JSON.parse('{"__proto__":{"x":1}}'))), Object.prototype)
})

test('a set key is kept, so a saved process is not forked by a rename', () => {
  assert.equal(normalizeSpec({ key: 'cu', name: 'Tên mới' }).key, 'cu')
  assert.equal(normalizeSpec({ name: 'Tên mới' }).key, 'ten-moi')
})

// JSON can hold an object whose toString is not a function, so a route may hand any of these to normalizeSpec.
test('normalizeSpec: a non-string id, name or key counts as unset and never throws', () => {
  const hostile = { toString: 1 }
  const spec = normalizeSpec({
    key: hostile,
    name: 'Đề nghị',
    fields: [{ id: hostile, name: 'Nội dung', type: 'string', required: true }, { id: hostile, name: 'Số tiền', type: 'long', required: true },
      { id: 'loai', name: 'Loại', type: 'enum', values: [{ id: hostile, name: 'Một' }, { id: 'b', name: hostile }] }],
    lookups: [{ name: hostile, view: 'can_bo' }, { name: 'x', view: hostile }],
    approvals: [{ id: hostile, name: 'Duyệt' }],
  })
  assert.equal(spec.key, 'de-nghi')
  assert.deepEqual(spec.fields.map((f) => f.id), ['title', 'muc1', 'loai'])
  assert.equal(spec.fields[2].values![0].id, 'mot')
  assert.equal(spec.lookups[0].name, 'cb')
  assert.equal(spec.approvals[0].id, 'buoc1Review')
  assert.equal(normalizeSpec({ name: hostile }).key, '')
  assert.doesNotThrow(() => normalizeSpec({ lookups: [{ view: hostile }] }))
})

test('normalizeSpec: AI always has its two lists, and keeps what is set', () => {
  assert.deepEqual(normalizeSpec({ ai: { criteria: ['a'] } }).ai, { context: [], criteria: ['a'], fields: [] })
  assert.deepEqual(normalizeSpec({ ai: { criteria: ['a'], fields: ['title'], context: 5 } }).ai, { context: 5, criteria: ['a'], fields: ['title'] })
  assert.equal(normalizeSpec({}).ai, undefined)
  assert.equal(normalizeSpec({ ai: 4 }).ai, 4)
})

test('a key from a name is never nhap in camel form, in any case', () => {
  for (const name of ['Nháp', 'Nhà P', 'N hap', 'Nh Ap', 'N H A P']) assert.equal(camel(keyFromName(name)).toLowerCase(), `qt${name.normalize('NFD').replace(/\p{M}/gu, '').replace(/ /g, '').toLowerCase()}`, name)
})

test('generated ids stay what they were, and the same names take long lists quickly', () => {
  const values = normalizeSpec({ fields: [{ type: 'enum', values: [{ name: 'A' }, { name: 'A' }, { id: 'a-3', name: 'x' }, { name: 'A' }, { name: 'A' }, { name: '' }] }] }).fields[0].values
  assert.deepEqual(values!.map((v) => v.id), ['a', 'a-2', 'a-3', 'a-4', 'a-5', 'gia-tri-6'])
  const lookups = normalizeSpec({ lookups: [{ view: 'can_bo' }, { view: 'can_bo' }, { name: 'cbb', view: 'x' }, { view: 'can_bo' }, { view: 'la_ne' }, { view: 'la_ne' }] }).lookups
  assert.deepEqual(lookups.map((l) => l.name), ['cb', 'cba', 'cbb', 'cbc', 'ln', 'lna'])
})
