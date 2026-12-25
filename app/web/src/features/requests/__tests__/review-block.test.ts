// SPDX-License-Identifier: Apache-2.0
// The review points as the approver meets them: three at once and the budget, the others behind their number.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../../dev/mount-sfc.mts'
import { impact } from '../../../../dev/fixtures.ts'
import type { Point, Review } from '../review-points.ts'

const point = (id: string, over: Partial<Point> = {}): Point => ({ id, tone: 'wait', grave: true, text: 'Điểm ' + id, source: 'Dữ liệu tổ chức', ...over })
const review = (points: Point[]): Review => ({ points, lead: 'none', conclusion: { tone: 'wait', text: 'Cần xem kỹ' }, checked: [], rest: [] })
const mount = (points: Point[]) => mountSfc('features/requests/ReviewPoints.vue', { review: review(points) } as Parameters<typeof mountSfc>[1])
const inside = (el: MountedElement | null, id: string): boolean => { for (let p = el; p; p = p.parent as MountedElement | null) if (p.props.id === id) return true; return false }

test('three points stand open, the budget with them, the rest is folded with its number', async () => {
  const page = await mount([point('a'), point('b'), point('c'), point('d'), point('chuoi-budget.usage', { tone: 'neutral', grave: false }), point('e', { tone: 'neutral', grave: false })])
  assert.match(page.text, /Xem thêm 2 điểm/)
  for (const [id, folded] of [['a', false], ['c', false], ['chuoi-budget.usage', false], ['d', true], ['e', true]] as const) assert.equal(inside(page.need(id), 'diem-khac'), folded, id)
  const few = await mount([point('a'), point('b')])
  assert.equal(few.el('diem-khac'), null)
})

test('what is missing is never behind "Xem thêm"', async () => {
  const page = await mount([point('kiem-tra-luat', { tone: 'bad' }), point('kiem-tra-luat-1', { tone: 'bad' }), point('kiem-tra-luat-2', { tone: 'bad' }), point('con-thieu'), point('a')])
  assert.deepEqual(['con-thieu', 'a'].map((id) => inside(page.need(id), 'diem-khac')), [false, true])
})

test('around the content: what is grave before it with a way to the rest, the lighter points under it', async () => {
  const points = [point('a'), point('b', { grave: false }), point('chuoi-budget.usage', { tone: 'neutral', grave: false })], checked = [{ id: 'kiem-tra-luat', text: 'Đúng quy tắc' }]
  const part = (part: string, more: Point[] = points) => mountSfc('features/requests/ReviewPoints.vue', { review: { ...review(more), checked }, part } as Parameters<typeof mountSfc>[1])
  const first = await part('first'), later = await part('later')
  assert.deepEqual(['a', 'b', 'chuoi-budget.usage'].map((id) => [!!first.el(id), !!later.el(id)]), [[true, false], [false, true], [false, true]])
  assert.match(first.text, /Xem thêm 2 điểm ở dưới nội dung/, 'every point that stands there is counted')
  assert.deepEqual([/Đúng quy tắc/.test(first.text), /Đúng quy tắc/.test(later.text)], [false, true], 'said once')
  const alone = await part('first', [point('a')])
  assert.equal(alone.el('toi-diem-sau'), null)
  assert.match(alone.text, /Đúng quy tắc/)
  assert.equal((await part('later', [point('a')])).text.trim(), '')
})

test('grave points beyond the first three follow the content too: one link leads to everything that is left', async () => {
  const points = ['a', 'b', 'c', 'd', 'e'].map((id) => point(id)), at = (part: string) => mountSfc('features/requests/ReviewPoints.vue', { review: review(points), part } as Parameters<typeof mountSfc>[1])
  const first = await at('first'), later = await at('later')
  assert.deepEqual(points.map((p) => [!!first.el(p.id), !!later.el(p.id)]), [[true, false], [true, false], [true, false], [false, true], [false, true]])
  assert.deepEqual(first.text.match(/Xem thêm[^<]*?điểm[^.]*/g)?.map((x) => x.trim()), ['Xem thêm 2 điểm ở dưới nội dung'])
  assert.doesNotMatch(later.text, /Xem thêm/)
})

test('where the data come from is not repeated on every line', async () => {
  const page = await mount([point('a', { proof: 'Đã duyệt 510 tr' }), point('b'), point('c', { source: 'Quy tắc' })])
  assert.doesNotMatch(page.text, /Dữ liệu tổ chức/)
  assert.match(page.text, /Điểm c[\s\S]*Quy tắc/)
  assert.match(page.text, /Lấy từ đâu\s*Đã duyệt 510 tr/)
})

test('"nothing to see" waits for the figures, and is not said when they could not be read', async () => {
  const good = { ...review([]), conclusion: { tone: 'good', text: 'Đủ điều kiện, không có điểm cần lưu ý' } }
  const said = async (props: object) => (await mountSfc('features/requests/ReviewPoints.vue', { review: good, ...props } as Parameters<typeof mountSfc>[1])).text
  assert.match(await said({}), /Đủ điều kiện/)
  for (const props of [{ loading: true }, { error: 'Mất kết nối' }]) assert.doesNotMatch(await said(props), /Đủ điều kiện/)
  assert.match((await mountSfc('features/requests/ReviewPoints.vue', { review: { ...good, conclusion: { tone: 'bad', text: 'Không đạt' } }, loading: true } as Parameters<typeof mountSfc>[1])).text, /Không đạt/)
})

test('the arrow of a closed part inside an open one points at closed', async () => {
  const page = await mountSfc('features/requests/CaseEvidence.vue', { linked: [], similar: null, revisions: [], impact: impact('task-tp2'), rest: [], noun: 'hồ sơ' } as unknown as Parameters<typeof mountSfc>[1])
  const turned = (id: string) => /rotate-90/.test(String(page.need(id).children[0]!.children[0]!.props.class))
  assert.deepEqual([turned('mo-yeu-to-khac'), turned('mo-do-thi')], [false, false])
  ;(page.need('mo-yeu-to-khac').props.onToggle as (e: object) => void)({ target: { open: true } })
  await page.settle()
  assert.deepEqual([turned('mo-yeu-to-khac'), turned('mo-do-thi')], [true, false])
})
