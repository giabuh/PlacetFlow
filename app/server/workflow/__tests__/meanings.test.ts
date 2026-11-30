// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { formatMeanings, parseMeanings, meaningObjectXml, meaningIndex, withMeanings } from '../meanings.ts'
import { dataObjects, parseXml } from '../bpmn.ts'

test('fieldMeanings is "fieldId=meaning, …" in field order, and parses back', () => {
  const value = formatMeanings([{ id: 'title' }, { id: 'soTien', meaning: 'amount' }, { id: 'loaiChi', meaning: 'category' }])
  assert.equal(value, 'soTien=amount, loaiChi=category')
  assert.deepEqual(parseMeanings(value), { soTien: 'amount', loaiChi: 'category' })
  assert.deepEqual(parseMeanings('a=bogus, =unit, b , c=vendor'), { c: 'vendor' }, 'anything else is ignored')
  assert.deepEqual(parseMeanings(undefined), {})
})

test('the data object is escaped and sits after the lookups, else after quanLyNhom', () => {
  assert.match(meaningObjectXml('a=<x>'), /<flowable:value>a=&lt;x&gt;<\/flowable:value>/)
  assert.equal(meaningIndex(['<x id="moTa">', '<x id="quanLyNhom">', '<x id="screeningRule">']), 2)
  assert.equal(meaningIndex(['<x id="quanLyNhom">', '<x id="lookup_1_cb">', '<x id="lookup_2_dm">', '<x id="documentTemplate">']), 3)
})

test('withMeanings adds it to a built BPMN where the canvas writer would, and nothing when empty', () => {
  const xml = readFileSync(new URL('../../../processes/duyet-to-trinh.bpmn20.xml', import.meta.url), 'utf8')
  assert.equal(withMeanings(xml, ''), xml)
  const out = withMeanings(xml, 'soTien=amount')
  assert.equal(dataObjects(parseXml(out)).fieldMeanings, 'soTien=amount')
  assert.match(out, /id="lookup_2_dm"[\s\S]*?<\/dataObject>\n    <dataObject id="fieldMeanings"/)
})
