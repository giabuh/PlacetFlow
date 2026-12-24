// SPDX-License-Identifier: Apache-2.0
// The publish report says each thing once: one group nobody holds is one line, however many steps it takes part in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { graphFromTemplate } from '../model/app-workspace.ts'

const graph = graphFromTemplate(applicationTemplates.find((a) => a.id === 'nhap-kho')!, 'kho', null, ['kho', 'kho'])
const base = { graph, catalog: { roles: [], sources: [] }, tryAll: async () => ({ left: 0, rows: [] }), inline: true }

test('the same remark about several steps is one line with their number', async () => {
  const remark = (node: string, message = 'Nhóm "Kho" chưa có ai giữ: không ai nhận được việc') => ({ level: 'warning', code: 'org-role-no-holder', message, node })
  const report = { active: null, scope: 'all', blocked: false, findings: [{ level: 'warning', code: 'open-start', message: 'Mọi người có tài khoản đều tạo được hồ sơ.' }, remark('s1'), remark('s2'), remark('s2'), remark('s3', 'Nhóm "Mua" chưa có ai giữ: không ai nhận được việc')] }
  const page = await mountSfc('features/canvas/components/AppPublishDialog.vue', { ...base, report })
  assert.equal(page.text.split('Nhóm "Kho"').length, 2)
  assert.match(page.text, /Nhóm "Kho" chưa có ai giữ: không ai nhận được việc \(2 bước\)/)
  assert.doesNotMatch(page.text, /Nhóm "Mua"[^(]*\(\d+ bước\)/)
  assert.match(page.text, /Cần lưu ý \(2\)/)
})

test('what follows by itself is under Chi tiết; only pages changing says the steps stay; a blocked one shows only what to mend', async () => {
  const show = async (report: Record<string, unknown>) => (await mountSfc('features/canvas/components/AppPublishDialog.vue', { ...base, report: { active: 3, scope: 'all', blocked: false, cau: [], findings: [], ...report } })).text
  const auto = { level: 'automatic', code: 'step-new', message: 'Thêm bước.', node: 's1' }
  assert.match(await show({ findings: [auto] }), /Các bước giống bản đang dùng.*Chi tiết.*Thêm bước/s)
  assert.match(await show({ scope: 'page' }), /Chỉ các trang của ứng dụng thay đổi/)
  const blocked = await show({ blocked: true, findings: [{ level: 'block', code: 'x', message: 'Thiếu nhóm.' }] })
  assert.match(blocked, /Chưa đưa vào sử dụng được.*Thiếu nhóm/s)
  assert.doesNotMatch(blocked, /Kết quả chạy thử/)
})
