// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../../dev/mount-sfc.mts'
import { config } from '../../../core/terms.ts'

const START = 'features/canvas/components/StartCard.vue'

test('the start emits its ways; the assistant gets a description only when it is one', async () => {
  const seen: unknown[] = []
  const page = await mountSfc(START, { spec: null, onDescribe: (x: unknown) => seen.push(['describe', x]), onBlank: () => seen.push(['blank']), onFiles: (x: unknown) => seen.push(['files', x]) })
  await page.input('start-search', 'nghỉ phép')
  await page.click('start-describe-go')
  await page.input('start-search', '  Nghỉ phép: nhân viên gửi,\ttrưởng nhóm ${x} duyệt  ')
  await page.click('start-describe-go')
  await page.click('start-blank')
  const input = page.need('start-files') as MountedElement & { click?: () => void }
  assert.equal(input.props.accept, '.zip,.xml,.dmn')
  assert.equal(input.props['aria-label'], 'Chọn tệp')
  assert.ok('multiple' in input.props)
  let opened = 0
  input.click = () => { opened++ }
  await page.click('start-pick')
  assert.equal(opened, 1)
  const target = { files: ['a.zip'], value: 'a.zip' };
  (input.props.onChange as (e: unknown) => void)({ target })
  assert.equal(target.value, '');
  (page.need('start-drop').props.onDrop as (e: unknown) => void)({ preventDefault() {}, dataTransfer: { files: ['b.xml'] } })
  assert.deepEqual(seen, [['describe', ''], ['describe', 'Nghỉ phép: nhân viên gửi, trưởng nhóm $ {x} duyệt'], ['blank'], ['files', ['a.zip']], ['files', ['b.xml']]])
})

test('without a model on the server the AI is not offered', async () => {
  const before = config.value
  config.value = { ...before, ai: false }
  try {
    const opened: unknown[] = []
    const page = await mountSfc(START, { spec: null, onApp: (id: string) => opened.push(id) })
    assert.equal(page.el('start-describe-go') === null, true)
    // Nothing reads a sentence here, so the box is a search and Enter opens what it found.
    assert.match(page.text, /Tìm mẫu\s*Chọn một mẫu gần giống, rồi sửa các bước\./)
    assert.doesNotMatch(page.text, /Bạn muốn làm/)
    const enter = () => (page.need('start-search').props.onKeydown as (e: unknown) => void)({ key: 'Enter', preventDefault() {}, isComposing: false })
    enter()
    await page.input('start-search', 'nghi phep')
    enter()
    assert.deepEqual(opened, ['nghi-phep'])
    await page.input('start-search', 'zzzz')
    assert.doesNotMatch(page.text, /AI/)
  } finally { config.value = before }
})

test('everything that comes from a file stands behind one "Mở từ tệp", an application package only where it can be installed', async () => {
  const open = async (canInstall: boolean) => {
    let installs = 0
    const page = await mountSfc('features/canvas/components/StartCard.vue', { spec: null, canInstall, onInstall: () => installs++ })
    const behind = (id: string) => { let n: MountedElement | null = page.need(id); while (n && n.tag !== 'details') n = n.parent; return !!n }
    return { page, behind, installs: () => installs }
  }
  const full = await open(true)
  for (const id of ['start-install', 'start-drop', 'start-files', 'start-pick']) assert.ok(full.behind(id), id)
  for (const id of ['start-app-nhap-kho', 'start-blank', 'start-search']) assert.ok(!full.behind(id), id)
  await full.page.click('start-install')
  assert.equal(full.installs(), 1)
  const files = await open(false)
  assert.equal(files.page.el('start-install') === null, true)
  assert.ok(files.behind('start-pick'))
})

test('one list of templates, leave and purchases first; typing narrows it without accents', async () => {
  const seen: unknown[] = []
  const templates = [{ id: 'mua-sam', name: 'Mua sắm', description: 'Đề nghị mua hàng' }, { id: 'nghi-phep-cu', name: 'Nghỉ phép', description: 'Trùng tên' }]
  const page = await mountSfc(START, { spec: null, templates, onApp: (id: string) => seen.push(['app', id]), onTemplate: (id: string) => seen.push(['template', id]) })
  const order = ['Nghỉ phép', 'Mua sắm', 'Tuyển sinh'].map((s) => page.text.indexOf(s))
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
  assert.doesNotMatch(page.text, /Trùng tên/)
  await page.input('start-search', 'tôi muốn làm đơn xin nghi phep, trưởng phòng duyệt')
  assert.ok(page.el('start-app-nghi-phep'))
  assert.equal(page.el('start-app-nhap-kho') === null, true)
  await page.click('start-app-nghi-phep')
  await page.input('start-search', 'mua hang')
  await page.click('start-template-mua-sam')
  assert.deepEqual(seen, [['app', 'nghi-phep'], ['template', 'mua-sam']])
  await page.input('start-search', 'phóng tên lửa')
  assert.match(page.text, /Chưa có mẫu nào giống vậy/)
  assert.ok(page.el('start-blank'))
})
