// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { impact } from '../../../../dev/fixtures.ts'
import { ruleVerdict } from '../../../ui/status.ts'
import { goiYOf } from '../../../../../server/tro-ly/goi-y.ts'
import { barOf, type Choice } from '../decision.ts'
import { isFirst, reviewOf, type ReviewInput } from '../review-points.ts'

const nothing: ReviewInput = { rule: null, impact: null, ai: null }
const good = ruleVerdict({ ok: true }), bad = ruleVerdict({ ok: false, reasons: ['Vượt định mức', 'Thiếu báo giá'] })
const fine = { verdict: 'hop-le', review: 'Không thấy vấn đề.', by: 'ai' as const }

test('a failed rule leads, whatever the assistant found', () => {
  const r = reviewOf({ ...nothing, rule: bad, ai: fine, impact: { ...impact('task-tp1'), goiY: { ...impact('task-tp1').goiY, muc: 'ok', ketLuan: 'Đủ điều kiện duyệt ngay' } } as ReviewInput['impact'] })
  assert.deepEqual([r.conclusion!.tone, r.conclusion!.text], ['bad', 'Không đạt quy tắc của quy trình'])
  assert.deepEqual(r.points.slice(0, 2).map((p) => [p.text, p.source]), [['Vượt định mức', 'Quy tắc'], ['Thiếu báo giá', 'Quy tắc']])
  assert.equal(r.lead, 'ask')
})

test('points stand worst first, each with where it comes from; what weighs nothing is left for the details', () => {
  const base = impact('task-tp2') as NonNullable<ReviewInput['impact']>
  const r = reviewOf({ ...nothing, rule: good, impact: base, ai: { verdict: 'can-luu-y', review: 'Báo giá đã cũ.', by: 'ai' }, changes: [{ name: 'Số tiền' }] })
  const weight = r.points.map((p) => ({ bad: 0, wait: p.grave ? 1 : 2, neutral: 3 })[p.tone])
  assert.deepEqual(weight, [...weight].sort())
  assert.ok(r.points.every((p) => p.source && p.text))
  assert.equal(r.points.at(-1)!.id, 'da-bo-sung')
  assert.match(r.points.find((p) => p.id === 'chuoi-budget.usage')!.text, /sẽ dùng \d+% nếu duyệt: từ .+ lên .+ trên .+\.$/)
  assert.equal(r.points.filter((p) => p.id === 'chuoi-budget.usage').length, 1)
  assert.ok(r.rest.every((f) => !f.level || f.level === 'thap'))
  assert.equal(r.points.length + r.rest.length >= base.factors.length, true, 'no factor is lost')
})

test('a clean case says so once; one that nobody checked does not claim to be clean', () => {
  const clean = reviewOf({ ...nothing, rule: good, ai: fine })
  assert.deepEqual([clean.conclusion!.tone, clean.points], ['good', []])
  assert.deepEqual(clean.checked.map((c) => c.text), ['Đúng quy tắc của quy trình', 'Trợ lý AI: Không thấy vấn đề'])
  assert.equal(reviewOf({ ...nothing, rule: ruleVerdict({ ok: false, reasons: [] }) }).conclusion!.tone, 'neutral')
  assert.equal(reviewOf(nothing).conclusion, null)
})

