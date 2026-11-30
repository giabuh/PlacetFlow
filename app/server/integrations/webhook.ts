// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The outgoing webhook (on when .env has WEBHOOK_URL and WEBHOOK_SECRET): another system of the organization (n8n,
// Node-RED, Zapier, its own software) hears what happens in PlacetFlow. Every 20 seconds it reads Flowable through the same
// function as the chat bot, writes one row per event into api.webhook_outbox (sql/020_webhook.sql) and sends what is
// due, signed, with the chat's retries. It runs whether chat is on or not. Events:
//  - ho-so.can-duyet: a review task; ho-so.can-bo-sung: a task given back to its requester;
//  - ho-so.ket-thuc: a request approved or rejected;
//  - ban-tin.muc-moi: at 7:30 Vietnam time, the risk bulletin items the leaders were not told about in REMIND_DAYS.
// A payload names the request, its step, amount and unit; never a phone number, an email or a bank account.
import { createHmac } from 'node:crypto'
import { BULLETIN_AT, MAX_ATTEMPTS, REMIND_DAYS, recentWork, retryDelay, vnMinutes } from './chat-notify.ts'
import { loadConfig } from '../org/config.ts'
import { outcomeOf } from '../workflow/progress.ts'
import { keyOf } from '../workflow/system.ts'
import { expenseConfig } from '../ekg/expense.ts'
import { LEADERS } from '../ekg/ban-tin.ts'
import { readBulletin } from '../ekg/ban-tin-routes.ts'
import { vnToday } from '../ekg/dates.ts'

const TICK_MS = 20_000
// The same window as the chat bot: a restart inside it loses nothing.
const WINDOW_MS = 2 * 3600_000
const BULLETIN = 'ban-tin.muc-moi'
const enc = encodeURIComponent
const varsOf = (list) => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))

export const signature = (secret, body) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

// The webhook settings, or null when it is off. reason says why a set URL was refused.
export function webhookConfig(env = process.env) {
  if (!env.WEBHOOK_URL || !env.WEBHOOK_SECRET) return null
  let u
  try { u = new URL(env.WEBHOOK_URL) } catch { return { off: 'WEBHOOK_URL không phải địa chỉ hợp lệ' } }
  const http = env.WEBHOOK_ALLOW_HTTP === 'true'
  if (u.protocol !== 'https:' && !(http && u.protocol === 'http:')) return { off: 'WEBHOOK_URL phải là HTTPS (hoặc đặt WEBHOOK_ALLOW_HTTP=true cho demo nội bộ)' }
  return { url: u.href, secret: env.WEBHOOK_SECRET }
}

// The outbox rows for what happened: { key, event, body } with body the signed JSON.
export function eventsFor({ tasks = [], ended = [], names = new Map(), org, url, at }) {
  const rows = []
  const add = (event, id, data) => {
    const key = `${event}:${id}`
    rows.push({ key, event, body: JSON.stringify({ id: key, event, at, org, data }) })
  }
  const request = (vars, processKey) => {
    const cfg = expenseConfig(vars)
    const amount = cfg ? Number(vars[cfg.amount]) : NaN
    const unit = cfg ? String(vars[cfg.unit] ?? '').trim() : ''
    return { processKey, process: names.get(processKey) ?? processKey, title: String(vars.title ?? ''),
      ...(Number.isFinite(amount) ? { amount } : {}), ...(unit ? { unit } : {}) }
  }
  for (const task of tasks) {
    const v = varsOf(task.variables)
    const base = { ...request(v, keyOf(task.processDefinitionId)), step: String(task.name ?? '') }
    if (task.assignee && task.assignee === v.initiator) add('ho-so.can-bo-sung', task.id, { ...base, link: `${url}/#/de-nghi/${enc(task.processInstanceId)}` })
    else add('ho-so.can-duyet', task.id, { ...base, link: `${url}/#/viec/${enc(task.id)}` })
  }
  for (const h of ended) {
    const v = varsOf(h.variables)
    const key = h.processDefinitionKey ?? keyOf(h.processDefinitionId)
    add('ho-so.ket-thuc', h.id, { ...request(v, key), outcome: outcomeOf(h.endActivityId) === 'approved' ? 'approved' : 'rejected',
      link: `${url}/#/de-nghi/${enc(h.id)}` })
  }
  return rows
}

