// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The landing's bundled sources must hold no school word (a clean deployment serves them to companies); the school sample lives in mau.json.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findSchoolWords, loadWords } from '../../../../../eval/school-words.ts'

const WORDS = loadWords(new URL('../../../../../examples/school-words.txt', import.meta.url))
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

for (const name of ['landing.html', 'landing.css', 'content.mts', 'logic.ts', 'landing.ts']) {
  test(`${name} holds no school word`, () => {
    assert.deepEqual([...new Set(findSchoolWords(read(name), WORDS, ''))], [])
  })
}

test('mau.json parses and keeps the school sector', () => {
  const mau = JSON.parse(readFileSync(new URL('../../../../public/landing/mau.json', import.meta.url), 'utf8'))
  assert.ok(mau.sectors.truong.runs.length > 0)
  assert.ok(findSchoolWords(JSON.stringify(mau), WORDS, '').length > 0)
})
