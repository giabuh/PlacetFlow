// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createWebhook as webhookWith, eventsFor as eventsOf, signature, startWebhook, webhookConfig, webhookStatus } from '../webhook.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ChatEndedInstance, ChatTask, WebhookOutboxRow } from '../types.ts'
import { noRules, unruled } from '../../../test/support/shown.ts'

const eventsFor = ({ tasks, ended, ...rest }: Omit<Parameters<typeof eventsOf>[0], 'tasks' | 'ended'> & { tasks?: ChatTask[]; ended?: ChatEndedInstance[] }) =>
  eventsOf({ ...rest, tasks: unruled(tasks), ended: unruled(ended) })
const createWebhook = (opts: Omit<Parameters<typeof webhookWith>[0], 'shown'>) => webhookWith({ ...opts, shown: noRules })

const url = 'http://dx'
const vars = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))
const config = { url: 'https://n8n.example/hook', secret: 's3cret' }
// A spending request: the amount and the charged unit are known through the field meanings.
const SPEND = { title: 'Mua máy in', initiator: 'nv.mkt', soTien: 12_000_000, donVi: 'mkt', sdt: '0901234567',
  fieldMeanings: 'soTien=amount, donVi=unit' }

test('signature is the HMAC-SHA256 of the exact body, hex, behind sha256=', () => {
  assert.equal(signature('k', '{"a":1}'), `sha256=${createHmac('sha256', 'k').update('{"a":1}').digest('hex')}`)
})

test('webhookConfig: off without a URL or a secret, HTTPS only unless plain HTTP is allowed for a local demo', () => {
  assert.equal(webhookConfig({}), null)
  assert.equal(webhookConfig({ WEBHOOK_URL: 'https://a.example' }), null)
  assert.deepEqual(webhookConfig({ WEBHOOK_URL: 'https://a.example/x', WEBHOOK_SECRET: 's' }), { url: 'https://a.example/x', secret: 's' })
  assert.match(webhookConfig({ WEBHOOK_URL: 'http://nodered:1880/placetflow', WEBHOOK_SECRET: 's' })!.off!, /HTTPS/)
  assert.equal(webhookConfig({ WEBHOOK_URL: 'http://nodered:1880/placetflow', WEBHOOK_SECRET: 's', WEBHOOK_ALLOW_HTTP: 'true' })!.url, 'http://nodered:1880/placetflow')
  assert.match(webhookConfig({ WEBHOOK_URL: 'ftp://a', WEBHOOK_SECRET: 's', WEBHOOK_ALLOW_HTTP: 'true' })!.off!, /HTTPS/)
  assert.match(webhookConfig({ WEBHOOK_URL: 'không phải link', WEBHOOK_SECRET: 's' })!.off!, /hợp lệ/)
  assert.equal(startWebhook({ env: {}, log: { warn() {} } }), null)
})

test('eventsFor: a review task, a supplement and an ending, with the amount and unit but no other field', () => {
  const rows = eventsFor({ url, org: 'Công ty A', at: '2026-11-08T03:00:00.000Z', names: new Map([['mua-sam', 'Đề nghị mua sắm']]),
    tasks: [
      { id: 't1', name: 'Trưởng phòng duyệt', processInstanceId: 'p1', processDefinitionId: 'mua-sam:3:x', variables: vars(SPEND) },
      { id: 't2', name: 'Bổ sung', processInstanceId: 'p2', processDefinitionId: 'mua-sam:3:x', assignee: 'nv.mkt', variables: vars(SPEND) },
    ],
    ended: [{ id: 'p3', processDefinitionId: 'nghi-phep:1:y', endActivityId: 'end-rejected', variables: vars({ title: 'Nghỉ phép', initiator: 'a' }) }] })
  assert.deepEqual(rows.map((r) => [r.key, r.event]),
    [['ho-so.can-duyet:t1', 'ho-so.can-duyet'], ['ho-so.can-bo-sung:t2', 'ho-so.can-bo-sung'], ['ho-so.ket-thuc:p3', 'ho-so.ket-thuc']])
  assert.deepEqual(JSON.parse(rows[0].body), { id: 'ho-so.can-duyet:t1', event: 'ho-so.can-duyet', at: '2026-11-08T03:00:00.000Z', org: 'Công ty A',
    data: { processKey: 'mua-sam', process: 'Đề nghị mua sắm', title: 'Mua máy in', amount: 12_000_000, unit: 'mkt', step: 'Trưởng phòng duyệt', link: 'http://dx/#/viec/t1' } })
  assert.equal(JSON.parse(rows[1].body).data.link, 'http://dx/#/de-nghi/p2')
  assert.deepEqual(JSON.parse(rows[2].body).data, { processKey: 'nghi-phep', process: 'nghi-phep', title: 'Nghỉ phép', outcome: 'rejected', link: 'http://dx/#/de-nghi/p3' })
  assert.doesNotMatch(rows.map((r) => r.body).join(' '), /0901234567|nv\.mkt/, 'no phone number, no username')
})

