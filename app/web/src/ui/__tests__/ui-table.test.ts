// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../dev/mount-sfc.mts'

// The people page: a button with an id in each row.
const count = (n: MountedElement, id: string): number => Number(n.props.id === id) + n.children.reduce((sum, c) => sum + count(c, id), 0)
const top = (n: MountedElement): MountedElement => (n.parent ? top(n.parent) : n)

test('each row is drawn once, as a table on a wide screen and as a list on a phone, and follows the screen', async (t) => {
  let wide = true, tell = () => {}
  const g = globalThis as unknown as { matchMedia?: unknown }
  g.matchMedia = () => ({ get matches() { return wide }, addEventListener: (_: string, fn: () => void) => { tell = fn }, removeEventListener() {} })
  t.after(() => { delete g.matchMedia })
  const page = await mountSfc('ui/__tests__/TableWithIds.vue', {})
  const drawn = () => { const el = page.need('row-a'); return [count(top(el), 'row-a'), el.parent!.tag] }
  assert.deepEqual(drawn(), [1, 'td'])
  wide = false
  tell()
  await page.settle()
  assert.deepEqual(drawn(), [1, 'div'])
  page.unmount()
})
