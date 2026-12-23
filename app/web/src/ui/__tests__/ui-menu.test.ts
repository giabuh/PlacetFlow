// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../dev/mount-sfc.mts'

const items = [{ id: 'edit', label: 'Sửa' }, { id: 'off', label: 'Khóa', disabled: true }, { id: 'drop', label: 'Xóa', danger: true }]
const open = async () => {
  const picked: string[] = []
  const page = await mountSfc('ui/UiMenu.vue', { label: 'Thao tác khác với Nghỉ phép', items, onPick: (id: string) => picked.push(id) })
  const button = () => page.find((p) => p['aria-label'] === 'Thao tác khác với Nghỉ phép' && p['aria-haspopup'])!
  const toggle = async () => { (button().props.onClick as () => void)(); await page.settle() }
  return { page, picked, button, toggle }
}

test('the menu opens from its button, says so, and closes once something is chosen', async () => {
  const { page, picked, button, toggle } = await open()
  assert.equal(button().props['aria-expanded'], 'false')
  assert.doesNotMatch(page.text, /Sửa/)
  await toggle()
  assert.equal(button().props['aria-expanded'], 'true')
  assert.equal(page.find((p) => p['data-item'] === 'off')!.props.disabled, true)
  await page.press('Xóa')
  assert.deepEqual(picked, ['drop'])
  assert.doesNotMatch(page.text, /Xóa/)
})

test('Esc closes the menu and goes no further, so a dialog under it stays', async () => {
  const { page, picked, toggle } = await open()
  await toggle()
  let stopped = false
  const menu = page.find((p) => p.role === 'menu')!
  ;(menu.props.onKeydown as (e: object) => void)({ key: 'Escape', preventDefault() {}, stopPropagation() { stopped = true } })
  await page.settle()
  assert.deepEqual([stopped, picked, page.find((p) => p.role === 'menu')], [true, [], null])
})
