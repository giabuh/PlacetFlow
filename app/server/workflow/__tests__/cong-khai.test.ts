// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { congKhaiOf, hangChoOf, personalOf, luuTruOf, switchProblems, bienSinhRa } from '../cong-khai.ts'
import type { SwitchInput } from '../cong-khai.ts'

const CK = { ma: 'ho-tich', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }

test('congKhaiOf reads a valid declaration and answers null for an absent or broken one', () => {
  assert.deepEqual(congKhaiOf({ congKhai: JSON.stringify(CK) }), CK)
  assert.equal(congKhaiOf({}), null)
  assert.equal(congKhaiOf({ congKhai: '{' }), null)
  for (const bad of [{ ma: 'Ho Tich' }, { ma: '' }, { tienTo: 'abc' }, { tienTo: 'a' }, { gioMo: '25:00' }, { gioMo: '18:00' }, { tranTuXa: -1 }, { tranTuXa: 1.5 }, { xenKe: 0 }]) {
    assert.equal(congKhaiOf({ congKhai: JSON.stringify({ ...CK, ...bad }) }), null, JSON.stringify(bad))
  }
})

test('hangChoOf reads step groups and group variables', () => {
  const m = { quay: { groups: ['quay-ho-tich'] }, kham: { from: 'phong' } }
  assert.deepEqual(hangChoOf({ hangCho: JSON.stringify(m) }), m)
  assert.deepEqual(hangChoOf({}), {})
  assert.deepEqual(hangChoOf({ hangCho: JSON.stringify({ quay: { groups: [] } }) }), {})
  assert.deepEqual(hangChoOf({ hangCho: '[]' }), {})
})

test('personalOf reads field settings and drops an unreadable declaration whole', () => {
  const m = { cccd: { mode: 'hash', kind: 'cccd', identity: true }, hoTen: { mode: 'mask' }, bhyt: { mode: 'hash', format: { chars: 'alnum', min: 15, max: 15 }, extract: [{ id: 'nhomBhyt', from: 1, to: 2, type: 'string' }] } }
  assert.deepEqual(personalOf({ caNhan: JSON.stringify(m) }), m)
  assert.deepEqual(personalOf({}), {})
  assert.deepEqual(personalOf({ caNhan: JSON.stringify({ x: { mode: 'plain' } }) }), {})
  assert.deepEqual(personalOf({ caNhan: JSON.stringify({ x: { mode: 'hash', format: { chars: 'regex', min: 1, max: 2 } } }) }), {})
  assert.deepEqual(personalOf({ caNhan: JSON.stringify({ x: { mode: 'hash', extract: [{ id: 'a b', from: 1, to: 2, type: 'string' }] } }) }), {})
})

test('luuTruOf reads a whole number of days from 1 to 3650', () => {
  assert.equal(luuTruOf({ luuTru: '30' }), 30)
  for (const bad of ['0', '-1', '3651', '1.5', 'abc', '']) assert.equal(luuTruOf({ luuTru: bad }), null, bad)
  assert.equal(luuTruOf({}), null)
})

const ok = (): SwitchInput => ({
  congKhai: CK, hangCho: { quay1: { groups: ['quay-ho-tich'] } }, luuTru: 30,
  caNhan: { cccd: { mode: 'hash', kind: 'cccd', identity: true }, hoTen: { mode: 'mask' } },
  starters: ['kiosk'], dispatched: ['quay1'], blocks: [], otherFieldIds: [],
  startFields: [{ id: 'cccd', type: 'string', hint: '12 số trên thẻ căn cước' }, { id: 'hoTen', type: 'string', hint: 'Họ và tên' }],
})
const codes = (i: SwitchInput, severity = 'error') => switchProblems(i).filter((p) => p.severity === severity).map((p) => p.code)

test('a complete public process has no problem, and a process with no switch has none either', () => {
  assert.deepEqual(switchProblems(ok()), [])
  assert.deepEqual(switchProblems({ congKhai: undefined, hangCho: undefined, caNhan: undefined, luuTru: undefined, starters: null, dispatched: [], blocks: ['approval', 'revise'], otherFieldIds: ['soPhieu'], startFields: [{ id: 'title', type: 'string' }, { id: 'uuTien', type: 'long' }, { id: 'x_bam', type: 'string' }] }), [], 'no switch, no new rule: not even the reserved names')
})

test('public needs a starter group, a dispatched step, one identity field, simple fields and no revise step', () => {
  assert.deepEqual(codes({ ...ok(), starters: null }), ['cong-khai-nhom'])
  assert.deepEqual(codes({ ...ok(), starters: [] }), ['cong-khai-nhom'])
  assert.deepEqual(codes({ ...ok(), dispatched: [], hangCho: undefined }), ['cong-khai-goi-so'])
  assert.deepEqual(codes({ ...ok(), caNhan: { hoTen: { mode: 'mask' } } }), ['cong-khai-dinh-danh'])
  assert.deepEqual(codes({ ...ok(), blocks: ['revise'], luuTru: undefined }), ['ca-nhan-bo-sung', 'cong-khai-bo-sung'])
  assert.deepEqual(codes({ ...ok(), startFields: [...ok().startFields, { id: 'tep', type: 'file', hint: 'x' }] }), ['cong-khai-kieu-muc'])
  assert.deepEqual(codes({ ...ok(), startFields: [...ok().startFields, { id: 'ngayHen', type: 'date', hint: 'x' }] }), [])
  assert.deepEqual(codes({ ...ok(), congKhai: { ...CK, ma: 'Ho Tich' } }), ['cong-khai-doc'])
})

