// SPDX-License-Identifier: Apache-2.0
// The start page and the page of a request name the same holder: a page that reads something newer than the list has the list read again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { requests, timeline } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, RUN, SEEN } from '../../../core/run.ts'
import { keepsUp } from '../state.ts'

const row = requests().find((r) => !r.done && !r.running && !r.taskId)!
const id = row.process_instance_id
const held = (name: string) => ({ ...timeline(id)!, guidance: { ...timeline(id)!.guidance, holder: { name } } })

async function track(now: () => object) {
  const reload = ref(0)
  let read = 0, list = [row]
  const page = await mountSfc('features/requests/RequestTrack.vue', { id, busy: '', callApi: async () => now(),
    provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [RELOAD]: reload, [NAVIGATE]: () => {}, [SEEN]: keepsUp(() => list, () => { read++; list = [{ ...row, guidance: (now() as typeof row).guidance }] }) } })
  const rest = async () => { for (let i = 0; i < 6; i++) await page.settle() }
  await rest()
  return { page, read: () => read, again: async () => { reload.value++; await rest() } }
}

test('a review that moves up to Ban Giám đốc keeps its status; the list learns of the new holder, once', async () => {
  let holder = row.guidance.holder!.name
  const t = await track(() => held(holder))
  assert.equal(t.read(), 0, 'the list says the same')
  holder = 'Ban Giám đốc'
  await t.again()
  assert.match(t.page.text, /Ban Giám đốc đang xem/)
  assert.equal(t.read(), 1)
  await t.again()
  assert.equal(t.read(), 1, 'nothing changed since')
})

test('the list was read before the review moved up, and the page only after it', async () => {
  assert.equal((await track(() => held('Ban Giám đốc'))).read(), 1)
})
