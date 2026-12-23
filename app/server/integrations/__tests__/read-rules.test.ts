// SPDX-License-Identifier: Apache-2.0
// What leaves for the team chat and the webhook is bound by what the step it speaks of may read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createNotifier } from '../chat-notify.ts'
import { createWebhook } from '../webhook.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { MattermostClient } from '../types.ts'
import { CASE, KEY, LABEL, OPEN_DEF, RULED_DEF, SECRET, shownOf } from '../../../test/support/read-rules.ts'

const url = 'http://dx'
const now = () => Date.parse('2026-12-22T03:00:00Z')
const variables = Object.entries({ title: SECRET, initiator: 'SECRET-sender', soTien: 777, donVi: 'SECRET-unit', fieldMeanings: 'soTien=amount, donVi=unit' }).map(([name, value]) => ({ name, value }))
const task = (o: Record<string, unknown> = {}) => ({ id: 't1', name: 'Kiểm tra', taskDefinitionKey: 'kiem', processInstanceId: CASE, processDefinitionId: RULED_DEF, variables, ...o })

function gateway({ fresh = [], late = [], ended = [] }: { fresh?: unknown[]; late?: unknown[]; ended?: unknown[] }) {
  const written: { key: string; message?: string; body?: string }[] = []
  const gw = async <T = unknown>(_svc: string, path: string, opts: GwOptions = {}): Promise<T> => {
    const answer = (): unknown => {
      if (path === '/workflow/query/tasks') return { data: Object.hasOwn(opts.body as object, 'createdBefore') ? late : fresh }
      if (path === '/workflow/query/historic-process-instances') return { data: ended }
      if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'nhom-kiem' }]
      if (path.startsWith('/workflow/repository/process-definitions')) return { data: [{ key: KEY, name: 'Quy trình mẫu' }] }
      if (opts.method === 'POST' && path.endsWith('_outbox')) { written.push(...opts.body as typeof written); return null }
      if (path.includes('_outbox?select=key&limit=1')) return [{ key: 'before' }]
      return []
    }
    return answer() as T
  }
  return { gw, written }
}

async function chat(work: Parameters<typeof gateway>[0], reads?: string[]) {
  const { gw, written } = gateway(work)
  const n = createNotifier({ mm: (async () => null) as MattermostClient, gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, now, log: { warn() {} },
    levelsFor: async (_user, tasks) => new Map(tasks.map((x) => [x.id, { level: 'cao' }])), shown: shownOf({ reads }) })
  await n.collect()
  return written.map((r) => r.message!)
}

test('a room hears of a case only what its step may read', async () => {
  const [fresh, late] = await chat({ fresh: [task()], late: [task({ id: 't2' })] })
  assert.equal(fresh, `Việc mới: **${LABEL}** đang chờ ở bước *Kiểm tra*. [Mở việc](http://dx/#/viec/t1)`)
  assert.equal(late, `Chờ quá 3 ngày: **${LABEL}** vẫn chờ ở bước *Kiểm tra*. [Mở việc](http://dx/#/viec/t2)`)
})

test('a title the step may read is shown, the rest is not', async () => {
  const [message] = await chat({ fresh: [task()] }, ['title'])
  assert.equal(message, `Việc mới: **${SECRET}** đang chờ ở bước *Kiểm tra*. [Mở việc](http://dx/#/viec/t1)`)
})

test('the rules are those of the version the case runs on, not the newest', async () => {
  const [message] = await chat({ fresh: [task({ processDefinitionId: OPEN_DEF })] })
  assert.equal(message, `Việc mới: **${SECRET}** đang chờ ở bước *Kiểm tra* · Người gửi: SECRET-sender · Mức tác động: **Cao**. [Mở việc](http://dx/#/viec/t1)`)
})

test('a direct message to the person a restricted step is given to is bound too; their own request is not', async () => {
  const [one] = await chat({ fresh: [task({ assignee: 'an' })] })
  assert.doesNotMatch(one, /SECRET|Mức tác động/)
  const [own] = await chat({ ended: [{ id: CASE, processDefinitionId: RULED_DEF, endActivityId: 'end-approved', variables }] })
  assert.match(own, /^Hồ sơ \*\*SECRET-title\*\* đã hoàn thành/)
})

async function webhook(work: Parameters<typeof gateway>[0], reads?: string[]) {
  const { gw, written } = gateway(work)
  await createWebhook({ gw, bffToken: async () => 'svc', config: { url: 'https://nhan.example/x', secret: 's' }, url, now, log: { warn() {} }, shown: shownOf({ reads }) }).collect()
  return written.map((r) => JSON.parse(r.body!).data as Record<string, unknown>)
}

const over = (id: string, end: Record<string, unknown>) => ({ id, processDefinitionId: OPEN_DEF, endActivityId: null, variables: [{ name: 'title', value: id }, { name: 'initiator', value: 'an' }, { name: 'comment', value: 'Ý kiến cũ' }], ...end })
const ends = [over('gui-loi', { deleteReason: 'loi' }), over('huy', { deleteReason: 'huy' }), over('rut', { deleteReason: 'rut-lai' }), over('la', { endActivityId: 'end' }), over('khong', { endActivityId: 'end-rejected' }), over('duoc', { endActivityId: 'end-approved' })]

test('a case nobody decided is cancelled or withdrawn, never refused, and one whose sending failed is not spoken of', async () => {
  assert.deepEqual(await chat({ ended: ends }), [
    'Hồ sơ **huy** đã hủy. [Xem hồ sơ](http://dx/#/de-nghi/huy)',
    'Hồ sơ **rut** đã được rút lại. [Xem hồ sơ](http://dx/#/de-nghi/rut)',
    'Hồ sơ **la** đã hủy. [Xem hồ sơ](http://dx/#/de-nghi/la)',
    'Hồ sơ **khong** bị từ chối. Lý do: Ý kiến cũ [Xem hồ sơ](http://dx/#/de-nghi/khong)',
    'Hồ sơ **duoc** đã hoàn thành. [Xem hồ sơ](http://dx/#/de-nghi/duoc)'])
  assert.deepEqual((await webhook({ ended: ends })).map((d) => [d.title, d.outcome]),
    [['huy', 'cancelled'], ['rut', 'withdrawn'], ['la', 'cancelled'], ['khong', 'rejected'], ['duoc', 'approved']])
})

test('the webhook sends the title, amount and unit only when the step may read them', async () => {
  const ended = { id: CASE, processDefinitionId: RULED_DEF, endActivityId: 'end-approved', variables }
  const [waiting, done] = await webhook({ fresh: [task()], ended: [ended] })
  for (const data of [waiting, done]) {
    assert.equal(data.title, LABEL)
    assert.doesNotMatch(JSON.stringify(data), /SECRET|777/)
  }
  const [amount] = await webhook({ fresh: [task()] }, ['soTien'])
  assert.deepEqual([amount.title, amount.amount, amount.unit], [LABEL, 777, undefined])
  const [old] = await webhook({ fresh: [task({ processDefinitionId: OPEN_DEF })] })
  assert.deepEqual([old.title, old.amount, old.unit], [SECRET, 777, 'SECRET-unit'])
})
