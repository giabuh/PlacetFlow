// SPDX-License-Identifier: Apache-2.0
// Two start forms at once, slow answers, and values that arrive for a form somebody is already filling.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'
import { parseRoute } from '../../../core/router.ts'
import { draftOf, newDraft, startFrom } from '../start.ts'
import { forgetForms } from '../keep-forms.ts'

const process = (key: string) => ({ id: key + ':1', key, name: 'Phiếu ' + key, fields: [{ id: 'ten', name: 'Tên', type: 'string', required: false, readable: true, writable: true }], steps: [], starters: [], description: '', department: '', document: null, congKhai: null })
const [a, b] = [process('a'), process('b')]
beforeEach(() => forgetForms())
async function open(key: string, callApi: (path: string) => Promise<unknown> = async () => ({}), processes = [a, b]) {
  const went: string[] = [], errors: string[] = []
  const m = await mountSfc('features/requests/NewRequest.vue', { processKey: key, processes, loaded: true, busy: '', callApi,
    provide: { [NAVIGATE]: (name: string, params = {}) => { went.push(name + ' ' + JSON.stringify(params)) }, [REFRESH]: async () => {}, [RUN]: async (_: string, fn: () => unknown) => { try { await fn() } catch (e) { errors.push((e as Error).message) } } } })
  const settle = async () => { for (let i = 0; i < 6; i++) await m.settle() }
  await settle()
  return { m, went, errors, settle }
}
const back = parseRoute('#/ung-dung/nhap/ho-so/2')

test('an answer that comes after the form was left clears only the form that was sent, and moves nobody', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'A'
  newDraft(b)
  draftOf('b')!.values.ten = 'B đang gõ'
  const first = draftOf('a')!.requestId
  let answer = (_: unknown) => {}
  const { m, went, settle } = await open('a', () => new Promise((r) => { answer = r }))
  await m.press('Gửi đề nghị')
  m.unmount()
  const other = await open('b')
  answer({})
  await settle()
  assert.deepEqual([{ ...draftOf('a')!.values }, draftOf('a')!.requestId === first], [{}, false])
  assert.equal(other.m.need('f-ten').value, 'B đang gõ')
  assert.deepEqual(went, [])
  other.m.unmount()
})

test('a refusal that comes after the form was left names the form, and its values stay', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'A'
  let refuse = (_: unknown) => {}
  const { m, errors, settle } = await open('a', () => new Promise((_, no) => { refuse = no }))
  await m.press('Gửi đề nghị')
  m.unmount()
  refuse(apiError(409, { message: 'Đã đổi' }))
  await settle()
  assert.equal(draftOf('a')!.values.ten, 'A')
  assert.ok(errors[0]!.includes('Phiếu a') && errors[0]!.includes('Đã đổi'))
})

test('a start form that came back after a reload names the files to add again until they are there', async () => {
  const withFile = { ...a, key: 'tep', id: 'tep:1', fields: [...a.fields, { id: 'attachment', name: 'Báo giá', type: 'string', required: false, readable: true, writable: true }] }
  newDraft(withFile)
  draftOf('tep')!.again = ['attachment']
  const { m, settle } = await open('tep', undefined, [withFile])
  assert.match(m.text, /cần thêm lại: Báo giá\./)
  draftOf('tep')!.values.attachment = 'lan/x.pdf'
  await settle()
  assert.ok(!m.text.includes('cần thêm lại'))
  m.unmount()
})

test('a form with typed work asks whether to go on or to start from the record, and shows no form until then', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'Gõ rất dài'
  const lot = { id: '2', title: 'Lô 2', values: { x: 'Hai' } }
  startFrom(a, lot, { ten: 'x' }, {}, back)
  const { m, went, settle } = await open('a')
  assert.ok(!m.el('f-ten') && m.text.includes('đang có nội dung bạn điền dở'))
  await m.press('Tiếp tục nội dung đang điền')
  assert.equal(m.need('f-ten').value, 'Gõ rất dài')
  startFrom(a, lot, { ten: 'x' }, {}, back)
  await settle()
  await m.press('Quay lại')
  assert.deepEqual(went, ['appCase {"key":"nhap","id":"2"}'])
  assert.equal(draftOf('a')!.values.ten, 'Gõ rất dài')
  startFrom(a, lot, { ten: 'x' }, {}, back)
  await settle()
  await m.press('Tạo từ “Lô 2”')
  assert.equal(m.need('f-ten').value, 'Hai')
  m.unmount()
})
