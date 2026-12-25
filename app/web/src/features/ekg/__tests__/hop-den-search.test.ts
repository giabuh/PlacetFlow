// SPDX-License-Identifier: Apache-2.0
// The decision log on the mounted screen: the server narrows it, one button goes further back, and an empty log, no match and a
// failure read differently. A record starts with the decision and whether it is intact.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { hopDenRecord } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'

register('./api-feed-hook.mts', import.meta.url)

const row = (seq: number, title: string) => ({ seq, title, process: 'Mua sắm', decision: 'duyet', by: { username: 'u' + seq, name: 'Trần Bình' }, at: '2026-12-01T00:00:00Z', level: null, hienThi: null })
type Answer = (q: URLSearchParams, path: string) => unknown
async function open(answer: Answer, props = {}, follow = { coGoiY: 14, theo: 11 }) {
  const asked: string[] = []
  ;(globalThis as unknown as { __api: unknown }).__api = async (path: string) => {
    if (path === '/hop-den/nguoi') return { nguoi: [{ username: 'tp.kho', name: 'Lê An' }] }
    if (path === '/hop-den/theo-goi-y') return follow
    asked.push(path)
    const a = answer(new URLSearchParams(path.split('?')[1]), path)
    if (a instanceof Error) throw a
    return a
  }
  const page = await mountSfc('features/ekg/HopDen.vue', { busy: '', provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {} }, ...props })
  await page.settle()
  return { page, asked, type: async (text: string) => { await page.input('hop-den-tim', text); await new Promise((r) => setTimeout(r, 350)); await page.settle() } }
}

test('words, a decision and a day go to the server; the filters can be dropped together', async () => {
  const { page, asked, type } = await open((q) => ({ items: q.get('q') ? [row(1, 'Mua máy in')] : [row(1, 'Mua máy in'), row(2, 'Thuê xe')], next: null }))
  assert.match(page.text, /Thuê xe/)
  assert.match(page.text, /làm theo gợi ý 11 trên 14 lần/)
  await type('may in')
  assert.doesNotMatch(page.text, /Thuê xe/)
  const day = async (text: string) => { await page.input('hop-den-tu', text); (page.need('hop-den-tu').props.onBlur as () => void)(); await page.settle() }
  await day('1/12/2026')
  assert.equal(asked.at(-1), '/hop-den?q=may+in&tu=2026-12-01')
  await day('1/12')
  assert.equal(asked.at(-1), '/hop-den?q=may+in', 'half a date narrows nothing, and says so')
  assert.match(page.text, /Ngày chưa đúng/)
  await page.click('hop-den-bo-loc')
  await page.settle()
  assert.equal(asked.at(-1), '/hop-den')
  assert.match(page.text, /Thuê xe/)
})

test('on a phone the other filters wait behind one button that says how many are set', async () => {
  const { page } = await open(() => ({ items: [], next: null }))
  const state = () => [page.need('hop-den-loc').props['aria-expanded'], String(page.need('hop-den-dieu-kien').props.class).includes('max-sm:hidden')]
  assert.deepEqual(state(), [false, true])
  await page.click('hop-den-loc')
  assert.deepEqual(state(), [true, false])
  await page.input('hop-den-tu', '1/12/2026'); (page.need('hop-den-tu').props.onBlur as () => void)(); await page.settle()
  assert.match(page.text, /Lọc \(1\)/)
})

test('a line says for how much, and what makes a high level high', async () => {
  const { page } = await open(() => ({ items: [{ ...row(1, 'Mua máy ảnh'), level: 'cao', amount: 18_500_000, why: 'Ngân sách 88% sau khoản này' }, row(2, 'Thuê xe')], next: null }))
  assert.match(page.text, /Mua máy ảnhMua sắm · 18\.500\.000 đ/)
  assert.match(page.text, /Mức ảnh hưởng[\s\S]*CaoNgân sách 88% sau khoản này/)
  assert.doesNotMatch(page.text, /Tác động/)
})

test('one button goes further back and keeps what is on screen; when that fails the rows stay and it asks again', async () => {
  let fail = true
  const { page, asked } = await open((q) => (q.get('cursor') ? (fail ? new Error('Mạng chậm') : { items: [row(1, 'Thuê xe')], next: null }) : { items: [row(9, 'Mua máy in')], next: 9 }))
  await page.click('hop-den-them')
  await page.settle()
  assert.match(page.text, /Mua máy in/)
  assert.match(page.text, /Mạng chậm/)
  fail = false
  await page.press('Thử lại')
  await page.settle()
  assert.equal(asked.at(-1), '/hop-den?cursor=9')
  assert.match(page.text, /Mua máy in[\s\S]*Thuê xe/)
  assert.equal(page.el('hop-den-them'), null)
})

test('an empty log, no match, and a part that was not looked at yet say different things', async () => {
  const { page, type } = await open((q) => ({ items: [], next: q.get('q') === 'xa' ? 50 : null }))
  assert.match(page.text, /Chưa có quyết định nào/)
  await type('zzz')
  assert.match(page.text, /Không có quyết định nào khớp/)
  await type('xa')
  assert.match(page.text, /Còn quyết định cũ hơn chưa tìm tới/)
  assert.ok(page.el('hop-den-tim-tiep'))
})

