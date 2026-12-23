// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { mountSfc } from '../../../dev/mount-sfc.mts'

test('RequestTrack does not import or render FlowDiagram or its legend', () => {
  const src = readFileSync(new URL('../../features/requests/RequestTrack.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /FlowDiagram/)
  assert.doesNotMatch(src, /Chú giải sơ đồ/)
  assert.doesNotMatch(src, /Sơ đồ các bước/)
})

test('UiStepCards renders arrows between steps and labels each state clearly', async () => {
  const steps = [
    { id: 'r1', name: 'Phòng CTSV duyệt', state: 'done', by: 'canbo.ctsv', byName: 'Trần Thị Bình', at: '2026-11-04T02:30:00Z', decision: 'bo-sung', comment: 'Bạn ghi rõ phường cư trú.' },
    { id: 'r2', name: 'Phòng CTSV duyệt', state: 'current' },
    { id: 'bgd', name: 'Ban Giám đốc duyệt', state: 'maybe' },
    { id: 'issue', name: 'Cấp giấy', state: 'next', issue: true },
  ]
  const html = await renderSfc('ui/UiStepCards.vue', { steps })
  assert.match(html, /Yêu cầu bổ sung/)
  assert.match(html, /Trần Thị Bình/)
  assert.match(html, /Bạn ghi rõ phường cư trú\./)
  assert.match(html, /Đang chờ Phòng CTSV duyệt/)
  assert.match(html, /Nếu cần/)
  assert.match(html, /Hệ thống tự cấp/)
  assert.match(html, /Chưa tới/)
  assert.equal((html.match(/data-icon="arrow-right"/g) ?? []).length, 3)
  assert.equal((html.match(/data-icon="arrow-down"/g) ?? []).length, 3)
})

test('UiStepCards shows "Đang chờ bạn bổ sung" and emits supplement from "Xử lý"', async () => {
  const steps = [
    { id: 'r1', name: 'Phòng CTSV duyệt', state: 'done', byName: 'Trần Thị Bình', at: '2026-11-04T02:30:00Z', decision: 'bo-sung' },
    { id: 'sup', name: 'Bổ sung thông tin', state: 'current', supplement: true },
    { id: 'issue', name: 'Cấp giấy', state: 'next', issue: true },
  ]
  const html = await renderSfc('ui/UiStepCards.vue', { steps, taskId: 'task-supp' })
  assert.match(html, /Đang chờ bạn bổ sung/)
  assert.match(html, /Xử lý/)

  let emitted: string | null = null
  const page = await mountSfc('ui/UiStepCards.vue', { steps, taskId: 'task-supp', onSupplement: (id: string) => { emitted = id } })
  await page.press('Xử lý')
  assert.equal(emitted, 'task-supp')
})

test('UiStepCards renders a red cross on a rejected step', async () => {
  const steps = [
    { id: 'r1', name: 'Phòng CTSV duyệt', state: 'done', byName: 'Trần Thị Bình', at: '2026-11-04T09:00:00Z', decision: 'tu-choi', comment: 'Đã cấp đủ số lượng.' },
  ]
  const html = await renderSfc('ui/UiStepCards.vue', { steps })
  assert.match(html, /data-icon="x"/)
  assert.match(html, /Từ chối/)
  assert.match(html, /Đã cấp đủ số lượng\./)
  assert.doesNotMatch(html, /data-icon="arrow-right"/)
})
