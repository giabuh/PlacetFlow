// SPDX-License-Identifier: Apache-2.0
// Looking something up: the list, a search, a past day, and the page of one thing.
import { test } from 'node:test'
import { register } from 'node:module'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { NAVIGATE, ROUTE, RUN, RELOAD } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'
import * as F from '../../../../dev/fixtures.ts'
import { aroundOf } from '../ban-sao.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url) // after mount-sfc's hook, so it answers first

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
async function mount(file: string, props: Record<string, unknown>, route: { name: string; query: Record<string, string> }, fail?: Error) {
  const asked: string[] = []
  ;(globalThis as Record<string, unknown>).__api = async (path: string) => {
    asked.push(path)
    if (fail) throw fail
    const url = new URL(path, 'http://x'), q = url.searchParams, day = q.get('ngay') ?? undefined
    if (url.pathname === '/theo-ngay') return F.theoNgay('lead', day!)
    if (url.pathname === '/ban-sao/tim') return F.banSaoTim('lead', q.get('q')!)
    return F.banSaoNut('lead', q.get('key')!, day)
  }
  const page = await mountSfc(file, { ...props, provide: { [NAVIGATE]: () => {}, [ROUTE]: ref({ params: {}, ...route }), [RUN]: async (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) } })
  for (let i = 0; i < 4; i++) await page.settle()
  return { page, asked }
}
const LIST = 'features/ban-sao/TraCuu.vue', CARD = 'features/ban-sao/MucToChuc.vue'

test('without a search the units stand there with their head and money, each leading to its page', async () => {
  const { page } = await mount(LIST, {}, { name: 'banSao', query: {} })
  assert.match(page.text, /Phòng Marketing/)
  assert.match(page.text, /đã duyệt 22\.000\.000 đ trong hạn mức 100\.000\.000 đ/)
  assert.ok(page.find((p) => String(p.href).startsWith('#/ban-sao/Unit')))
  assert.doesNotMatch(page.text, /JSON-LD|NGSI|đồ thị/i)
})

test('a search names what it found; nothing found and a failure are told apart', async () => {
  const { page } = await mount(LIST, {}, { name: 'banSao', query: { q: 'MARKETING' } })
  assert.match(page.text, /kết quả cho “MARKETING”/)
  assert.match((await mount(LIST, {}, { name: 'banSao', query: { q: 'zzzz' } })).page.text, /Không tìm thấy “zzzz”/)
  assert.match((await mount(LIST, {}, { name: 'banSao', query: { q: 'mark' } }, new Error('Mất mạng'))).page.text, /Mất mạng.*Thử lại/)
})

test('a past day is said in a line with the way back, and is kept for the page of a thing', async () => {
  const { page } = await mount(LIST, {}, { name: 'banSao', query: { ngay: '2026-06-01' } })
  assert.match(page.text, /Đang xem tổ chức như ngày 01\/06\/2026\./)
  assert.ok(page.el('ve-hom-nay'))
  // Half a day opens nothing: the box says so and the line above still names the day on the page.
  const gone: string[] = [], had = globalThis.location
  globalThis.location = { replace: (to: string) => { gone.push(to) } } as unknown as Location
  const day = async (text: string) => { await page.input('xem-ngay', text); (page.need('xem-ngay').props.onBlur as () => void)(); await page.settle() }
  try {
    assert.equal(page.need('xem-ngay').props.value, '01/06/2026')
    await day('5/6')
    assert.deepEqual(gone, [])
    assert.match(page.text, /Ngày chưa đúng/)
    await day('5/6/2026')
    assert.match(gone[0]!, /ngay=2026-06-05/)
  } finally { globalThis.location = had }
  assert.match(page.text, /Thay đổi từ ngày đó/)
  assert.equal((await mount(LIST, {}, { name: 'banSao', query: { ngay: '2999-01-01' } })).page.el('ve-hom-nay'), null, 'a day to come is today')
  const card = await mount(CARD, { id: 'Unit:mkt' }, { name: 'mucToChuc', query: { ngay: '2026-06-01' } })
  assert.ok(card.asked.every((p) => p.includes('ngay=2026-06-01')))
  assert.ok(card.page.find((p) => /^#\/ban-sao\/\w+.*ngay=2026-06-01/.test(String(p.href))))
})

test('the page of a unit: its money this year first, what belongs to it in words, codes folded away', async () => {
  const { page, asked } = await mount(CARD, { id: 'Unit:mkt' }, { name: 'mucToChuc', query: {} })
  assert.match(page.text, new RegExp(`Người đứng đầuTrưởng phòng MarketingHạn mức năm ${today.slice(0, 4)}100\\.000\\.000 đ`))
  assert.match(page.text, /Người của đơn vị/)
  assert.ok(asked.some((p) => p.startsWith('/theo-ngay')))
  assert.ok(page.el('so-do') && page.el('ky-thuat'))
})

test('a thing that is not there is no error to try again', async () => {
  const { page } = await mount(CARD, { id: 'Unit:khong' }, { name: 'mucToChuc', query: {} }, apiError(404, { message: 'Không tìm thấy' }))
  assert.match(page.text, /Không tìm thấy mục này/)
  assert.doesNotMatch(page.text, /Thử lại/)
  assert.match((await mount(CARD, { id: 'Unit:mkt' }, { name: 'mucToChuc', query: {} }, new Error('Mất mạng'))).page.text, /Mất mạng.*Thử lại/)
})

test('the drawing holds at most twelve neighbours, some of every kind of link, each a button with its whole name', async () => {
  const links = [...Array.from({ length: 30 }, (_, i) => ({ canh: 'ofUnit', huong: 'vao', key: `Request:${i}`, kind: 'Request', label: `Đề nghị ${i}` })), { canh: 'memberOf', huong: 'vao', key: 'Person:1', kind: 'Person', label: 'Một người có cái tên rất dài không vừa một ô' }]
  const around = aroundOf(links)
  assert.equal(around.length, 12)
  assert.ok(around.some((a) => a.key === 'Person:1'))
  const html = await renderSfc('features/ban-sao/QuanHe.vue', { centre: { kind: 'Unit', label: 'Phòng Marketing' }, around, more: 19 })
  assert.equal(html.match(/<g role="button" tabindex="0"/g)?.length, 12)
  assert.match(html, /aria-label="Người của đơn vị: Một người có cái tên rất dài không vừa một ô\. Mở"/)
  assert.match(html, /Còn 19 mục nữa/)
  assert.ok([...html.matchAll(/font-size="(\d+)"/g)].every((m) => Number(m[1]) >= 12))
  assert.doesNotMatch(html, /viewBox="0 0 \d+ \d+" role="group"/, 'never scaled')
})