test('public warns about a long form and a field without a hint', () => {
  const many = { ...ok(), startFields: [...ok().startFields, ...['a', 'b', 'c'].map((id) => ({ id, type: 'string', hint: 'x' }))] }
  assert.deepEqual(codes(many, 'warning'), ['cong-khai-nhieu-muc'])
  assert.deepEqual(codes({ ...ok(), startFields: [{ id: 'cccd', type: 'string' }, ok().startFields[1]] }, 'warning'), ['cong-khai-thieu-goi-y'])
})

test('personal settings: start string fields only, identity needs hash, extracts are bounded, names do not collide', () => {
  assert.deepEqual(codes({ ...ok(), caNhan: { ...(ok().caNhan as object), khac: { mode: 'mask' } } }), ['ca-nhan-truong'])
  assert.deepEqual(codes({ ...ok(), startFields: [{ id: 'cccd', type: 'long', hint: 'x' }, ok().startFields[1]] }), ['ca-nhan-kieu'])
  assert.deepEqual(codes({ ...ok(), caNhan: { cccd: { mode: 'hash', kind: 'cccd', identity: true }, hoTen: { mode: 'mask', identity: true } } }), ['ca-nhan-dinh-danh', 'ca-nhan-nhieu-dinh-danh', 'cong-khai-dinh-danh'])
  assert.deepEqual(codes({ ...ok(), caNhan: { cccd: { mode: 'hash', kind: 'cccd', identity: true, format: { chars: 'digits', min: 12, max: 12 } }, hoTen: { mode: 'mask' } } }), ['ca-nhan-cccd'])
  const bhyt = (extract: unknown[], format: unknown = { chars: 'alnum', min: 15, max: 15 }) => ({ ...ok(), startFields: [...ok().startFields, { id: 'bhyt', type: 'string', hint: 'x' }], caNhan: { ...(ok().caNhan as object), bhyt: { mode: 'hash', ...(format ? { format } : {}), extract } } })
  assert.deepEqual(codes(bhyt([{ id: 'nhomBhyt', from: 1, to: 2, type: 'string' }])), [])
  assert.deepEqual(codes(bhyt([{ id: 'a', from: 1, to: 7, type: 'string' }])), ['ca-nhan-trich-dai'])
  assert.deepEqual(codes(bhyt([{ id: 'a', from: 15, to: 16, type: 'string' }])), ['ca-nhan-trich-ngoai'])
  assert.deepEqual(codes(bhyt([{ id: 'a', from: 1, to: 2, type: 'string' }], null)), ['ca-nhan-trich-dinh-dang'])
  assert.deepEqual(codes(bhyt([{ id: 'hoTen', from: 1, to: 2, type: 'string' }])), ['ca-nhan-trung-ten'])
  assert.deepEqual(codes({ ...ok(), otherFieldIds: ['cccd_tuoi'] }), ['ca-nhan-trung-ten'])
  assert.deepEqual(codes({ ...ok(), startFields: [...ok().startFields, { id: 'uuTien', type: 'long', hint: 'x' }] }), ['ten-danh-rieng'])
  assert.deepEqual(codes({ ...ok(), caNhan: { x: { mode: 'plain' } } }), ['ca-nhan-doc', 'cong-khai-dinh-danh'])
})

test('dispatch declarations must match the marked steps', () => {
  assert.deepEqual(codes({ ...ok(), hangCho: { quay1: { groups: ['a'] }, khac: { groups: ['b'] } } }), ['hang-cho-lech'])
  assert.deepEqual(codes({ ...ok(), hangCho: [] }), ['hang-cho-doc'])
})

test('retention allows only blocks that keep nothing outside the case', () => {
  for (const b of ['approval', 'revise', 'issue', 'write', 'screening', 'passkey']) assert.ok(codes({ ...ok(), blocks: [b] }).includes('luu-tru-khoi'), b)
  assert.deepEqual(codes({ ...ok(), blocks: ['approval'], luuTru: undefined }), [])
  assert.deepEqual(codes({ ...ok(), luuTru: 0 }), ['luu-tru-doc'])
})

test('bienSinhRa lists what the intake derives and the BFF sets', () => {
  const m = { cccd: { mode: 'hash', kind: 'cccd', identity: true }, hoTen: { mode: 'mask' }, bhyt: { mode: 'hash', format: { chars: 'alnum', min: 15, max: 15 }, extract: [{ id: 'nhomBhyt', from: 1, to: 2, type: 'string' }] } } as const
  assert.deepEqual(bienSinhRa(m as never, true).map((v) => v.name), ['cccd_bam', 'cccd_namSinh', 'cccd_tuoi', 'cccd_gioiTinh', 'bhyt_bam', 'nhomBhyt', 'uuTien'])
  assert.deepEqual(bienSinhRa({ hoTen: { mode: 'mask' } }, false), [])
})

test('hangChoOf reads the lines a group variable can lead to, and drops a declaration whose list is not a list of groups', () => {
  const m = { kham: { from: 'phong', among: ['phong-kham-ngoai', 'phong-kham-noi'] }, quay: { groups: ['quay-ho-tich'] } }
  assert.deepEqual(hangChoOf({ hangCho: JSON.stringify(m) }), m)
  for (const bad of [{ from: 'phong', among: [] }, { from: 'phong', among: ['Phòng 1'] }, { from: 'phong', among: 'phong-kham-noi' }, { groups: ['quay'], among: ['quay-2'] }]) {
    assert.deepEqual(hangChoOf({ hangCho: JSON.stringify({ kham: bad }) }), {}, JSON.stringify(bad))
  }
})