export function createWebhook({ gw, bffToken, config, url, fetcher = fetch, log = console, now = Date.now }) {
  let cutoff = null // first run ever: nothing before the webhook was turned on is sent
  let busy = false
  let bulletinDay = null
  const iso = (ms) => new Date(ms).toISOString()
  const write = (svc, rows) => gw(svc, '/data/webhook_outbox', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: rows })

  async function collect() {
    const svc = await bffToken()
    if (cutoff === null) cutoff = (await gw(svc, '/data/webhook_outbox?select=key&limit=1')).length ? 0 : now()
    // No `seen` filter: the outbox key drops an event written before.
    const { tasks, ended } = await recentWork(gw, svc, iso(Math.max(now() - WINDOW_MS, cutoff)))
    if (!tasks.length && !ended.length) return 0
    const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=200')
    const names = new Map((defs?.data ?? []).map((d) => [d.key, d.name || d.key]))
    const { orgName } = await loadConfig(gw, svc, log)
    const rows = eventsFor({ tasks, ended, names, org: orgName, url, at: iso(now()) })
    await write(svc, rows)
    return rows.length
  }

  // The leaders' bulletin items not sent in REMIND_DAYS, one event each. Returns the events written.
  async function bulletin() {
    const svc = await bffToken()
    const today = vnToday(new Date(now()))
    const units = await gw(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
    const { items } = await readBulletin({ gw, svc, viewer: { leader: true, heads: [] }, units, today, now: now() })
    const told = new Set((await gw(svc, `/data/webhook_outbox?select=key&event=eq.${BULLETIN}&created_at=gte.${enc(iso(now() - REMIND_DAYS * 86_400_000))}`))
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

  async function deliver(row) {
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

  async function flush() {
    const svc = await bffToken()
    const due = await gw(svc, `/data/webhook_outbox?status=eq.pending&next_try=lte.${enc(iso(now()))}&order=created_at&limit=50`)
    for (const row of due) {
      let patch
      try {
        await deliver(row)
        patch = { status: 'sent', sent_at: iso(now()), last_error: null }
      } catch (e) {
        const attempts = row.attempts + 1
        const last_error = String(e.message).slice(0, 300)
        patch = attempts >= MAX_ATTEMPTS ? { status: 'failed', attempts, last_error } : { attempts, last_error, next_try: iso(now() + retryDelay(attempts) * 1000) }
      }
      await gw(svc, `/data/webhook_outbox?key=eq.${enc(row.key)}`, { method: 'PATCH', body: patch })
    }
    return due.length
  }

  async function tick() {
    if (busy) return
    busy = true
    const step = async (name, fn) => { try { await fn() } catch (e) { log.warn({ err: e.message, detail: e.detail }, `webhook ${name} failed`) } }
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
export async function webhookStatus({ gw, bffToken, env = process.env }) {
  const config = webhookConfig(env)
  const on = Boolean(config?.url)
  const status = { on, ...(config?.off ? { note: config.off } : {}) }
  try {
    const [row] = await gw(await bffToken(), '/data/webhook_trang_thai')
    return { ...status, lastSent: row?.gui_cuoi ?? null, pending: Number(row?.cho ?? 0), failed: Number(row?.loi ?? 0) }
  } catch {
    return status
  }
}

export function startWebhook({ gw, bffToken, log = console, env = process.env }) {
  const config = webhookConfig(env)
  if (config?.off) log.warn(`webhook off: ${config.off}`)
  if (!config?.url) return null
  const url = String(env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
  const webhook = createWebhook({ gw, bffToken, config, url, log })
  setInterval(webhook.tick, TICK_MS).unref?.()
  webhook.tick()
  return webhook
}