// What the head reads above the points and which button is blue, by what weighs on the case.
test('a grave warning never stands beside "Nên duyệt", and never makes Duyệt the main button', () => {
  const base = impact('task-tp1') as NonNullable<ReviewInput['impact']>
  const f = (code: string, dimension: string, level: string, facts = {}) => ({ code, dimension, level, text: code, facts, path: [], related: [] })
  const split = f('anomaly.split', 'anomaly', 'cao', { total: 55e6 }), refused = f('precedent.similar', 'precedent', 'cao', { similar: 19, bad: 16 })
  const fresh = f('anomaly.newVendor', 'anomaly', 'trung-binh'), own = f('anomaly.selfReview', 'anomaly', 'nghiem-trong')
  const seen = (factors: object[]) => ({ ...base, budget: null, factors, goiY: goiYOf({ budget: null, price: null, factors } as unknown as Parameters<typeof goiYOf>[0]) }) as unknown as ReviewInput['impact']
  const choices: Choice[] = [{ id: 'duyet', name: 'Duyệt', kind: 'approve' }, { id: 'tu-choi', name: 'Từ chối', kind: 'refuse' }, { id: 'bo-sung', name: 'Yêu cầu bổ sung', kind: 'ask' }]
  const table: [string, Partial<ReviewInput>, string, string | undefined][] = [
    ['none', { impact: seen([]), rule: good }, 'Đủ điều kiện, không có điểm cần lưu ý', 'duyet'],
    ['light', { impact: seen([fresh]) }, 'Xem lại nhà cung cấp', 'duyet'],
    ['grave', { impact: seen([refused, fresh]) }, 'Cần xem kỹ: 16/19 khoản tương tự bị trả', undefined],
    ['two grave ones', { impact: seen([split, refused]) }, 'Cần xem kỹ: có thể chia nhỏ, cộng lại 55 tr', undefined],
    ['own request', { impact: seen([own]) }, 'Đề nghị này do bạn gửi, người khác phải duyệt', undefined],
    ['light, and the check refuses it', { impact: seen([fresh]), ai: { verdict: 'khong-du-dieu-kien', review: 'Sai nhà cung cấp.', by: 'ai' } }, 'Cần xem kỹ trước khi quyết định', undefined],
    ['a failed rule', { rule: bad, impact: seen([fresh]) }, 'Không đạt quy tắc của quy trình', 'bo-sung'],
  ]
  for (const [name, input, text, main] of table) {
    const r = reviewOf({ ...nothing, ...input })
    assert.deepEqual([r.conclusion!.text, barOf(choices, r.lead).buttons.find((b) => b.variant === 'primary')?.choice.id], [text, main], name)
  }
  // A step that cannot ask the sender has no main button either: approving is not the next best thing.
  assert.ok(barOf(choices.slice(0, 2), 'ask').buttons.every((b) => b.variant !== 'primary'))
})

test('what the process asks for and is missing is said before the decision; what may be empty is no warning', () => {
  const empty = [{ id: 'note', name: 'Thuyết minh' }, { id: 'attachment', name: 'Báo giá (nếu có)', asked: true as const }]
  const r = reviewOf({ ...nothing, rule: good, empty })
  assert.deepEqual(r.points.map((p) => p.text), ['Người gửi chưa gửi kèm: Báo giá.', 'Người gửi để trống: Thuyết minh.'])
  assert.deepEqual([r.conclusion!.text, r.lead], ['Cần xem kỹ: chưa có Báo giá', 'none'])
  const bare = reviewOf({ ...nothing, rule: good, empty: empty.slice(0, 1) })
  assert.deepEqual([bare.points.map((p) => p.id), bare.conclusion, bare.lead], [['chua-giai-thich'], { tone: 'wait', text: 'Cần xem: chưa có Thuyết minh' }, 'approve'], 'nobody said why: a point of its own')
  const fineCase = reviewOf({ ...nothing, rule: good, empty: [{ id: 'maSoThue', name: 'Mã số thuế' }] })
  assert.deepEqual([fineCase.points, fineCase.conclusion!.tone, fineCase.lead, fineCase.checked[0]!.text], [[], 'good', 'approve', 'Người gửi để trống: Mã số thuế'])
})

test('the way to a point does not begin with the case that is open, and an unread text is a quiet line', () => {
  const r = reviewOf({ ...nothing, model: true, rule: good, impact: impact('task-tp2') as ReviewInput['impact'], ai: { verdict: 'khong-kha-dung', review: 'Nội dung chưa được đọc trước, người duyệt tự đọc.', by: 'luat' } })
  assert.ok(r.points.some((p) => p.proof) && r.points.every((p) => !p.proof?.startsWith('Hồ sơ này')))
  assert.ok(!r.points.some((p) => p.id === 'ai-tham-dinh'))
  assert.ok(r.checked.some((c) => c.text === 'Nội dung chưa được kiểm tra trước, bạn tự đọc'))
})

