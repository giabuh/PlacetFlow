// SPDX-License-Identifier: Apache-2.0
// The list of published versions: when and by whom, where the server knows it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

test('a version says when it was published and by whom, and an older one stays silent about what is not known', async () => {
  const base = { scope: 'all', name: 'Nhập kho', version: '1.0.0', steps: ['Kiểm đếm'], pages: [], groups: { managers: [], starters: null } }
  const page = await mountSfc('features/canvas/components/AppHistory.vue', { inline: true, compare: async () => ({}), groupName: (x: string) => x,
    history: { active: 3, revision: 3, pending: null, releases: [
      { ...base, revision: 3, published_at: '2026-12-02T03:05:00Z', published_by: 'Trần Bình' },
      { ...base, revision: 2, published_at: '2026-12-01T03:05:00Z', published_by: null },
      { ...base, revision: 1, published_at: null, published_by: null }] } })
  assert.match(page.text, /Bản 3.*Xuất bản lúc .*02\/12.* bởi Trần Bình.*Bản 2.*Xuất bản lúc .*01\/12.*Bản 1/)
  assert.equal(page.text.match(/Xuất bản lúc/g)!.length, 2)
  assert.equal(page.text.match(/ bởi /g)!.length, 1)
  assert.doesNotMatch(page.text, /null|undefined/)
  page.unmount()
})
