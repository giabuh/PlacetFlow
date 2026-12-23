// SPDX-License-Identifier: Apache-2.0
// What a sender reads of their own request, and a refused one sent again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { requests, timeline } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { parseRoute } from '../../../core/router.ts'
import { draftOf, newDraft, sendAgain } from '../start.ts'
import type { FormFieldView } from '../Fields.vue'

const field = (id: string, type = 'string', over: Partial<FormFieldView> = {}): FormFieldView => ({ id, name: 'Mục ' + id, type, required: false, readable: true, writable: true, ...over })
const form = (over: object = {}) => ({ definition: 'mua:1:a', fields: [field('ten'), field('tien', 'long'), field('loai', 'enum'), field('ky', 'string', { device: 'signature' })], values: { ten: 'Máy in', tien: '500', loai: 'cu' }, again: ['Mục ky'], ...over })
const back = parseRoute('#/de-nghi/1')

test('a refused request opens the newest form with what still fits, and names the rest', () => {
  const p = { id: 'mua:2:b', key: 'mua', fields: [field('ten'), field('tien', 'long'), field('loai', 'enum', { enumValues: [{ id: 'moi', name: 'Mới' }] }), field('ky', 'string', { device: 'signature' })] }
  sendAgain(p, { id: '1', title: 'Mua máy in', form: form() }, back)
  const draft = draftOf('mua')!
  assert.deepEqual({ ...draft.values }, { ten: 'Máy in', tien: '500' })
  assert.equal(draft.definition, 'mua:2:b')
  assert.match(draft.notice, /Mục ky, Mục loai/)
  draft.values.ten = 'Máy in màu'
  sendAgain(p, { id: '1', title: 'Mua máy in', form: form() }, back)
  assert.equal(draftOf('mua')!.values.ten, 'Máy in màu', 'pressing it again finds the corrections')
})

test('a form that holds other typed work asks before it is replaced', () => {
  const p = { id: 'sua:1', key: 'sua', fields: [field('ten')] }
  newDraft(p)
  draftOf('sua')!.values.ten = 'Đang gõ'
  sendAgain(p, { id: '2', title: 'Sửa cửa', form: form() }, back)
  assert.equal(draftOf('sua')!.values.ten, 'Đang gõ')
  assert.equal(draftOf('sua')!.offer!.from!.title, 'Sửa cửa')
})

async function track(answer: object, processes: object[]) {
  const went: unknown[][] = []
  const page = await mountSfc('features/requests/RequestTrack.vue', { id: 'pi-4', busy: '', processes, callApi: async () => answer,
    provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [RELOAD]: ref(0), [NAVIGATE]: (...a: unknown[]) => went.push(a), [ROUTE]: ref(parseRoute('#/de-nghi/pi-4')) } })
  for (let i = 0; i < 4; i++) await page.settle()
  return { page, went }
}

test('the sender reads what they sent; only a refused request, of a process still open to them, can be corrected and sent again', async () => {
  const refused = requests().find((r) => r.status === 'Từ chối')!.process_instance_id
  const p = { id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận', fields: [field('title')] }
  const { page, went } = await track(timeline(refused)!, [p])
  assert.match(page.text, /Nội dung đã gửi/)
  assert.match(page.text, /Em cần nộp trước ngày 30\/12/)
  await page.click('send-again')
  assert.deepEqual(went.at(-1), ['start', { key: 'xac-nhan-sinh-vien' }])
  assert.ok(draftOf('xac-nhan-sinh-vien')!.values.title)
  assert.equal((await track(timeline(refused)!, [])).page.el('send-again'), null)
  assert.equal((await track(timeline('pi-1')!, [p])).page.el('send-again'), null)
  assert.match((await track({ ...timeline('pi-1')!, sent: null }, [p])).page.text, /Chưa đọc được nội dung đã gửi/)
})
