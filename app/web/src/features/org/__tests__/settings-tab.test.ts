// SPDX-License-Identifier: Apache-2.0
// The template hub sends people to #/cai-dat?tab=pack.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'
import { RUN, ROUTE } from '../../../core/run.ts'
import { kept } from '../pack.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
const ALL = ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh']
const hidden = async (query: Record<string, string>, roles: string[]) => {
  kept.tab.value = 'org'
  const html = await renderSfc('features/org/Settings.vue', { busy: '', roles }, {}, { [RUN]: () => {}, [ROUTE]: ref({ name: 'settings', params: {}, query }) })
  return tagWith(html, 'id="settings-panel-org"').includes(' hidden')
}

test('?tab=pack opens the pack installer, and only for whoever may install', async () => {
  assert.equal(await hidden({ tab: 'pack' }, ALL), true)
  assert.equal(await hidden({}, ALL), false)
  assert.equal(await hidden({ tab: 'khac' }, ALL), false)
  assert.equal(await hidden({ tab: 'pack' }, ['ban-giam-doc']), false)
})
