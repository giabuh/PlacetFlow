// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../dev/mount-sfc.mts'
import { placeMenu } from '../menu-place.ts'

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

test('a menu stays on a phone whatever its button and its entries are', () => {
  const PHONE = { width: 390, height: 844 }
  const at = (right: number, width: number, top = 100) => { const p = placeMenu({ top, right, bottom: top + 40 }, { width, height: 200 }, PHONE); return [parseInt(p.left), parseInt(p.left) + Math.min(width, parseInt(p.maxWidth))] }
  assert.deepEqual(at(386, 208), [178, 386], 'under its button')
  assert.deepEqual(at(150, 208), [4, 212], 'a button at the left: the menu starts at the edge')
  assert.deepEqual(at(300, 900), [4, 386], 'a very long entry takes the screen and a second line')
  const low = placeMenu({ top: 760, right: 386, bottom: 800 }, { width: 208, height: 200 }, PHONE)
  assert.deepEqual([low.bottom, low.top], ['88px', undefined], 'no room below: above the button')
})
