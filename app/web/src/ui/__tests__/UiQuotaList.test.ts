// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { mountSfc, type MountedElement } from '../../../dev/mount-sfc.mts'

const render = (quotas: unknown[], props: Record<string, unknown> = {}) => renderSfc('ui/UiQuotaList.vue', { quotas, ...props })
const q = (unit: string, used: number, limit: number, code: string | null = null) => ({ ...(code && { code }) as { code?: string }, unit, used, limit, left: limit - used })

test('a unit with room: blue bar, short gon() + %, full money in title and aria-label, no warning', async () => {
  const html = await render([q('Khoa CNTT', 7000000, 40000000, 'cntt')])
  assert.match(html, /id="dinh-muc-cntt"/)
  assert.match(html, /bg-blue/)
  assert.match(html, /17\.5%/)
  assert.match(html, /7 tr \/ 40 tr/)
  assert.match(html, /18%/)
  assert.match(html, /title="7\.000\.000 đ \/ 40\.000\.000 đ"/)
  assert.match(html, /aria-label="[^"]*7\.000\.000 đ \/ 40\.000\.000 đ/)
  assert.ok(html.includes('Còn lại 33.000.000 đ'))
  assert.ok(!html.includes('Vượt') && !html.includes('trên 80%'))
})

test('from 80% used the bar turns amber and says so; past the limit it turns red and says by how much', async () => {
  const near = await render([q('Phòng QTVT', 29200000, 30000000)])
  assert.match(near, /bg-amber/)
  assert.ok(near.includes('Đã dùng trên 80% hạn mức'))
  const over = await render([q('Phòng HCTH', 55000000, 50000000)])
  assert.match(over, /bg-red/)
  assert.ok(over.includes('Vượt hạn mức 5.000.000 đ'))
  assert.match(over, /width:100%/)
})

test('clickable number button emits source and carries the amounts in its aria-label', async () => {
  const picked: (string | undefined)[] = []
  const item = q('Phòng Hành chính - Tổng hợp', 1800000, 50000000, 'hcth')
  const page = await mountSfc('ui/UiQuotaList.vue', { quotas: [item], onSource: (x: { code?: string }) => picked.push(x.code) })
  const btn = page.find((p) => p.type === 'button')
  assert.ok(btn, 'expected a clickable number button')
  assert.equal(btn.props.title, '1.800.000 đ / 50.000.000 đ')
  assert.match(btn.props['aria-label'] as string, /Phòng Hành chính - Tổng hợp: đã dùng.*1\.800\.000 đ \/ 50\.000\.000 đ.*4%/)
  ;(btn.props.onClick as (e: { target: MountedElement }) => void)({ target: btn })
  await page.settle()
  assert.deepEqual(picked, ['hcth'])
})

test('no quota: the empty line', async () => {
  assert.ok((await render([])).includes('Chưa có ngân sách.'))
})