test('without a model nothing is said of a check that nobody was going to make', () => {
  const ai = { verdict: 'khong-kha-dung', review: 'Nội dung chưa được đọc trước, người duyệt tự đọc.', by: 'luat' as const }
  const r = reviewOf({ ...nothing, rule: good, ai })
  assert.deepEqual([r.checked.map((c) => c.text), r.conclusion!.text], [['Đúng quy tắc của quy trình'], 'Đủ điều kiện, không có điểm cần lưu ý'])
  assert.deepEqual([reviewOf({ ...nothing, ai }).conclusion, reviewOf({ ...nothing, ai, model: true }).conclusion!.text], [null, 'Chưa kiểm tra được trước, bạn đọc kỹ hồ sơ'])
})

test('what this person approved a moment ago is told with the budget, and weighs with it', () => {
  const base = impact('task-tp1') as NonNullable<ReviewInput['impact']>
  const line = (amount: number) => { const r = reviewOf({ ...nothing, rule: good, impact: { ...base, factors: [], goiY: goiYOf({ budget: null, price: null, factors: [] }), budget: { ...base.budget!, justApproved: { count: 1, amount } } } }); return [r.points.find((p) => p.id === 'chuoi-budget.usage')!, r] as const }
  const [few, open] = line(10e6)
  assert.match(few.text, /^Ngân sách sẽ dùng 62% nếu duyệt: .+\. Chưa tính 10 tr bạn vừa duyệt, cộng vào là 82%\.$/)
  assert.deepEqual([few.tone, open.lead], ['neutral', 'approve'], 'most of it is still there')
  assert.equal(line(16e6)[0].tone, 'wait', 'little is left')
  const [over, closed] = line(30e6)
  assert.match(over.text, /cộng vào là 122%\.$/)
  assert.deepEqual([over.tone, closed.lead, closed.conclusion!.text], ['bad', 'none', 'Cần xem kỹ trước khi quyết định'])
})

test('the gravest point is kept in its first sentence for the sheet of the approval; a light one is not', () => {
  const at = (text: string, over: object = {}) => reviewOf({ ...nothing, rule: good, impact: { ...impact('task-tp1'), budget: null, goiY: null, factors: [{ code: 'anomaly.dataConflict', dimension: 'anomaly', level: 'cao', text, facts: {}, path: [], related: [], ...over }] } as unknown as ReviewInput['impact'] }).gravest
  assert.deepEqual(at('Hai phòng ghi hai số tài khoản khác nhau cho CTY CP. AN PHÁT. Phòng Kế toán đang được giao xử lý.'), { tone: 'wait', text: 'Hai phòng ghi hai số tài khoản khác nhau cho CTY CP. AN PHÁT.' })
  assert.equal(at('Cộng lại là 55.000.000 đ, vượt mức. Cần kiểm tra.')!.text, 'Cộng lại là 55.000.000 đ, vượt mức.')
  assert.equal(at('Lần đầu chi.', { level: 'trung-binh' }), undefined)
  assert.deepEqual(reviewOf({ ...nothing, rule: bad }).gravest, { tone: 'bad', text: 'Vượt định mức' })
  const lacking = reviewOf({ ...nothing, impact: impact('task-tp2') as NonNullable<ReviewInput['impact']>, empty: [{ id: 'attachment', name: 'Báo giá', asked: true }] })
  assert.equal(lacking.points[0]!.id, 'con-thieu')
  assert.equal(lacking.gravest!.tone, 'bad', 'a missing file does not stand in for what is worse')
})

test('what is missing comes directly after the failed rules, before any other grave point', () => {
  const base = impact('task-tp2') as NonNullable<ReviewInput['impact']>
  const r = reviewOf({ ...nothing, rule: bad, impact: base, empty: [{ id: 'attachment', name: 'Hóa đơn', asked: true }] })
  assert.deepEqual(r.points.slice(0, 3).map((p) => p.id), ['kiem-tra-luat', 'kiem-tra-luat-1', 'con-thieu'])
  assert.equal(reviewOf({ ...nothing, impact: base, empty: [{ id: 'attachment', name: 'Hóa đơn', asked: true }] }).points[0]!.id, 'con-thieu')
})

