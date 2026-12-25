// SPDX-License-Identifier: Apache-2.0
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { done, passDone, sayDone } from '../done.ts'

beforeEach(() => { done.value = null })

test('what was just done is said by name with the way to the next case, survives the way to the page it is read on, and goes with the page after', async () => {
  sayDone({ text: 'Đã duyệt “Mua ghế”' })
  passDone()
  assert.ok(done.value, 'nobody has read it yet')
  const page = await mountSfc('features/requests/DoneNote.vue', { next: '#/viec/b' })
  assert.match(page.text, /Đã duyệt “Mua ghế”/)
  assert.equal(page.need('viec-tiep').props.href, '#/viec/b')
  passDone()
  await page.settle()
  assert.equal(page.el('vua-xong'), null)
  page.unmount()
})

test('after an approval it says where the case goes next', async () => {
  const said = async (row: object | null) => {
    sayDone({ text: 'Đã duyệt “Mua ghế”', detail: 'Người gửi thấy được kết quả này.', approved: 'p1' })
    const page = await mountSfc('features/requests/DoneNote.vue', { handled: row ? [{ processInstanceId: 'p0', waitingFor: 'Khác', ending: null }, { processInstanceId: 'p1', ...row }] : [] } as Parameters<typeof mountSfc>[1])
    const { text } = page
    page.unmount()
    return text
  }
  assert.match(await said({ waitingFor: 'Ban Giám đốc duyệt', ending: null }), /Tiếp theo: Ban Giám đốc duyệt\. Người gửi thấy được kết quả này/)
  assert.match(await said({ waitingFor: 'Trưởng phòng duyệt', holder: { name: 'Ban Giám đốc', instead: 'Trưởng phòng' }, ending: null }), /Tiếp theo: Ban Giám đốc đang xem, thay Trưởng phòng\./)
  assert.match(await said({ waitingFor: 'Đang xử lý tự động', ending: null, paper: 'issuing' }), /Hệ thống đang làm bước “Cấp văn bản”\. Bạn không cần làm gì\./)
  assert.match(await said({ waitingFor: 'Đang xử lý tự động', ending: null, paper: 'issuing', ahead: [{ name: 'Cấp phiếu phê duyệt' }] }), /Hệ thống đang làm bước “Cấp phiếu phê duyệt”\./)
  assert.match(await said({ waitingFor: 'Đang xử lý tự động', ending: null, ahead: [{ name: 'Ban Giám đốc duyệt', maybe: true }, { name: 'Cấp phiếu phê duyệt' }] }), /Tiếp theo là bước “Cấp phiếu phê duyệt”, trước đó có thể qua “Ban Giám đốc duyệt”\. Bạn không cần làm gì\./)
  assert.match(await said({ waitingFor: 'Đang xử lý tự động', ending: null, ahead: [{ name: 'Kế toán xem', maybe: true }] }), /Tiếp theo có thể là “Kế toán xem”\./)
  assert.match(await said({ waitingFor: 'Đang xử lý tự động', ending: null }), /Hệ thống đang hoàn tất\. Bạn không cần làm gì\./)
  assert.match(await said({ waitingFor: null, ending: 'Đã duyệt' }), /Không còn bước nào nữa: Đã duyệt\./)
  assert.match(await said({ waitingFor: null, ending: 'Đã duyệt', paper: 'issued' }), /Đã cấp văn bản, không còn bước nào nữa\./)
  assert.doesNotMatch(await said(null), /Tiếp theo|Không còn bước/, 'nothing is claimed that was not read')
})

test('of several, those that were left are named with the reason and a way to open them', async () => {
  sayDone({ text: 'Đã duyệt 2 hồ sơ', left: [{ title: 'Mua ghế', why: 'Ngân sách không đủ', href: '#/viec/c' }, { title: 'Mua bàn', why: 'Đã có người xử lý' }] })
  const page = await mountSfc('features/requests/DoneNote.vue', {})
  assert.match(page.text, /Mua ghế: Ngân sách không đủ/)
  assert.ok(page.find((p) => p.href === '#/viec/c'))
  assert.equal(page.el('viec-tiep'), null, 'nothing else waits')
  page.unmount()
})

test('after a change of data was agreed to, its source can let the next ones through without asking', async () => {
  const calls: unknown[] = []
  let fail = true
  const callApi = async (path: string, opts: { method?: string; body?: unknown } = {}) => { calls.push([path, opts.method, opts.body]); if (fail) throw new Error('Chưa lưu được công tắc'); return {} }
  sayDone({ text: 'Đã ghi “Đồng ý thay đổi”', applyNow: { view: 'ngoai_nha_cung_cap', ticket: 42 } })
  const page = await mountSfc('features/requests/DoneNote.vue', { callApi })
  await page.press('Không cần hỏi lại')
  assert.deepEqual(calls, [['/lien-thong/nguon/ngoai_nha_cung_cap/ap-ngay', 'PUT', { apNgay: true }]])
  assert.match(page.text, /Chưa lưu được công tắc/)
  fail = false
  await page.press('Không cần hỏi lại')
  assert.match(page.text, /Từ nay không hỏi lại\. Tắt lại ở Dữ liệu của phòng\./)
  assert.ok(page.find((p) => p.href === '#/lien-thong?phieu=42'))
  page.unmount()
})
