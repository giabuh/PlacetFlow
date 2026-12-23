// SPDX-License-Identifier: Apache-2.0
// The outgoing webhook (on when .env has WEBHOOK_URL and WEBHOOK_SECRET): another system of the organization (n8n,
// Node-RED, Zapier, its own software) hears what happens in PlacetFlow. Every 20 seconds it reads Flowable through the same
// function as the chat bot, writes one row per event into api.webhook_outbox (sql/020_webhook.sql) and sends what is
// due, signed, with the chat's retries. It runs whether chat is on or not. Events:
//  - ho-so.can-duyet: a review task; ho-so.can-bo-sung: a task given back to its requester;
//  - ho-so.ket-thuc: a request approved, rejected, withdrawn by its sender, or cancelled (it ended with no decision);
//  - ban-tin.muc-moi: at 7:30 Vietnam time, the risk bulletin items the leaders were not told about in REMIND_DAYS.
// A payload names the request, its step, amount and unit; never a phone number, an email or a bank account.
import { createHmac } from 'node:crypto'
import { BULLETIN_AT, MAX_ATTEMPTS, REMIND_DAYS, recentWork, retryDelay, vnMinutes } from './chat-notify.ts'
import { loadConfig } from '../org/config.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { outcomeOf } from '../workflow/progress.ts'
import { keyOf } from '../workflow/system.ts'
import { expenseConfig } from '../ekg/expense.ts'
import { LEADERS } from '../ekg/ban-tin.ts'
import { readBulletin } from '../ekg/ban-tin-routes.ts'
import { vnToday } from '../ekg/dates.ts'
import type { HttpError } from '../errors.ts'
import type { Shown, ShownReader } from '../workspaces/shown.ts'
import type { UnitRow } from '../org/types.ts'
import type { FlowableVariable } from '../workflow/types.ts'
import type { BulletinItem } from '../ekg/types.ts'
import type {
  ChatEndedInstance,
  ChatTask,
  IntegrationGw,
  WebhookActiveConfig,
  WebhookConfig,
  WebhookLogger,
  WebhookOutboxRow,
  WebhookRunner,
  WebhookStatusResponse,
} from './types.ts'

const TICK_MS = 20_000
// The same window as the chat bot: a restart inside it loses nothing.
const WINDOW_MS = 2 * 3600_000
const BULLETIN = 'ban-tin.muc-moi'
const enc = encodeURIComponent
const varsOf = (list?: FlowableVariable[]): Record<string, unknown> => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))

export const signature = (secret: string, body: string): string => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

// The webhook settings, or null when it is off. reason says why a set URL was refused.
export function webhookConfig(env: NodeJS.ProcessEnv = process.env): WebhookConfig | null {
  if (!env.WEBHOOK_URL || !env.WEBHOOK_SECRET) return null
  let u: URL
  try { u = new URL(env.WEBHOOK_URL) } catch { return { off: 'WEBHOOK_URL không phải địa chỉ hợp lệ' } }
  const http = env.WEBHOOK_ALLOW_HTTP === 'true'
  if (u.protocol !== 'https:' && !(http && u.protocol === 'http:')) return { off: 'WEBHOOK_URL phải là HTTPS (hoặc đặt WEBHOOK_ALLOW_HTTP=true cho demo nội bộ)' }
  return { url: u.href, secret: env.WEBHOOK_SECRET }
}

type EventsForInput = {
  tasks?: (ChatTask & { shown: Shown })[]
  ended?: (ChatEndedInstance & { shown: Shown })[]
  names?: Map<string, string>
  org: string
  url: string
  at: string
}

