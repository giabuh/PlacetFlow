// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadWords, findSchoolWords, htmlText, jsonStrings, missingEvidence } from '../school-words.ts'

const list = new URL('../../examples/school-words.txt', import.meta.url)
const skip = existsSync(list) ? false : 'app/examples is absent'
const words = skip ? [] : loadWords(list)

test('the list skips its comments and holds the 24 words of the spec', { skip }, () => {
  assert.equal(words.length, 24)
  assert.ok(!words.some((w) => w.startsWith('#')))
})

test('case-insensitive, composed or decomposed, whole words only', { skip }, () => {
  assert.deepEqual(findSchoolWords('Hồ sơ SINH VIÊN', words), ['SINH VIÊN'])
  assert.deepEqual(findSchoolWords('Tờ trình'.normalize('NFD'), words), ['Tờ trình'])
  assert.deepEqual(findSchoolWords('mở khóa, khoan, khoai, ctsvx', words), [])
  assert.deepEqual(findSchoolWords('{"nhan":"Khoa"}', words), ['Khoa'])
})

test('the organization\'s own name is not a hit, even wrapped on two lines of a paper', { skip }, () => {
  const name = 'TRƯỜNG ĐẠI HỌC Y (BẢN DEMO)'
  assert.deepEqual(findSchoolWords('TRƯỜNG ĐẠI\n  HỌC Y (BẢN DEMO) xong', words, name), [])
  assert.deepEqual(findSchoolWords(`${name} và sinh viên`, words, name), ['sinh viên'])
})

test('no screen source holds a word of the list', { skip }, () => {
  const root = fileURLToPath(new URL('../../web/', import.meta.url))
  const files = [join(root, 'index.html'), join(root, 'verify.html')]
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(vue|ts|mts)$/.test(e.name) && !e.name.endsWith('.test.ts')) files.push(p)
    }
  }
  walk(join(root, 'src'))
  for (const f of files) {
    const text = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
    assert.deepEqual(findSchoolWords(text, words), [], f)
  }
})

test('zero-width characters hide nothing: inside a word, or in place of a space', { skip }, () => {
  assert.deepEqual(findSchoolWords('sinh\u200Bviên', words), ['sinh viên'])
  assert.deepEqual(findSchoolWords('si\u200Bnh viên', words), ['sinh viên'])
  assert.deepEqual(findSchoolWords('mã số\u200B sinh viên', words), ['mã số sinh viên'])
  assert.deepEqual(findSchoolWords('mở khóa\u200B', words), [])
})

test('markup: tags dropped and entities decoded, then the words are found', { skip }, () => {
  assert.deepEqual(findSchoolWords(htmlText('<p>sinh <b>viên</b></p>'), words), ['sinh viên'])
  assert.deepEqual(findSchoolWords(htmlText('hồ sơ sinh&#32;viên'), words), ['sinh viên'])
  assert.deepEqual(findSchoolWords(htmlText('sinh&#8203;viên'), words), ['sinh viên'])
  assert.deepEqual(findSchoolWords(htmlText('sinh&nbsp;viên &amp; khoa&#x20;'), words), ['sinh viên', 'khoa'])
  assert.deepEqual(findSchoolWords(htmlText('<span>tờ</span>&#32;trình'), words), ['tờ trình'])
  assert.equal(htmlText('&lt;b&gt;'), '<b>')
  assert.equal(htmlText('sinh<b></b>viên', ''), 'sinhviên')
})

test('a zero-width entity is nothing once decoded', () => {
  assert.ok(findSchoolWords(htmlText('cán&#8203; bộ'), ['cán bộ']).length >= 1)
  assert.ok(findSchoolWords(htmlText('khoa&#x200B;'), ['khoa']).length >= 1)
})

test('jsonStrings decodes escapes and takes keys and nested values', () => {
  assert.deepEqual(jsonStrings('{"a":"sinh vi\\u00ean","b":["x",{"c":"y"}]}'), ['a', 'sinh viên', 'b', 'x', 'c', 'y'])
  assert.deepEqual(jsonStrings('not json'), [])
  assert.deepEqual(jsonStrings('[]'), [])
})

test('a phrase broken by an escaped newline in a JSON answer is found', { skip }, () => {
  const text = '{"note":"sinh\\nviên"}'
  assert.deepEqual(findSchoolWords(text, words), [])
  assert.deepEqual(jsonStrings(text).flatMap((t) => findSchoolWords(t, words)), ['sinh viên'])
  assert.deepEqual(jsonStrings('{"a":"sinh viên"}').flatMap((t) => findSchoolWords(t, words)), ['sinh viên'])
})

test('the organization name is removed case-sensitively', { skip }, () => {
  assert.deepEqual(findSchoolWords('Khoa Vàng', words, 'Khoa Vàng'), [])
  assert.deepEqual(findSchoolWords('khoa vàng', words, 'Khoa Vàng'), ['khoa'])
})

test('evidence: a scan that read nothing is reported', () => {
  const ok = {
    assets: [{ path: '/assets/a.js', size: 50_000 }, { path: '/assets/b.js', size: 100 }, { path: '/assets/c.css', size: 10 }],
    paperText: 'Công ty\n  A  giấy', orgName: 'Công ty A', scanned: 300_000
  }
  assert.deepEqual(missingEvidence(ok), [])
  assert.equal(missingEvidence({ ...ok, assets: [] }).length, 3)
  assert.equal(missingEvidence({ ...ok, assets: ok.assets.slice(1) }).length, 2)
  assert.deepEqual(missingEvidence({ ...ok, assets: [ok.assets[0], ok.assets[1], { path: '/x.js', size: 1 }] }), ['a crawled .css asset'])
  assert.equal(missingEvidence({ ...ok, paperText: '' }).length, 1)
  assert.equal(missingEvidence({ ...ok, paperText: 'công ty a' }).length, 1)
  assert.equal(missingEvidence({ ...ok, orgName: '' }).length, 1)
  assert.equal(missingEvidence({ ...ok, scanned: 10 }).length, 1)
})
