// SPDX-License-Identifier: Apache-2.0
// Which requests reach a higher level, as the bundled processes say it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../workflow/bpmn.ts'
import { reasonWithLimit, whenAsked } from '../levels.ts'

const XML = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8')
const doc = parseXml(XML)

test('the higher level is asked when the request is above what the head decides, or above what is left', () => {
  assert.equal(whenAsked(doc, 'bgdReview', { dm_nguong_truong_phong: 50_000_000, dm_con_lai: 1 }), 'khi vượt phần ngân sách còn lại của đơn vị hoặc vượt ngưỡng Trưởng phòng được duyệt (50.000.000 đ)')
  assert.equal(whenAsked(doc, 'bgdReview', {}), 'khi vượt phần ngân sách còn lại của đơn vị hoặc vượt ngưỡng Trưởng phòng được duyệt')
  assert.equal(whenAsked(doc, 'tpReview', {}), undefined)
})

test('a process without a spec, or with one that cannot be read, says nothing more', () => {
  for (const spec of ['', '{', '{}']) {
    const other = parseXml(XML.replace(/(<placetflow:spec>)[\s\S]*?(<\/placetflow:spec>)/, `$1${spec}$2`))
    assert.equal(whenAsked(other, 'bgdReview', {}), undefined)
    assert.equal(reasonWithLimit(other, 'Vượt ngưỡng', { dm_nguong_truong_phong: 5 }), 'Vượt ngưỡng')
  }
})
