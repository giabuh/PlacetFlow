// SPDX-License-Identifier: Apache-2.0
// The state beside each application follows what the draft holds, not its revision number, which a rollback moves too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

test('a rollback nobody edited after shows no newer draft; an edit does', async () => {
  const app = { id: 'a', name: 'Kho', kind: 'app', active: 1, revision: 3 }
  const state = async (edited: boolean) => (await mountSfc('features/canvas/components/AppList.vue', { apps: [{ ...app, edited }] })).text
  assert.match(await state(false), /Đang dùng bản 1$/)
  assert.match(await state(true), /Đang dùng bản 1 · có bản nháp mới hơn/)
})
