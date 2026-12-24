// SPDX-License-Identifier: Apache-2.0
// A date is typed and read as day/month/year; the form gets YYYY-MM-DD, and never a date the box does not show.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { h, ref } from 'vue'
import { mountSfc, type MountSfcOptions } from '../../../dev/mount-sfc.mts'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mts'
import { dateError } from '../date.ts'

async function mount(start = '', extra: MountSfcOptions = {}) {
  const value = ref(start), done: string[] = [], told = ref('')
  const { FIELD_ERROR } = await import('../date.ts')
  const page = await mountSfc('ui/UiDate.vue', { id: 'd', modelValue: start, provide: { [FIELD_ERROR]: told }, ...extra,
    'onUpdate:modelValue': (v: string) => { value.value = v; void page.give({ modelValue: v }) }, onChange: (v: string) => { done.push(v) } })
  const box = () => page.need('d')
  const leave = async () => { (box().props.onBlur as () => void)(); await page.settle() }
  return { page, value, done, told, leave, type: (text: string) => page.input('d', text), shown: () => box().props.value, box }
}

test('every way people write a date gives the same day, and the box shows it as day/month/year once left', async () => {
  for (const typed of ['5/1/2027', '05-01-2027', '05.01.2027', '2027-01-05', ' 05 / 01 / 2027 ']) {
    const { type, value, leave, shown, done } = await mount()
    await type(typed)
    assert.equal(value.value, '2027-01-05', typed)
    await leave()
    assert.deepEqual([shown(), done], ['05/01/2027', ['2027-01-05']], typed)
  }
  assert.equal((await mount('2027-01-05')).shown(), '05/01/2027')
})

test('a date changed halfway is neither the old date nor empty, and says so once the box is left', async () => {
  const { type, value, leave, told, shown, box, done } = await mount('2027-01-05')
  await type('05/01/20')
  assert.equal(value.value, '05/01/20')
  assert.equal(told.value, '', 'not while typing')
  await leave()
  assert.match(told.value, /Ngày chưa đúng/)
  assert.deepEqual([shown(), box().props['aria-invalid'], done], ['05/01/20', 'true', ['05/01/20']])
  await type('05/01/2028')
  assert.deepEqual([value.value, told.value, box().props['aria-invalid']], ['2028-01-05', '', undefined])
  await type('')
  await leave()
  assert.deepEqual([value.value, told.value], ['', ''])
})

test('a day that does not exist is no date', async () => {
  const { type, value, leave, told } = await mount()
  await type('30/02/2027')
  await leave()
  assert.equal(value.value, '30/02/2027')
  assert.match(told.value, /Ngày chưa đúng/)
})

test('digits alone, one after the other, get their slashes; short days typed with a slash stay', async () => {
  const { type, value, shown } = await mount()
  let text = ''
  for (const digit of '05012027') { await type(text + digit); text = String(shown()) }
  assert.deepEqual([text, value.value], ['05/01/2027', '2027-01-05'])
  await type('')
  text = ''
  for (const key of '5/1/2027') { await type(text + key); text = String(shown()) }
  assert.equal(text, '5/1/2027')
  // Taking a digit away puts nothing back.
  await type('5/1/202'); await type('05/'); await type('05')
  assert.equal(shown(), '05')
})

test('a date outside the limits is told in words', async () => {
  const { type, leave, told } = await mount('', { min: '2027-01-01', max: '2027-12-31' })
  await type('31/12/2026'); await leave()
  assert.equal(told.value, 'Chọn từ ngày 01/01/2027 trở đi.')
  await type('1/1/2028'); await leave()
  assert.equal(told.value, 'Chọn đến ngày 31/12/2027 trở về trước.')
  assert.equal(dateError('2027-06-01', { min: '2027-01-01', max: '2027-12-31' }), '')
})

test('Enter counts as done, once', async () => {
  const { type, done, box, leave } = await mount()
  await type('5/1/2027')
  ;(box().props.onKeydown as (e: object) => void)({ key: 'Enter' })
  await leave()
  assert.deepEqual(done, ['2027-01-05'])
})

test('a value put there by the form replaces what was typed', async () => {
  const { page, type, leave, told, shown } = await mount()
  await type('5/1'); await leave()
  await page.give({ modelValue: '2027-04-05' })
  assert.deepEqual([shown(), told.value], ['05/04/2027', ''])
  await type('5/4'); await leave()
  await page.give({ modelValue: '' })
  assert.deepEqual([shown(), told.value], ['', ''])
})

test('the text box carries the id, the name and the errors of its field; the class stays outside', async () => {
  const html = await renderSfc('ui/UiField.vue', { id: 'd', label: 'Ngày', error: 'Thiếu ngày' }, { default: ({ attrs }: { attrs: object }) => h(UiDate, { id: 'd', class: 'w-40', ...attrs }) })
  const box = tagWith(html, 'id="d"')
  for (const part of ['aria-invalid="true"', 'aria-describedby="d-error"', 'inputmode="numeric"', 'placeholder="ngày/tháng/năm"', 'type="text"']) assert.ok(box.includes(part), part)
  assert.doesNotMatch(box, /w-40/)
  assert.match(tagWith(await renderSfc('ui/UiDate.vue', { id: 'd', disabled: true }), 'id="d"'), /disabled/)
})

test('the calendar is a named button where the browser has one, and picking a day fills the box', async (t) => {
  assert.equal((await mount()).page.find((p) => p['aria-label'] === 'Chọn ngày trên lịch'), null)
  const had = globalThis.HTMLInputElement
  globalThis.HTMLInputElement = class { showPicker() {} } as unknown as typeof HTMLInputElement
  t.after(() => { globalThis.HTMLInputElement = had })
  const { page, value, shown, done } = await mount('2027-01-05')
  await page.settle()
  const native = page.find((p) => p.type === 'date')! as unknown as { value: string; showPicker: () => void; props: Record<string, (e?: object) => void> }
  let opened = ''
  native.showPicker = () => { opened = native.value }
  ;(page.find((p) => p['aria-label'] === 'Chọn ngày trên lịch')!.props.onClick as () => void)()
  assert.equal(opened, '2027-01-05')
  native.value = '2027-02-01'
  native.props.onChange!()
  await page.settle()
  assert.deepEqual([value.value, shown(), done], ['2027-02-01', '01/02/2027', ['2027-02-01']])
})

const { default: UiDate } = await import(new URL('../UiDate.vue', import.meta.url) as unknown as string)
