// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadWords, findSchoolWords } from './school-words.js'

const list = new URL('../examples/school-words.txt', import.meta.url)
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
  const root = fileURLToPath(new URL('../web/', import.meta.url))
  const files = [join(root, 'index.html'), join(root, 'verify.html')]
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(vue|js)$/.test(e.name) && !e.name.endsWith('.test.js')) files.push(p)
    }
  }
  walk(join(root, 'src'))
  for (const f of files) {
    const text = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
    assert.deepEqual(findSchoolWords(text, words), [], f)
  }
})