// The outbox rows for what happened: { key, event, body } with body the signed JSON. shown: what may be sent of each.
export function eventsFor({ tasks = [], ended = [], names = new Map(), org, url, at }: EventsForInput): WebhookOutboxRow[] {
  const rows: WebhookOutboxRow[] = []
  const add = (event: string, id: string, data: Record<string, unknown>) => {
    const key = `${event}:${id}`
    rows.push({ key, event, body: JSON.stringify({ id: key, event, at, org, data }) })
  }
  const request = (vars: Record<string, unknown>, processKey: string, shown: Shown, caseId: string) => {
    const cfg = expenseConfig(vars)
    const amount = cfg && shown.canRead(cfg.amount) ? Number(vars[cfg.amount]) : NaN
    const unit = cfg && shown.canRead(cfg.unit) ? String(vars[cfg.unit] ?? '').trim() : ''
    return { processKey, process: names.get(processKey) ?? processKey, title: String(shown.title(vars.title, caseId) ?? ''),
      ...(Number.isFinite(amount) ? { amount } : {}), ...(unit ? { unit } : {}) }
  }
  for (const task of tasks) {
    const v = varsOf(task.variables)
    const base = { ...request(v, keyOf(task.processDefinitionId!)!, task.shown, task.processInstanceId), step: String(task.name ?? '') }
    if (task.assignee && task.assignee === v.initiator) add('ho-so.can-bo-sung', task.id, { ...base, link: `${url}/#/de-nghi/${enc(task.processInstanceId)}` })
    else add('ho-so.can-duyet', task.id, { ...base, link: `${url}/#/viec/${enc(task.id)}` })
  }
  for (const h of ended) {
    const v = varsOf(h.variables)
    const key = h.processDefinitionKey ?? keyOf(h.processDefinitionId!)!
    add('ho-so.ket-thuc', h.id, { ...request(v, key, h.shown, h.id), outcome: outcomeOf(h.endActivityId, h.deleteReason),
      link: `${url}/#/de-nghi/${enc(h.id)}` })
  }
  return rows
}

type CreateWebhookOpts = {
  gw: IntegrationGw
  bffToken: () => Promise<string>
  config: WebhookActiveConfig
  url: string
  shown: ShownReader
  fetcher?: (input: string, init?: RequestInit) => Promise<{ status: number }>
  log?: WebhookLogger
  now?: () => number
}