test('a record: the decision, then whether it is intact, what was seen, the regulation, and the case itself', async () => {
  const rec = { ...hopDenRecord('lead', 128)!, href: '#/ung-dung/a/ho-so/b' }
  const { page } = await open(() => rec, { seq: '128' })
  const at = (s: string) => { const i = page.text.indexOf(s); assert.ok(i >= 0, s); return i }
  assert.ok(at('Duyệt · Phạm Trưởng Phòng') < at('Bản ghi còn nguyên, chưa ai sửa từ lúc quyết định.') && at('Bản ghi còn nguyên') < at('Người quyết định đã thấy gì') && at('Người quyết định đã thấy gì') < at('Theo quy chế nào'))
  assert.match(page.text, /Sau khoản này còn 10\.500\.000 đ/)
  assert.equal(page.need('hop-den-ho-so').props.href, '#/ung-dung/a/ho-so/b')
  assert.doesNotMatch(page.text, /niêm phong|passkey|đồ thị|mã băm/i)
})

test('how often a suggestion was followed is not told of a handful', async () => {
  const { page } = await open(() => ({ items: [row(1, 'Mua máy in')], next: null }), {}, { coGoiY: 9, theo: 0 })
  assert.match(page.text, /Mua máy in/)
  assert.doesNotMatch(page.text, /gợi ý/)
})

test('a record tells each fact once: the budget in its bar, a point not again as a reason of the suggestion', async () => {
  const rec = hopDenRecord('lead', 128)!, impact = { ...(rec.body as unknown as { impact: { budget: object } }).impact, factors: [
    { code: 'budget.usage', dimension: 'budget', level: 'trung-binh', text: 'Ngân sách sẽ dùng 79% nếu duyệt', facts: {} }, { code: 'precedent.returned', dimension: 'precedent', level: 'cao', text: '18/21 đề nghị tương tự bị từ chối', facts: {} }],
  goiY: { muc: 'xem-ky', ketLuan: 'Cần xem kỹ', chips: [{ ma: 'precedent.returned', muc: 'xem-ky', nhan: '18/21 khoản bị trả' }, { ma: 'gia', muc: 'ok', nhan: 'Giá đúng mức thường gặp' }] } }
  const { page } = await open(() => ({ ...rec, body: { ...rec.body, impact } }), { seq: '128' })
  assert.match(page.text, /Trung bìnhHạn mức năm 50\.000\.000 đ/)
  assert.doesNotMatch(page.text, /sẽ dùng 79%|18\/21 khoản/)
  assert.match(page.text, /18\/21 đề nghị tương tự bị từ chối[\s\S]*Cần xem kỹ[\s\S]*Giá đúng mức thường gặp/)
})

test('a refusal does not follow the suggestion to ask for more, and the record names both', async () => {
  const { page } = await open(() => hopDenRecord('lead', 117)!, { seq: '117' })
  assert.match(page.text, /Gợi ý là yêu cầu bổ sung, người duyệt đã từ chối\./)
  assert.doesNotMatch(page.text, /đã làm theo gợi ý/)
})

test('a record says for how much, which rule was overridden and why; one sealed before says it holds no words', async () => {
  const rec = hopDenRecord('lead', 128)!
  const { page } = await open(() => ({ ...rec, body: { ...rec.body, yKien: 'Mua loại rẻ hơn', ngoaiLe: 'Máy cũ hỏng', quyTac: { dat: false, lyDo: ['Thiếu báo giá'] } } }), { seq: '128' })
  assert.match(page.text, /Số tiền21\.000\.000 đKhông đạt quy tắcThiếu báo giá, vẫn được duyệtLý do vẫn duyệtMáy cũ hỏngÝ kiếnMua loại rẻ hơn/)
  assert.doesNotMatch(page.text, /không lưu ý kiến/)
  const { yKien, ngoaiLe, quyTac, ...older } = rec.body as Record<string, unknown>
  const old = await open(() => ({ ...rec, body: older }), { seq: '128' })
  assert.match(old.page.text, /Số tiền21\.000\.000 đBản ghi này không lưu ý kiến của người duyệt\./)
})

test('a record that no longer matches the ledger is a warning; a case one may not open has no button; a failure can be asked again', async () => {
  const rec = hopDenRecord('lead', 128)!
  const bad = await open(() => ({ ...rec, href: null, check: { ...rec.check, bamKhop: false } }), { seq: '128' })
  assert.match(bad.page.text, /không còn khớp với sổ/)
  assert.doesNotMatch(bad.page.text, /Bản ghi còn nguyên/)
  assert.equal(bad.page.el('hop-den-ho-so'), null)
  let fail = true
  const down = await open(() => (fail ? new Error('Mạng chậm') : rec), { seq: '128' })
  assert.match(down.page.text, /Không mở được quyết định này: Mạng chậm/)
  fail = false
  await down.page.press('Thử lại')
  await down.page.settle()
  assert.match(down.page.text, /Người quyết định đã thấy gì/)
})
