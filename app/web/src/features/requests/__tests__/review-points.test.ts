// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { impact } from '../../../../dev/fixtures.ts'
import { ruleVerdict } from '../../../ui/status.ts'
import { reviewOf, sendBack, type ReviewInput } from '../review-points.ts'

const nothing: ReviewInput = { rule: null, impact: null, ai: null }
const good = ruleVerdict({ ok: true }), bad = ruleVerdict({ ok: false, reasons: ['Vượt định mức', 'Thiếu báo giá'] })
const fine = { verdict: 'hop-le', review: 'Không thấy vấn đề.', by: 'ai' as const }

test('a failed rule leads, whatever the assistant found', () => {
  const r = reviewOf({ ...nothing, rule: bad, ai: fine, impact: { ...impact('task-tp1'), goiY: { ...impact('task-tp1').goiY, muc: 'ok', ketLuan: 'Đủ điều kiện duyệt ngay' } } as ReviewInput['impact'] })
  assert.deepEqual([r.conclusion!.tone, r.conclusion!.text], ['bad', 'Không đạt quy tắc của quy trình'])
  assert.deepEqual(r.points.slice(0, 2).map((p) => [p.text, p.source]), [['Vượt định mức', 'Quy tắc'], ['Thiếu báo giá', 'Quy tắc']])
  assert.equal(sendBack(bad, null), true)
  assert.equal(sendBack(good, null), false)
})

test('points stand worst first, each with where it comes from; what weighs nothing is left for the details', () => {
  const base = impact('task-tp2') as NonNullable<ReviewInput['impact']>
  const r = reviewOf({ ...nothing, rule: good, impact: base, ai: { verdict: 'can-luu-y', review: 'Báo giá đã cũ.', by: 'ai' }, changes: [{ name: 'Số tiền' }] })
  const weight = { bad: 0, wait: 1, neutral: 2 }
  assert.deepEqual(r.points.map((p) => weight[p.tone]), r.points.map((p) => weight[p.tone]).sort())
  assert.ok(r.points.every((p) => p.source && p.text))
  assert.equal(r.points.at(-1)!.id, 'da-bo-sung')
  assert.match(r.points.find((p) => p.id === 'chuoi-budget.usage')!.text, /dùng từ .+ lên .+ trên .+ \(\d+%\)\.$/)
  assert.equal(r.points.filter((p) => p.id === 'chuoi-budget.usage').length, 1)
  assert.ok(r.rest.every((f) => !f.level || f.level === 'thap'))
  assert.equal(r.points.length + r.rest.length >= base.factors.length, true, 'no factor is lost')
})

test('a clean case says so once; one that nobody checked does not claim to be clean', () => {
  const clean = reviewOf({ ...nothing, rule: good, ai: fine })
  assert.deepEqual([clean.conclusion!.tone, clean.points], ['good', []])
  assert.deepEqual(clean.checked.map((c) => c.text), ['Quy tắc: Đạt', 'Trợ lý AI: Không thấy vấn đề'])
  assert.equal(reviewOf({ ...nothing, rule: ruleVerdict({ ok: false, reasons: [] }) }).conclusion!.tone, 'neutral')
  assert.equal(reviewOf(nothing).conclusion, null)
})

test('the word of the sender with a supplement stands among the points', () => {
  assert.equal(reviewOf({ ...nothing, rule: good, reply: 'Em đã nộp bản giấy' }).points[0]!.text, 'Người gửi nhắn: “Em đã nộp bản giấy”')
})

test('the automatic check only repeats a failed rule, so it is not told twice', () => {
  const r = reviewOf({ ...nothing, rule: bad, ai: { verdict: 'khong-du-dieu-kien', review: 'Vượt định mức', by: 'luat' } })
  assert.deepEqual(r.points.map((p) => p.source), ['Quy tắc', 'Quy tắc'])
  assert.deepEqual(r.checked, [])
})