// A fake gateway: the outbox keyed like the table (an insert of a key already there is dropped), Flowable answering `work`.
function fakes({ work = { tasks: [], ended: [] }, outbox = [] }: { work?: { tasks: ChatTask[]; ended: ChatEndedInstance[] }; outbox?: WebhookOutboxRow[] } = {}) {
  const db: WebhookOutboxRow[] = [...outbox]
  const reads: string[] = []
  const gw = async <T = unknown>(_svc: string, path: string, opts: GwOptions = {}): Promise<T> => {
    reads.push(path)
    if (path === '/workflow/query/tasks') return { data: work.tasks } as T
    if (path === '/workflow/query/historic-process-instances') return { data: work.ended } as T
    if (path.startsWith('/workflow/repository/process-definitions')) return { data: [{ key: 'mua-sam', name: 'Đề nghị mua sắm' }] } as T
    if (path.startsWith('/data/cau_hinh')) return [] as T
    if (path === '/data/webhook_outbox' && opts.method === 'POST') {
      for (const r of opts.body as WebhookOutboxRow[]) if (!db.some((x) => x.key === r.key)) db.push({ status: 'pending', attempts: 0, ...r })
      return null as T
    }
    if (path.startsWith('/data/webhook_outbox?key=eq.') && opts.method === 'PATCH') {
      Object.assign(db.find((r) => r.key === decodeURIComponent(path.split('key=eq.')[1]))!, opts.body)
      return null as T
    }
    if (path.startsWith('/data/webhook_outbox?status=eq.pending')) return db.filter((r) => r.status === 'pending') as T
    if (path.startsWith('/data/webhook_outbox?select=key&limit=1')) return db.slice(0, 1) as T
    return [] as T
  }
  return { db, reads, gw }
}
const svc = async () => 'svc'

test('collect writes each event once, however many ticks see it, and nothing from before the webhook was on', async () => {
  const task = { id: 't1', name: 'Duyệt', processInstanceId: 'p1', processDefinitionId: 'mua-sam:1:x', variables: vars({ title: 'A' }) }
  const f = fakes({ work: { tasks: [task], ended: [] } })
  const clock = Date.parse('2026-11-08T03:00:00Z')
  const w = createWebhook({ gw: f.gw, bffToken: svc, config, url, now: () => clock, log: { warn() {} } })
  await w.collect()
  await w.collect()
  assert.deepEqual(f.db.map((r) => r.key), ['ho-so.can-duyet:t1'])
  assert.equal(JSON.parse(f.db[0].body).data.process, 'Đề nghị mua sắm')
  const asked = f.reads.filter((p) => p === '/workflow/query/tasks')
  assert.equal(asked.length, 2)
})

test('flush signs each event, marks it sent, and retries a refused or redirected one until it gives up at eight', async () => {
  const f = fakes({ outbox: [{ key: 'ho-so.ket-thuc:p1', event: 'ho-so.ket-thuc', body: '{"id":"ho-so.ket-thuc:p1"}', status: 'pending', attempts: 0 }] })
  let clock = Date.parse('2026-11-08T03:00:00Z')
  const sent: [string, RequestInit | undefined][] = []
  let answer = 204
  const fetcher = async (to: string, opts?: RequestInit) => { sent.push([to, opts]); return { status: answer } }
  const w = createWebhook({ gw: f.gw, bffToken: svc, config, url, fetcher, now: () => clock, log: { warn() {} } })

  answer = 302
  await w.flush()
  const [to, opts] = sent[0]
  assert.equal(to, 'https://n8n.example/hook')
  assert.equal(opts!.redirect, 'manual')
  assert.equal((opts!.headers as Record<string, string>)['X-PlacetFlow-Event'], 'ho-so.ket-thuc')
  assert.equal((opts!.headers as Record<string, string>)['X-PlacetFlow-Delivery'], 'ho-so.ket-thuc:p1')
  assert.equal((opts!.headers as Record<string, string>)['X-PlacetFlow-Signature'], signature('s3cret', '{"id":"ho-so.ket-thuc:p1"}'))
  assert.equal(f.db[0].attempts, 1)
  assert.equal(f.db[0].next_try, '2026-11-08T03:00:10.000Z')
  assert.equal(f.db[0].last_error, 'HTTP 302')

  answer = 200
  await w.flush()
  assert.equal(f.db[0].status, 'sent')
  assert.equal(f.db[0].sent_at, '2026-11-08T03:00:00.000Z')

  f.db.push({ key: 'ho-so.can-duyet:t9', event: 'ho-so.can-duyet', body: '{}', status: 'pending', attempts: 7 })
  answer = 500
  await w.flush()
  assert.equal(f.db[1].status, 'failed')
})

