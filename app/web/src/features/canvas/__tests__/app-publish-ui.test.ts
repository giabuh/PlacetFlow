// SPDX-License-Identifier: Apache-2.0
// The publish report says each thing once: one group nobody holds is one line, however many steps it takes part in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

test('the same remark about several steps is one line with their number', async () => {
  const remark = (node: string, message = 'Nhóm "Kho" chưa có ai giữ: không ai nhận được việc') => ({ level: 'warning', code: 'org-role-no-holder', message, node })
  const report = { active: null, scope: 'all', blocked: false, findings: [remark('s1'), remark('s2'), remark('s2'), remark('s3', 'Nhóm "Mua" chưa có ai giữ: không ai nhận được việc')] }
  const page = await mountSfc('features/canvas/components/AppPublishDialog.vue', { report, name: 'Kho', inline: true })
  assert.equal(page.text.split('Nhóm "Kho"').length, 2)
  assert.match(page.text, /Nhóm "Kho" chưa có ai giữ: không ai nhận được việc \(2 bước\)/)
  assert.doesNotMatch(page.text, /Nhóm "Mua"[^(]*\(\d+ bước\)/)
  assert.match(page.text, /Cần lưu ý \(2\)/)
})
