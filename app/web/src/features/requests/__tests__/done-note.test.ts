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
  await page.press('Áp ngay cho nguồn này')
  assert.deepEqual(calls, [['/lien-thong/nguon/ngoai_nha_cung_cap/ap-ngay', 'PUT', { apNgay: true }]])
  assert.match(page.text, /Chưa lưu được công tắc/)
  fail = false
  await page.press('Áp ngay cho nguồn này')
  assert.match(page.text, /Đã bật áp ngay\. Tắt lại ở trang Liên thông\./)
  assert.ok(page.find((p) => p.href === '#/lien-thong?phieu=42'))
  page.unmount()
})
