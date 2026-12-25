// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderSfc } from '../../../dev/render-sfc.mts'

test('RequestTrack does not import or render FlowDiagram or its legend', () => {
  const src = readFileSync(new URL('../../features/requests/RequestTrack.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /FlowDiagram/)
  assert.doesNotMatch(src, /Chú giải sơ đồ/)
  assert.doesNotMatch(src, /Sơ đồ các bước/)
})

test('UiStepCards labels each state clearly, and shows nobody by their login', async () => {
  const steps = [
    { id: 'r1', name: 'Phòng CTSV duyệt', state: 'done', by: 'canbo.ctsv', byName: 'Trần Thị Bình', at: '2026-11-04T02:30:00Z', decision: 'bo-sung', comment: 'Bạn ghi rõ phường cư trú.' },
    { id: 'r0', name: 'Khoa duyệt', state: 'done', by: 'canbo.ctsv', at: '2026-11-04T01:30:00Z', decision: 'duyet', exception: 'Cần gấp cho kỳ thi.' },
    { id: 'r2', name: 'Phòng CTSV duyệt', state: 'current' },
    { id: 'bgd', name: 'Ban Giám đốc duyệt', state: 'maybe' },
    { id: 'issue', name: 'Cấp giấy', state: 'next', issue: true },
  ]
  const html = await renderSfc('ui/UiStepCards.vue', { steps })
  assert.match(html, /Yêu cầu bổ sung/)
  assert.match(html, /Trần Thị Bình/)
  assert.match(html, /Bạn ghi rõ phường cư trú\./)
  assert.match(html, /Vẫn duyệt vì: “Cần gấp cho kỳ thi\.”/)
  assert.match(html, /Đang ở bước này/)
  assert.match(html, /Chỉ khi cần/)
  assert.match(html, /Hệ thống tự cấp/)
  assert.doesNotMatch(html, /canbo\.ctsv/)
})

test('UiStepCards says when the open step waits for the reader', async () => {
  const steps = [{ id: 'sua', name: 'Sửa phiếu', state: 'current' }, { id: 'issue', name: 'Cấp giấy', state: 'next', issue: true }]
  const corrects = [{ id: 'sua', name: 'Bổ sung', state: 'current', supplement: true }]
  assert.match(await renderSfc('ui/UiStepCards.vue', { steps, mine: true }), /Đang chờ bạn</)
  assert.doesNotMatch(await renderSfc('ui/UiStepCards.vue', { steps }), /Đang chờ bạn/)
  assert.match(await renderSfc('ui/UiStepCards.vue', { steps: corrects, mine: true }), /Đang chờ bạn bổ sung/)
  assert.match(await renderSfc('ui/UiStepCards.vue', { steps: corrects }), /Đang chờ bổ sung/)
})

test('a step ahead says who will be asked, and when', async () => {
  const html = await renderSfc('ui/UiStepCards.vue', { steps: [{ id: 'a', name: 'Trưởng phòng duyệt', state: 'maybe', who: 'Trưởng đơn vị của bạn' }, { id: 'b', name: 'Ban Giám đốc duyệt', state: 'maybe', who: 'Ban Giám đốc', when: 'khi vượt 50.000.000 đ' }, { id: 'c', name: 'Chi tiền', state: 'next', who: 'Phòng Kế toán' }] })
  assert.match(html, /Trưởng đơn vị của bạn, chỉ khi cần[\s\S]*Ban Giám đốc duyệt[\s\S]*Khi vượt 50\.000\.000 đ[\s\S]*Chưa tới · Phòng Kế toán/)
})

test('what the sender answered is a step of its own, in their words', async () => {
  const steps = [{ id: 's', name: 'Bổ sung đề nghị', state: 'done', supplement: true, byName: 'Bạn', at: '2026-11-04T09:00:00Z' }]
  assert.match(await renderSfc('ui/UiStepCards.vue', { steps }), /Bổ sung đề nghị[\s\S]*Bạn đã bổ sung</)
  assert.match(await renderSfc('ui/UiStepCards.vue', { steps: [{ ...steps[0], byName: undefined }] }), />Đã bổ sung</)
})

test('UiStepCards renders a red cross on a rejected step', async () => {
  const steps = [
    { id: 'r1', name: 'Phòng CTSV duyệt', state: 'done', byName: 'Trần Thị Bình', at: '2026-11-04T09:00:00Z', decision: 'tu-choi', comment: 'Đã cấp đủ số lượng.' },
  ]
  const html = await renderSfc('ui/UiStepCards.vue', { steps })
  assert.match(html, /data-icon="x"/)
  assert.match(html, /Từ chối/)
  assert.match(html, /Đã cấp đủ số lượng\./)
})
