// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { taskDetail } from '../../../../dev/fixtures.ts'

test('attachment field shows Chọn tệp when empty and lets the user remove an uploaded file', async () => {
  const fields = [{ id: 'attachment', name: 'Báo giá', type: 'string', writable: true, readable: true, required: false }]
  let latest: Record<string, string> = { attachment: '11111111-1111-4111-8111-111111111111/bao-gia.pdf' }
  const page = await mountSfc('features/requests/Fields.vue', {
    fields,
    modelValue: latest,
    'onUpdate:modelValue': (next: Record<string, string>) => { latest = next },
  } as Parameters<typeof mountSfc>[1]) as MountedPage

  assert.match(page.text, /Đổi tệp/)
  assert.match(page.text, /Đã tải lên: bao-gia\.pdf/)
  assert.match(page.text, /Xóa tệp/)

  const fileInput = page.need('f-attachment')
  fileInput.value = 'C:\\fakepath\\bao-gia.pdf'

  await page.press('Xóa tệp')
  assert.equal(latest.attachment, '')
  assert.equal(fileInput.value, '')
  page.unmount()

  const emptyPage = await mountSfc('features/requests/Fields.vue', {
    fields: [{ ...fields[0], hint: 'Cần đính kèm báo giá chi tiết từ nhà cung cấp.' }],
    modelValue: { attachment: '' },
  } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.match(emptyPage.text, /Chọn tệp/)
  assert.match(emptyPage.text, /Cần đính kèm báo giá chi tiết từ nhà cung cấp\./)
  assert.doesNotMatch(emptyPage.text, /Đã tải lên:/)
  assert.doesNotMatch(emptyPage.text, /Xóa tệp/)
  emptyPage.unmount()
})

test('supplement task in TaskDetail lets the user remove an existing attachment and submit empty', async () => {
  const base = taskDetail('task-supp')
  const task = {
    ...base,
    form: [
      ...base.form,
      { id: 'attachment', name: 'Báo giá', type: 'string', writable: true, readable: true, required: false, value: '22222222-2222-4222-8222-222222222222/old.pdf' },
    ],
  }
  const posted: unknown[] = []
  const callApi = async (_path: string, init: { body?: unknown } = {}) => {
    posted.push(init.body)
    return { ok: true }
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.match(page.text, /Đã tải lên: old\.pdf/)
  await page.press('Xóa tệp')
  assert.doesNotMatch(page.text, /Đã tải lên: old\.pdf/)
  assert.match(page.text, /Chọn tệp/)
  const form = page.find((p) => typeof p.onSubmit === 'function')!
  await (form.props.onSubmit as (e: { preventDefault(): void }) => Promise<void>)({ preventDefault() {} })
  await page.settle()
  assert.equal((posted[0] as { values: Record<string, string> }).values.attachment, '')
  page.unmount()
})

test('staff submission focuses the first invalid field, recovers and sends once during repeated submits', async () => {
  const task = taskDetail('task-staff-0')
  const posts: unknown[] = []
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '',
    callApi: async (_path: string, init: { body?: unknown } = {}) => {
      if (init.body) posts.push(init.body)
      return null
    },
  })
  await page.press('Hoàn thành')
  assert.equal(page.focused, 'f-lop')
  assert.equal(page.need('f-lop').props['aria-invalid'], 'true')
  assert.match(page.text, /Vui lòng điền tên lớp/)
  assert.equal(posts.length, 0)
  page.unmount()

  const ready = { ...task, form: task.form.map((f) => ({ ...f, value: f.id === 'lop' ? 'A1' : '3' })) }
  const filled = await mountSfc('features/requests/TaskDetail.vue', { task: ready, busy: '',
    callApi: async (_path: string, init: { body?: unknown } = {}) => {
      if (init.body) posts.push(init.body)
      return null
    },
  })
  await Promise.all([filled.press('Hoàn thành'), filled.press('Hoàn thành')])
  assert.deepEqual(posts, [{ values: { lop: 'A1', soBuoi: '3' } }])
  filled.unmount()
})

test('a deadline that is past says so by its field', async () => {
  const fields = [{ id: 'han', name: 'Ngày hoàn ứng', type: 'date', notPast: true, writable: true, readable: true, required: true }]
  const page = await mountSfc('features/requests/Fields.vue', { fields, modelValue: { han: '2020-01-03' } } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.match(String(page.need('f-han').props.min), /^20\d\d-\d\d-\d\d$/)
  ;(page.need('f-han').props.onBlur as (e: unknown) => void)({ target: { validity: { badInput: true } } })
  await page.settle()
  assert.match(page.text, /Ngày hoàn ứng phải từ hôm nay trở đi\./)
  page.unmount()
})

test('a date is picked in a date box, and one typed halfway says so', async () => {
  const fields = [{ id: 'tuNgay', name: 'Từ ngày', type: 'date', writable: true, readable: true, required: true }, { id: 'denNgay', name: 'Đến ngày', type: 'date', writable: true, readable: true, required: false }]
  let latest: Record<string, string> = { tuNgay: '', denNgay: '' }
  const page = await mountSfc('features/requests/Fields.vue', { fields, modelValue: latest, 'onUpdate:modelValue': (next: Record<string, string>) => { latest = next } } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.deepEqual(page.need('f-tuNgay').parent!.children.filter((n) => n.tag === 'input').map((n) => n.props.type), ['date'])
  // The browser reports half a date as no value with badInput: without a word it would be left out of what is sent.
  const leave = (badInput: boolean) => { (page.need('f-denNgay').props.onBlur as (e: unknown) => void)({ target: { validity: { badInput } } }); return page.settle() }
  await leave(true)
  assert.match(page.text, /Chọn đủ ngày, tháng, năm có thật\./)
  await leave(false)
  assert.doesNotMatch(page.text, /Chọn đủ/)
  page.unmount()
  // What was picked is repeated in words: the box itself may read month first.
  const picked = await mountSfc('features/requests/Fields.vue', { fields, modelValue: { tuNgay: '2027-01-03', denNgay: '' } } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.match(picked.text, /Chủ nhật, 03\/01\/2027/)
  picked.unmount()
})
