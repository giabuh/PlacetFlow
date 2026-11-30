// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemTime, sourceQuery, sourceText, type SourceInput } from '../source.ts'

test('sourceQuery encodes values and drops empty keys', () => {
  assert.equal(sourceQuery({ so: 'process.avgHours', quyTrinh: 'mua-sam' }, 30), '/overview/nguon-goc?days=30&so=process.avgHours&quyTrinh=mua-sam')
  assert.equal(sourceQuery({ so: 'quota.used', donVi: 'a b&c', quyTrinh: '' }, 7), '/overview/nguon-goc?days=7&so=quota.used&donVi=a%20b%26c')
})

const base: SourceInput = { unit: 'count', value: 12, period: null, previous: null, ratio: null, limited: false, computedAt: '2026-11-06T03:00:00Z', more: 0, check: null }

test('sourceText formats by unit and leaves absent parts null', () => {
  const t = sourceText(base)
  assert.equal(t.value, '12')
  assert.equal(t.computed, 'Tính lúc 06/11/2026 10:00')
  for (const k of ['period', 'previous', 'ratio', 'limited', 'more', 'check'] as const) assert.equal(t[k], null)
  assert.equal(sourceText({ ...base, unit: 'percent', value: 20.5 }).value, '20,5%')
  assert.equal(sourceText({ ...base, unit: 'hours', value: 20.5 }).value, '20,5 giờ')
  assert.equal(sourceText({ ...base, unit: 'vnd', value: 300 }).value, '300 đ')
  assert.equal(sourceText({ ...base, value: null }).value, '—')
})

test('sourceText period, previous, ratio, limited, more', () => {
  const t = sourceText({ ...base, period: { from: '2026-10-07T00:00:00+07:00', to: '2026-11-06T00:00:00+07:00' }, previous: { value: 9 }, ratio: { counted: 1, of: 4 }, limited: true, more: 10 })
  assert.equal(t.period, 'Kỳ: 07/10/2026 – 06/11/2026')
  assert.equal(t.previous, 'Kỳ trước: 9')
  assert.equal(t.ratio, '1 trên 4')
  assert.equal(t.limited, 'Chỉ tính trên 1000 bản ghi gần nhất của mỗi lần đọc')
  assert.equal(t.more, 'và 10 mục khác')
})

test('sourceText check', () => {
  const q: SourceInput = { ...base, unit: 'vnd', value: 300 }
  assert.equal(sourceText({ ...q, check: { sum: 300, matches: true } }).check, 'Tổng các dòng: 300 đ, khớp với số trên thẻ')
  assert.equal(sourceText({ ...q, check: { sum: 299, matches: false } }).check, 'Tổng các dòng: 299 đ, không khớp với số trên thẻ (300 đ)')
})

test('itemTime shows a date-only value as a date and a timestamp with its clock', () => {
  assert.equal(itemTime('2026-03-01'), '01/03/2026')
  assert.equal(itemTime('2026-11-06T03:00:00Z'), '06/11 10:00')
  assert.equal(itemTime(null), '')
})
