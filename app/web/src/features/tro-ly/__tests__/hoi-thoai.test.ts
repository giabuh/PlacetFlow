// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTalk, writeTalk, clampSpot, suggestionsFor, KEEP, type TalkMessage } from '../hoi-thoai.ts'

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) } }

test('the talk comes back for the same sign-in only, per user, and keeps the last messages', () => {
  const s = memory()
  writeTalk(s, 'giamdoc', 'sid-1', [{ ai: false, text: 'a' }])
  assert.deepEqual(readTalk(s, 'giamdoc', 'sid-1'), [{ ai: false, text: 'a' }])
  assert.deepEqual(readTalk(s, 'giamdoc', 'sid-2'), [])
  assert.deepEqual(readTalk(s, 'nv.mkt', 'sid-1'), [])
  writeTalk(s, 'giamdoc', 'sid-1', Array.from({ length: KEEP + 5 }, (_, i) => ({ ai: false, text: String(i) })))
  assert.equal(readTalk(s, 'giamdoc', 'sid-1').length, KEEP)
  assert.deepEqual(readTalk(null, 'giamdoc', 'sid-1'), [])
  assert.deepEqual(readTalk({ getItem: () => '{bad' }, 'giamdoc', 'sid-1'), [])
})

test('the launcher never leaves the screen', () => {
  assert.deepEqual(clampSpot({ right: -40, bottom: 5000 }, 1440, 900), { right: 8, bottom: 836 })
  assert.deepEqual(clampSpot({ right: 100, bottom: 100 }, 1440, 900), { right: 100, bottom: 100 })
})

test('suggestions skip what was already asked', () => {
  assert.deepEqual(suggestionsFor(['a', 'b', 'c', 'd'], [{ ai: false, text: 'b' }, { ai: true, text: 'c' }]), ['a', 'c', 'd'])
})

test('suggestionsFor switches to 3 customer-channel suggestions on truyen-thong or consult task route', () => {
  const generic = ['Ngân sách còn bao nhiêu?', 'Đơn vị mình chi bao nhiêu?', 'Mua sắm gì?']
  const ch1 = suggestionsFor(generic, [], 3, 'truyen-thong')
  assert.equal(ch1.length, 3)
  assert.ok(ch1.every((s) => !generic.includes(s)))
  assert.ok(ch1.some((s) => /khách|tư vấn|quy chế|trả lời tự động/i.test(s)))

  // Also works with router name ('truyenThong'), consult task route ('viec-tu-van'), and 3-arg shorthand
  assert.deepEqual(suggestionsFor(generic, [], 3, 'truyenThong'), ch1)
  assert.deepEqual(suggestionsFor(generic, [], 3, 'viec-tu-van'), ch1)
  assert.deepEqual(suggestionsFor(generic, [], 'truyen-thong'), ch1)

  // Already-asked channel suggestion is skipped
  const afterAsked = suggestionsFor(generic, [{ ai: false, text: ch1[0] }], 3, 'truyen-thong')
  assert.deepEqual(afterAsked, ch1.slice(1))

  // Non-channel routes keep the passed examples
  assert.deepEqual(suggestionsFor(generic, [], 3, 'overview'), generic)
})

test('the previous turn sent with a question is the last answer of the talk, short, with the question it asked back', async () => {
  const { truocTu } = await import('../hoi-thoai.ts')
  const parse = (s: string) => JSON.parse(decodeURIComponent(s.slice('&truoc='.length)))
  assert.equal(truocTu([]), '')
  assert.equal(truocTu([{ ai: false, text: 'x' }]), '')
  assert.equal(truocTu([{ ai: true, error: 'x' }]), '')
  const tin: TalkMessage[] = [{ ai: false, text: 'Ngân sách?' }, { ai: true, cau: 'Ngân sách?', answer: { answer: { text: 'Anh/chị hỏi đơn vị nào?', by: 'hoi-lai' }, hoiLai: { cau: 'Anh/chị hỏi đơn vị nào?', can: 'don_vi' } } }]
  assert.deepEqual(parse(truocTu(tin)), { cau: 'Ngân sách?', traLoi: 'Anh/chị hỏi đơn vị nào?', hoiLai: { cau: 'Anh/chị hỏi đơn vị nào?', can: 'don_vi' } })
  const t = parse(truocTu([{ ai: true, cau: 'q', answer: { hieuLa: 'Câu đầy đủ?', answer: { text: 'a'.repeat(900), by: 'ai' } } }]))
  assert.equal(t.cau, 'Câu đầy đủ?')
  assert.equal(t.traLoi.length, 600)
  // Capability/drafting local prompt bubbles mark khongTruoc so the next turn starts clean.
  assert.equal(truocTu([{ ai: true, cau: 'Soạn đề nghị', answer: { answer: { text: 'Anh/chị muốn đề nghị việc gì?', by: 'tro-ly' }, khongTruoc: true } }]), '')
})

test('nhapTu carries the latest draft in the talk and clears when starting a fresh talk; soanTu flags immediate drafting turn', async () => {
  const { nhapTu, soanTu, banNhapHienTai } = await import('../hoi-thoai.ts')
  assert.equal(nhapTu([]), '')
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
  const param = nhapTu(talk)
  assert.ok(param.startsWith('&nhap='))
  const parsed = JSON.parse(decodeURIComponent(param.slice('&nhap='.length)))
  assert.equal(parsed.values.soTien, 1_500_000)
  assert.equal(parsed.values.note, 'Kho chỉ còn một hộp dự phòng')
  // Fresh talk clears active draft context
  assert.equal(nhapTu([]), '')
  // Immediate drafting prompt flag
  assert.equal(soanTu([{ ai: true, answer: { answer: { text: 'Anh/chị muốn đề nghị việc gì?' }, khongTruoc: true, dangSoan: true } }]), '&soan=1')
  assert.equal(soanTu(talk), '')
})
