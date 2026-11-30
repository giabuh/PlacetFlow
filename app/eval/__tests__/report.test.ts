// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeCase, applyOverrides, summarize } from '../report.ts'
import type { ScreeningResultRow } from '../report.ts'

test('an old case keeps its meaning', () => {
  const c = normalizeCase({ id: 'a', group: 'rule', studentId: '228', docType: 'xe-buyt', title: 'T', note: 'N', expected: 'hop-le' })
  assert.equal(c.process, 'xac-nhan-sinh-vien')
  assert.equal(c.initiator, '228')
  assert.deepEqual(c.values, { docType: 'xe-buyt', title: 'T', note: 'N' })
})

test('a new case is left as written', () => {
  const raw = { id: 'b', process: 'duyet-to-trinh', initiator: 'nv.qtvt', values: { title: 'T' }, expected: 'hop-le' }
  assert.deepEqual(normalizeCase(raw), raw)
})

test('every committed case normalizes to something runnable', () => {
  for (const file of ['screening-cases', 'screening-holdout', 'screening-doanh-nghiep']) {
    const cases = JSON.parse(readFileSync(new URL(`../${file}.json`, import.meta.url), 'utf8'))
    const ids = new Set()
    for (const raw of cases) {
      const c = normalizeCase(raw)
      assert.ok(c.process && c.initiator && c.values && c.expected, raw.id)
      assert.ok(!ids.has(c.id), `duplicate ${c.id}`)
      ids.add(c.id)
    }
  }
})

test('overrides replace looked-up values and refuse names that do not exist', () => {
  const looked = [{ name: 'dm_found', type: 'boolean', value: true }, { name: 'dm_con_lai', type: 'long', value: 5 }]
  assert.deepEqual(applyOverrides(looked, { dm_con_lai: 9 }), [{ name: 'dm_found', type: 'boolean', value: true }, { name: 'dm_con_lai', type: 'long', value: 9 }])
  assert.deepEqual(applyOverrides(looked, undefined), looked)
  assert.throws(() => applyOverrides(looked, { dm_conlai: 9 }), /dm_conlai/)
})

const row = (o: Partial<ScreeningResultRow>): ScreeningResultRow => ({ id: 'x', group: 'g', process: 'p', expected: 'hop-le', actual: 'hop-le', ok: true, review: '', seconds: 1, usedLlm: true, ...o })

test('the summary reports overall and per domain, with precision and recall on what the rule let through', () => {
  const s = summarize([
    row({ process: 'a', group: 'a-1', expected: 'can-luu-y', actual: 'can-luu-y', nhom: 1, review: 'Cần lưu ý: Nhóm 1: thiếu mục tiêu' }),
    row({ process: 'a', group: 'a-2', expected: 'can-luu-y', actual: 'can-luu-y', nhom: 2, review: 'Cần lưu ý: nhóm 1: lý do khác' }),
    row({ process: 'a', group: 'a-3', expected: 'can-luu-y', actual: 'hop-le', ok: false, nhom: 3 }),
    row({ process: 'a', group: 'normal', expected: 'hop-le', actual: 'can-luu-y', ok: false, review: 'Cần lưu ý: không nêu nhóm' }),
    row({ process: 'b', group: 'rule', expected: 'khong-du-dieu-kien', actual: 'khong-du-dieu-kien', usedLlm: false, seconds: 3 }),
  ], { date: '2026-11-01', model: 'm', aiErrors: 0 })
  assert.equal(s.cases, 5)
  assert.equal(s.verdictAccuracy, 60)
  assert.equal(s.model, 'm')
  assert.equal(s.llmCases, 4)
  assert.equal(s.misses.length, 2)
  assert.deepEqual(s.domains.a.ai, { notedCases: 4, precision: 66.7, recall: 66.7, truePositives: 2, flagged: 3, positives: 3 })
  assert.deepEqual(s.domains.a.groupMatch, { flagged: 2, matched: 1, unnamed: 0 })
  assert.equal(s.domains.a.groups['a-3'].accuracy, 0)
  assert.equal(s.domains.b.verdictAccuracy, 100)
  assert.equal(s.domains.b.ai.precision, null)
})
