// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { validatePackage } from '../workflow/validate.ts'
import { BASE_SOURCES } from '../../test/support/test-sources.ts'
import { loadWords, findSchoolWords } from '../../eval/school-words.ts'

// The neutral example for organizations other than a school (app/examples/, never auto-deployed).
// Skipped when the folder is absent, so a build context without it still passes.
const dir = new URL('../../examples/de-nghi-chung/', import.meta.url)
const present = existsSync(dir)
const skip = present ? false : 'app/examples/de-nghi-chung is absent'
const names = present ? readdirSync(dir) : []
const WORDS = present ? loadWords(new URL('../../examples/school-words.txt', import.meta.url)) : []

test('the example process passes the validator like the bundled ones', { skip }, () => {
  const xml = readFileSync(new URL('de-nghi-chung.bpmn20.xml', dir), 'utf8')
  const dmns = names.filter((f) => f.startsWith('de-nghi-chung.') && f.endsWith('.dmn')).map((f) => readFileSync(new URL(f, dir), 'utf8'))
  assert.ok(dmns.length >= 1)
  assert.equal(validatePackage({ bpmn: xml, dmns }, BASE_SOURCES).key, 'de-nghi-chung')
})

test('the example mentions nothing of a school', { skip }, () => {
  const files = names.filter((f) => /\.(bpmn20\.xml|dmn|csv)$/.test(f))
  assert.ok(files.length >= 5)
  for (const f of files) assert.deepEqual(findSchoolWords(readFileSync(new URL(f, dir), 'utf8'), WORDS), [], f)
})

test('the example CSV headers match the import views', { skip }, () => {
  const header = (f) => readFileSync(new URL(f, dir), 'utf8').split('\n')[0]
  assert.equal(header('don-vi.csv'), 'ma_dv,ten,nhom_truong')
  assert.equal(header('can-bo.csv'), 'ma_cb,ho_ten,don_vi,bo_mon,chuc_vu')
  assert.equal(header('vai-tro.csv'), 'ma,ten,phong_ban')
})

test('the example specs use no word of the school list', { skip }, () => {
  const words = loadWords(new URL('../../examples/school-words.txt', import.meta.url))
  for (const f of readdirSync(new URL('../../examples/specs/', import.meta.url))) {
    assert.deepEqual(findSchoolWords(readFileSync(new URL(`../../examples/specs/${f}`, import.meta.url), 'utf8'), words), [], f)
  }
})
