// SPDX-License-Identifier: Apache-2.0
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { forgetTalk, keyOf, openTalks, readTalk, writeTalk, clampSpot, suggestionsFor, KEEP, type TalkMessage } from '../hoi-thoai.ts'

const memory = () => {
  const m = new Map<string, string>()
  return { keys: () => [...m.keys()], get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
const said = (text: string): TalkMessage[] => [{ ai: false, text }]
afterEach(() => openTalks(null, undefined))

test('the talk comes back for the same person only, also when an expired session made them sign in again, and keeps the last messages', () => {
  const s = memory()
  openTalks(s, 'giamdoc')
  writeTalk(s, 'giamdoc', said('a'))
  openTalks(s, 'giamdoc')
  assert.deepEqual(readTalk(s, 'giamdoc'), said('a'))
  assert.deepEqual(readTalk(s, 'nv.mkt'), [])
  writeTalk(s, 'giamdoc', Array.from({ length: KEEP + 5 }, (_, i) => ({ ai: false, text: String(i) })))
  assert.equal(readTalk(s, 'giamdoc').length, KEEP)
  assert.deepEqual(readTalk(null, 'giamdoc'), [])
  assert.deepEqual(readTalk({ getItem: () => '{bad' }, 'giamdoc'), [])
})

test('signing out removes the talk, and an answer that arrives after it is not written back', () => {
  const s = memory()
  s.setItem('khac', '1')
  openTalks(s, 'lan')
  writeTalk(s, 'lan', said('a'))
  forgetTalk()
  writeTalk(s, 'lan', said('muộn'))
  assert.deepEqual(s.keys(), ['khac'])
})

test('signing in removes the talks other people left, and nothing else', () => {
  const s = memory()
  for (const k of [keyOf('lan'), keyOf('an'), keyOf('minh'), 'placetflow-tro-ly-vi-tri', 'khac']) s.setItem(k, '{}')
  openTalks(s, 'minh')
  assert.deepEqual(s.keys(), [keyOf('minh'), 'placetflow-tro-ly-vi-tri', 'khac'])
  const blocked = { length: 1, key() { throw new Error('blocked') }, getItem: () => null, setItem() {}, removeItem() { throw new Error('blocked') } }
  assert.doesNotThrow(() => { openTalks(blocked, 'minh'); forgetTalk() })
})

test('a tab still open when the person signs out in another one lets its talk go too', async (t) => {
  const s = memory(), g = globalThis as unknown as Record<string, unknown>
  const before = ['localStorage', 'addEventListener', 'removeEventListener', 'innerWidth', 'innerHeight'].map((k) => [k, g[k]] as const)
  t.after(() => { for (const [k, v] of before) g[k] = v })
  const heard: Record<string, (e: unknown) => void> = {}
  Object.assign(g, { localStorage: s, addEventListener: (name: string, fn: (e: unknown) => void) => { heard[name] = fn }, removeEventListener() {}, innerWidth: 1440, innerHeight: 900 })
  writeTalk(s, undefined, said('Lương của phòng Kho'))
  const page = await mountSfc('features/tro-ly/TroLyNoi.vue', { open: true } as unknown as Parameters<typeof mountSfc>[1])
  assert.ok(page.text.includes('Lương của phòng Kho'))
  s.removeItem(keyOf(undefined))
  heard.storage!({ key: keyOf(undefined), newValue: null })
  await page.settle()
  assert.ok(!page.text.includes('Lương của phòng Kho'))
  assert.ok(!(s.getItem(keyOf(undefined)) ?? '').includes('Lương'))
  page.unmount()
})

test('the launcher never leaves the screen', () => {
  assert.deepEqual(clampSpot({ right: -40, bottom: 5000 }, 1440, 900), { right: 8, bottom: 836 })
  assert.deepEqual(clampSpot({ right: 100, bottom: 100 }, 1440, 900), { right: 100, bottom: 100 })
})

test('suggestions skip what was already asked', () => {
  assert.deepEqual(suggestionsFor(['a', 'b', 'c', 'd'], [{ ai: false, text: 'b' }, { ai: true, text: 'c' }]), ['a', 'c', 'd'])
})

test('the previous turn sent with a question is the last answer of the talk, short, with the question it asked back', async () => {
  const { truocTu } = await import('../hoi-thoai.ts')
  assert.deepEqual(truocTu([]), {})
  assert.deepEqual(truocTu([{ ai: false, text: 'x' }]), {})
  assert.deepEqual(truocTu([{ ai: true, error: 'x' }]), {})
  const tin: TalkMessage[] = [{ ai: false, text: 'Ngân sách?' }, { ai: true, cau: 'Ngân sách?', answer: { answer: { text: 'Anh/chị hỏi đơn vị nào?', by: 'hoi-lai' }, hoiLai: { cau: 'Anh/chị hỏi đơn vị nào?', can: 'don_vi' } } }]
  assert.deepEqual(truocTu(tin).truoc, { cau: 'Ngân sách?', traLoi: 'Anh/chị hỏi đơn vị nào?', hoiLai: { cau: 'Anh/chị hỏi đơn vị nào?', can: 'don_vi' } })
  const t = truocTu([{ ai: true, cau: 'q', answer: { hieuLa: 'Câu đầy đủ?', answer: { text: 'a'.repeat(900), by: 'ai' } } }]).truoc!
  assert.equal(t.cau, 'Câu đầy đủ?')
  assert.equal(t.traLoi.length, 600)
  // Capability/drafting local prompt bubbles mark khongTruoc so the next turn starts clean.
  assert.deepEqual(truocTu([{ ai: true, cau: 'Soạn đề nghị', answer: { answer: { text: 'Anh/chị muốn đề nghị việc gì?', by: 'tro-ly' }, khongTruoc: true } }]), {})
})

test('nhapTu carries the latest draft in the talk and clears when starting a fresh talk; soanTu flags immediate drafting turn', async () => {
  const { nhapTu, soanTu, banNhapHienTai } = await import('../hoi-thoai.ts')
  assert.deepEqual(nhapTu([]), {})
  assert.equal(banNhapHienTai([]), null)
  const talk: TalkMessage[] = [
    { ai: false, text: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu' },
    { ai: true, cau: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', answer: { answer: { text: 'Gửi được.' }, deNghi: { key: 'mua-sam', processId: 'mua-sam:1', name: 'Đề nghị mua sắm', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000 } } } },
    { ai: false, text: 'Bổ sung lý do là kho chỉ còn một hộp dự phòng' },
    { ai: true, cau: 'Bổ sung lý do là kho chỉ còn một hộp dự phòng', answer: { answer: { text: 'Đã cập nhật.' }, deNghi: { key: 'mua-sam', processId: 'mua-sam:1', name: 'Đề nghị mua sắm', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000, note: 'Kho chỉ còn một hộp dự phòng' } } } },
  ]
  const active = banNhapHienTai(talk)!
  assert.equal(active.key, 'mua-sam')
  assert.equal(active.values.note, 'Kho chỉ còn một hộp dự phòng')
  const parsed = nhapTu(talk).nhap!
  assert.equal(parsed.values.soTien, 1_500_000)
  assert.equal(parsed.values.note, 'Kho chỉ còn một hộp dự phòng')
  // Fresh talk clears active draft context
  assert.deepEqual(nhapTu([]), {})
  // Immediate drafting prompt flag
  assert.deepEqual(soanTu([{ ai: true, answer: { answer: { text: 'Anh/chị muốn đề nghị việc gì?' }, khongTruoc: true, dangSoan: true } }]), { soan: true })
  assert.deepEqual(soanTu(talk), {})
})