test('bulletin sends the leaders the items not sent in the last 7 days, one event each', async () => {
  const f = fakes({ outbox: [{ key: 'ban-tin.muc-moi:2026-11-05:warrantySoon:Record:tb:1:2026-12-01', event: 'ban-tin.muc-moi', body: '{}', status: 'sent' }] })
  const gw = async <T = unknown>(s: string, path: string, opts?: GwOptions): Promise<T> => {
    if (path.startsWith('/data/ns_don_vi?')) return [{ ma_dv: 'doi-xe', ten: 'Đội xe', nhom_truong: 'truong-doi-xe' }] as T
    if (path === '/data/rpc/ekg_ban_tin') {
      return { contacts: [], conflicts: [], budgets: [], state: { version: 3, syncedAt: '2026-11-08T13:00:00Z', error: null },
        assets: [{ key: 'Record:tb:1', label: 'TB-1', name: 'Máy nén', expiresAt: '2026-12-01', unit: 'doi-xe', department: 'Đội xe' },
          { key: 'Record:tb:2', label: 'TB-2', name: 'Xe nâng', expiresAt: '2026-12-02', unit: 'doi-xe', department: 'Đội xe' }] } as T
    }
    if (path.startsWith('/data/webhook_outbox?select=key&event=eq.ban-tin.muc-moi')) return f.db.filter((r) => r.event === 'ban-tin.muc-moi') as T
    return f.gw<T>(s, path, opts)
  }
  const w = createWebhook({ gw, bffToken: svc, config, url, now: () => Date.parse('2026-11-09T00:31:00Z'), log: { warn() {} } })
  assert.equal(await w.bulletin(), 1)
  const body = JSON.parse(f.db[1].body)
  assert.equal(f.db[1].key, 'ban-tin.muc-moi:2026-11-09:warrantySoon:Record:tb:2:2026-12-02')
  assert.equal(body.event, 'ban-tin.muc-moi')
  assert.match(body.data.text, /Xe nâng/)
  assert.equal(body.data.link, 'http://dx/#/tong-quan')
  assert.equal(await w.bulletin(), 0, 'a second run sends nothing')
})

test('webhookStatus: on or off with the counts, and still answers when the table cannot be read', async () => {
  const env = { WEBHOOK_URL: 'https://a.example', WEBHOOK_SECRET: 's' }
  const gw = async <T = unknown>(): Promise<T> => [{ cho: 2, loi: 1, gui_cuoi: '2026-11-08T03:00:00Z' }] as T
  assert.deepEqual(await webhookStatus({ gw, bffToken: svc, env }), { on: true, lastSent: '2026-11-08T03:00:00Z', pending: 2, failed: 1 })
  const broken = async () => { throw new Error('down') }
  assert.deepEqual(await webhookStatus({ gw: broken, bffToken: svc, env: { ...env, WEBHOOK_URL: 'http://a' } }),
    { on: false, note: 'WEBHOOK_URL phải là HTTPS (hoặc đặt WEBHOOK_ALLOW_HTTP=true cho demo nội bộ)' })
})

test('eventsFor: device values (photo keys, location, scan) in the variables never enter a payload', () => {
  const rows = eventsFor({ url, org: 'A', at: '2026-11-08T03:00:00.000Z', names: new Map(),
    tasks: [{ id: 't1', name: 'Duyệt', processInstanceId: 'p1', processDefinitionId: 'mua-sam:3:x',
      variables: vars({ ...SPEND, anh: '["0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/a.jpg"]', vitri: '{"lat":10.77,"lng":106.7,"acc":18,"at":"2026-11-08T03:00:00Z"}', ma: 'MA-THU-123' }) }] })
  assert.doesNotMatch(rows[0].body, /a\.jpg|10\.77|MA-THU-123/)
})