export function createWebhook({ gw, bffToken, config, url, shown, fetcher = fetch, log = console, now = Date.now }: CreateWebhookOpts): WebhookRunner {
  let cutoff: number | null = null // first run ever: nothing before the webhook was turned on is sent
  let busy = false
  let bulletinDay: string | null = null
  const iso = (ms: number): string => new Date(ms).toISOString()
  const write = (svc: string, rows: WebhookOutboxRow[]) => gw(svc, '/data/webhook_outbox', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: rows })

  async function collect(): Promise<number> {
    const svc = await bffToken()
    if (cutoff === null) cutoff = (await gw<{ key: string }[]>(svc, '/data/webhook_outbox?select=key&limit=1')).length ? 0 : now()
    // No `seen` filter: the outbox key drops an event written before.
    const { tasks, ended } = await recentWork(gw, svc, iso(Math.max(now() - WINDOW_MS, cutoff)))
    if (!tasks.length && !ended.length) return 0
    const defs = await newestDefinitions<{ key: string; name?: string }>(gw, svc)
    const names = new Map(defs.map((d) => [d.key, d.name || d.key]))
    const { orgName } = await loadConfig(gw, svc, log)
    // A finished case stands at no step: its event carries only what every step may read.
    const [asked, over] = await Promise.all([Promise.all(tasks.map(async (x) => ({ ...x, shown: await shown.atStep(x.processDefinitionId, x.taskDefinitionKey) }))),
      Promise.all(ended.map(async (h) => ({ ...h, shown: await shown.atEveryStep(h.processDefinitionId!) })))])
    const rows = eventsFor({ tasks: asked, ended: over, names, org: orgName, url, at: iso(now()) })
    await write(svc, rows)
    return rows.length
  }

  // The leaders' bulletin items not sent in REMIND_DAYS, one event each. Returns the events written.
  async function bulletin(): Promise<number> {
    const svc = await bffToken()
    const today = vnToday(new Date(now()))
    const units = await gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
    const { items } = await readBulletin({ gw, svc, viewer: { leader: true, heads: [] }, units, today, now: now() } as unknown as Parameters<typeof readBulletin>[0]) as { items: BulletinItem[] }
    const told = new Set((await gw<{ key: string }[]>(svc, `/data/webhook_outbox?select=key&event=eq.${BULLETIN}&created_at=gte.${enc(iso(now() - REMIND_DAYS * 86_400_000))}`))
      .map((r) => r.key.split(':').slice(2).join(':')))
    const fresh = items.filter((i) => !told.has(i.key))
    if (!fresh.length) return 0
    const { orgName } = await loadConfig(gw, svc, log)
    const at = iso(now())
    await write(svc, fresh.map((i) => {
      const key = `${BULLETIN}:${today}:${i.key}`
      return { key, event: BULLETIN, body: JSON.stringify({ id: key, event: BULLETIN, at, org: orgName,
        data: { code: i.key, level: i.level, text: i.text, link: `${url}/#/tong-quan` } }) }
    }))
    return fresh.length
  }

  async function deliver(row: WebhookOutboxRow): Promise<void> {
    const res = await fetcher(config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-PlacetFlow-Event': row.event, 'X-PlacetFlow-Delivery': row.key,
        'X-PlacetFlow-Signature': signature(config.secret, row.body) },
      body: row.body,
      // A redirect is a failure: the receiver is the address that was set, nothing else.
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    })
    if (res.status < 200 || res.status > 299) throw new Error(`HTTP ${res.status}`)
  }

  async function flush(): Promise<number> {
    const svc = await bffToken()
    const due = await gw<(WebhookOutboxRow & { attempts: number })[]>(svc, `/data/webhook_outbox?status=eq.pending&next_try=lte.${enc(iso(now()))}&order=created_at&limit=50`)
    for (const row of due) {
      let patch: Record<string, unknown>
      try {
        await deliver(row)
        patch = { status: 'sent', sent_at: iso(now()), last_error: null }
      } catch (e) {
        const attempts = row.attempts + 1
        const last_error = String((e as Error).message).slice(0, 300)
        patch = attempts >= MAX_ATTEMPTS ? { status: 'failed', attempts, last_error } : { attempts, last_error, next_try: iso(now() + retryDelay(attempts) * 1000) }
      }
      await gw(svc, `/data/webhook_outbox?key=eq.${enc(row.key)}`, { method: 'PATCH', body: patch })
    }
    return due.length
  }

  async function tick(): Promise<void> {
    if (busy) return
    busy = true
    const step = async (name: string, fn: () => Promise<unknown>) => { try { await fn() } catch (e) { log.warn({ err: (e as Error).message, detail: (e as HttpError).detail }, `webhook ${name} failed`) } }
    try {
      await step('collect', collect)
      const today = vnToday(new Date(now()))
      if (bulletinDay !== today && vnMinutes(now()) >= BULLETIN_AT) await step('bulletin', async () => { await bulletin(); bulletinDay = today })
      await step('send', flush)
    } finally {
      busy = false
    }
  }
  return { tick, collect, bulletin, flush }
}

// The line on the system status page: on or off, the last send, events waiting and events given up.
export async function webhookStatus({ gw, bffToken, env = process.env }: { gw: IntegrationGw; bffToken: () => Promise<string>; env?: NodeJS.ProcessEnv }): Promise<WebhookStatusResponse> {
  const config = webhookConfig(env)
  const on = Boolean(config?.url)
  const status: WebhookStatusResponse = { on, ...(config?.off ? { note: config.off } : {}) }
  try {
    const [row] = await gw<{ gui_cuoi?: string | null; cho?: number; loi?: number }[]>(await bffToken(), '/data/webhook_trang_thai')
    return { ...status, lastSent: row?.gui_cuoi ?? null, pending: Number(row?.cho ?? 0), failed: Number(row?.loi ?? 0) }
  } catch {
    return status
  }
}

export function startWebhook({ gw, bffToken, shown, log = console, env = process.env }: { gw?: IntegrationGw; bffToken?: () => Promise<string>; shown?: ShownReader; log?: WebhookLogger; env?: NodeJS.ProcessEnv }): WebhookRunner | null {
  const config = webhookConfig(env)
  if (config?.off) log.warn(`webhook off: ${config.off}`)
  if (!config?.url) return null
  const url = String(env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
  const webhook = createWebhook({ gw, bffToken, config, url, shown, log } as CreateWebhookOpts)
  setInterval(webhook.tick, TICK_MS).unref?.()
  webhook.tick()
  return webhook
}
