// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { HttpError } from '../../errors.ts'
import { DEFAULT_TERMS, t, T, mergeTerms, configFrom, validateConfig } from '../terms.ts'

const ENV = 'Công ty Ánh Dương'
const body = (o: Record<string, unknown>) => ({ orgName: null, terms: {}, printNationalHeader: true, ...o })
const refused = (o: Record<string, unknown>) => assert.throws(() => validateConfig(body(o), ENV), (e: unknown) => (e as HttpError).status === 400, JSON.stringify(o))

test('T capitalizes with the Vietnamese locale; t gives the word for mid-sentence', () => {
  assert.deepEqual(Object.keys(DEFAULT_TERMS), ['hoSo', 'deNghi', 'vanBan', 'quyTrinh', 'nguoiGui', 'nguoiDuyet', 'nguoiNhan', 'donVi', 'phongBan', 'hopViec', 'phieu', 'quay'])
  assert.equal(T(DEFAULT_TERMS, 'donVi'), 'Đơn vị')
  assert.equal(t(DEFAULT_TERMS, 'hoSo'), 'hồ sơ')
  assert.equal(t({ hoSo: 'Phiếu yêu cầu' }, 'hoSo'), 'phiếu yêu cầu', 'typed with a capital')
  assert.equal(t({ hoSo: 'KPI' }, 'hoSo'), 'KPI', 'an acronym stays')
})

test('a hand-edited row cannot break a route: only usable words count', () => {
  const merged = mergeTerms({ hoSo: 5, vanBan: '  ', deNghi: ' phiếu ', khac: 'x', constructor: 'y' })
  assert.deepEqual(merged, { ...DEFAULT_TERMS, deNghi: 'phiếu' })
  for (const junk of [null, undefined, [], 'x', 3]) assert.deepEqual(mergeTerms(junk), { ...DEFAULT_TERMS })
  assert.deepEqual(configFrom(undefined, ENV), { orgName: ENV, phone: '', terms: { ...DEFAULT_TERMS }, printNationalHeader: true })
  assert.equal(configFrom({ ten_to_chuc: '  ' }, ENV).orgName, ENV)
  assert.equal(configFrom({ ten_to_chuc: 'Khác' }, ENV).orgName, 'Khác')
  assert.equal(configFrom({ in_quoc_hieu: false }, ENV).printNationalHeader, false)
})

test('a word: 1 to 40 characters, blank means the default; unknown keys and non-strings are refused', () => {
  assert.deepEqual(validateConfig(body({ terms: { hoSo: '  phiếu  ', vanBan: '   ' } }), ENV).thuat_ngu, { hoSo: 'phiếu' })
  assert.equal(validateConfig(body({ terms: { hoSo: 'ơ'.repeat(40) } }), ENV).thuat_ngu.hoSo!.length, 40)
  for (const terms of [{ hoSo: 'ơ'.repeat(41) }, { khac: 'x' }, JSON.parse('{"__proto__": "x"}'), { hoSo: 5 }, { hoSo: 'a<b' }, { hoSo: 'a>b' }, [], null]) refused({ terms })
})

test('a name: 1 to 100 characters after trimming, none of the characters .env cannot hold', () => {
  assert.equal(validateConfig(body({ orgName: '  Công ty Mới ' }), ENV).ten_to_chuc, 'Công ty Mới')
  assert.equal(validateConfig(body({ orgName: 'ơ'.repeat(100) }), ENV).ten_to_chuc!.length, 100)
  assert.equal(validateConfig(body({ orgName: null }), ENV).ten_to_chuc, null)
  for (const orgName of ['', '   ', 'ơ'.repeat(101), 'a"b', 'a$b', 'a`b', 'a\\b', 5, undefined]) refused({ orgName })
})

test('text pasted decomposed is stored and counted composed; what hides or reorders text is refused', () => {
  assert.equal(validateConfig(body({ orgName: 'Công ty Mới'.normalize('NFD') }), ENV).ten_to_chuc, 'Công ty Mới')
  assert.equal(validateConfig(body({ terms: { hoSo: 'ộ'.normalize('NFD').repeat(40) } }), ENV).thuat_ngu.hoSo, 'ộ'.repeat(40))
  for (const bad of ['a\nb', 'a\tb', 'a\u0007b', 'a‮b', 'a​b', 'a b', 'a\uD800b']) {
    refused({ orgName: bad })
    refused({ terms: { hoSo: bad } })
  }
})

test('saving a word with the name untouched does not pin ORG_NAME, whatever ORG_NAME holds', () => {
  assert.equal(validateConfig(body({ orgName: ENV }), ENV).ten_to_chuc, null)
  assert.equal(validateConfig(body({ orgName: 'A "q" $n' }), 'A "q" $n').ten_to_chuc, null)
})

test('the switch must be a boolean, and the body an object', () => {
  refused({ printNationalHeader: 'false' })
  assert.throws(() => validateConfig(null, ENV), (e: unknown) => (e as HttpError).status === 400)
  assert.equal(validateConfig(body({ printNationalHeader: false }), ENV).in_quoc_hieu, false)
})

test('what looks blank or cannot be read is refused: a name is sealed as a person reads it', () => {
  // Hangul filler, braille blank, a lone combining mark; then a private-use, an unassigned and a default-ignorable character.
  for (const bad of ['ㅤ', '⠀', '́', 'ab', 'a͸b', 'a͏b', 'aㅤb', '...', '&']) {
    refused({ orgName: bad })
    refused({ terms: { hoSo: bad } })
  }
})

test('the telephone is kept as it is written, left alone when it is not sent, and refused when it is not one', () => {
  assert.equal(validateConfig(body({ phone: ' 0236 3.841.000 ' }), ENV).dien_thoai, '0236 3.841.000')
  assert.equal(validateConfig(body({ phone: '' }), ENV).dien_thoai, null)
  assert.ok(!Object.hasOwn(validateConfig(body({}), ENV), 'dien_thoai'))
  for (const bad of ['gọi An', '12', '0901<b>', 5]) refused({ phone: bad })
  assert.equal(configFrom({ dien_thoai: '1900 1234' }, ENV).phone, '1900 1234')
})

test('ordinary names and words still pass', () => {
  for (const good of ['Công ty TNHH Ánh Dương', 'Trường Đại học Mẫu', 'A&B', 'A&B Co.', 'Phòng 3', '123', 'Công ty 📄']) {
    assert.equal(validateConfig(body({ orgName: good }), ENV).ten_to_chuc, good)
    assert.equal(validateConfig(body({ terms: { hoSo: good } }), ENV).thuat_ngu.hoSo, good)
  }
})

test('a name is stored as it prints: runs of white space become one space, and the limit counts that', () => {
  for (const typed of ['A  B', 'A B', 'A  　 B']) assert.equal(validateConfig(body({ orgName: typed }), ENV).ten_to_chuc, 'A B')
  const hundred = `${'ơ'.repeat(50)} ${'ơ'.repeat(49)}`
  assert.equal(validateConfig(body({ orgName: hundred.replace(' ', '    ') }), ENV).ten_to_chuc, hundred)
  assert.equal(validateConfig(body({ orgName: 'A B' }), 'A  B').ten_to_chuc, null, 'ORG_NAME, sent back unchanged, is not pinned')
  assert.equal(validateConfig(body({ orgName: 'A  B' }), 'A  B').ten_to_chuc, null)
})