test('the budget calls for attention only near its limit, and stands under the content until then', () => {
  const base = impact('task-tp1') as NonNullable<ReviewInput['impact']>
  const line = (approved: number) => reviewOf({ ...nothing, rule: good, impact: { ...base, factors: [], goiY: goiYOf({ budget: null, price: null, factors: [] }), budget: { ...base.budget!, limit: 100e6, amount: 10e6, approved } } }).points.find((p) => p.id === 'chuoi-budget.usage')!
  assert.deepEqual([70e6, 79e6, 80e6, 90e6, 91e6].map((n) => line(n).tone), ['neutral', 'neutral', 'wait', 'wait', 'bad'])
  assert.deepEqual([line(70e6), line(91e6)].map(isFirst), [false, true])
})

test('that more is waiting than is left of the budget stands before the content, with nothing said about this one', () => {
  const base = impact('task-tp1') as NonNullable<ReviewInput['impact']>
  const crowded = { code: 'budget.crowded', dimension: 'budget', level: 'trung-binh', text: 'Riêng 3 đề nghị khác đang chờ (112.400.000 đ) đã nhiều hơn phần ngân sách còn lại', facts: { count: 3 }, path: [], related: [] }
  const r = reviewOf({ ...nothing, rule: good, impact: { ...base, factors: [crowded], goiY: goiYOf({ budget: null, price: null, factors: [crowded] } as unknown as Parameters<typeof goiYOf>[0]) } as unknown as ReviewInput['impact'] })
  assert.deepEqual([r.points.filter(isFirst).map((p) => p.id), r.lead], [['chuoi-budget.crowded'], 'approve'])
})

test('a case that came back says first that this person approved it, when, and why it is here again', () => {
  const approvedAt = '2026-12-24T09:10:00.000Z', first = (more: Partial<ReviewInput>) => reviewOf({ ...nothing, rule: bad, approvedAt, ...more }).points[0]!.text
  assert.equal(first({ issueError: 'Đơn vị chưa có định mức.' }), 'Bạn đã duyệt lúc 24/12/2026 16:10; quay lại vì chưa cấp được văn bản: Đơn vị chưa có định mức.')
  assert.equal(first({ revisedAt: '2026-12-24T10:00:00.000Z' }), 'Bạn đã duyệt lúc 24/12/2026 16:10; quay lại vì người gửi phải bổ sung.')
  assert.equal(first({ revisedAt: '2026-12-24T08:00:00.000Z' }), 'Vượt định mức', 'the supplement was before that')
  const up = reviewOf({ ...nothing, rule: good, approvedAt, escalation: 'Vượt định mức còn lại' })
  assert.deepEqual([up.points.map((p) => p.text), up.conclusion!.tone], [['Bạn đã duyệt lúc 24/12/2026 16:10; lên bước này vì: Vượt định mức còn lại'], 'good'])
  assert.match(reviewOf({ ...nothing, issueError: 'Hết số' }).points[0]!.text, /^Chưa cấp được văn bản: Hết số$/, 'somebody else approved it')
})

test('the word of the sender with a supplement stands among the points', () => {
  assert.equal(reviewOf({ ...nothing, rule: good, reply: 'Em đã nộp bản giấy' }).points[0]!.text, 'Người gửi trả lời: “Em đã nộp bản giấy”')
})

test('the automatic check only repeats a failed rule, so it is not told twice', () => {
  const r = reviewOf({ ...nothing, rule: bad, ai: { verdict: 'khong-du-dieu-kien', review: 'Vượt định mức', by: 'luat' } })
  assert.deepEqual(r.points.map((p) => p.source), ['Quy tắc', 'Quy tắc'])
  assert.deepEqual(r.checked, [])
})
