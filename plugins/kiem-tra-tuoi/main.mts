// SPDX-License-Identifier: Apache-2.0
// Plugin service: signs in to Keycloak with its own client credentials, takes jobs from the PlacetFlow plugin broker
// (docs/schema/plugin-api.openapi.yaml), answers with logic.mts. Node 22.18+, stdlib only. Same loop as plugins/mst-check.
import type { PluginAcquireResponse } from '../../app/server/plugins/types.ts'
import { handle } from './logic.mts'

const IDLE = 3000, BACKOFF_MAX = 30000
const { PLACETFLOW_URL, KEYCLOAK_TOKEN_URL, PLUGIN_CLIENT_ID, PLUGIN_CLIENT_SECRET } = process.env
const log = (m: string): void => console.log(m)
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

type TokenBody = { access_token?: string; expires_in?: number }
type PostResult<T = unknown> = { status: number; body: T | null }

let token: string | null = null, until = 0
async function getToken(force = false): Promise<string> {
  if (!force && token && Date.now() < until) return token
  const res = await fetch(KEYCLOAK_TOKEN_URL!, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: PLUGIN_CLIENT_ID!, client_secret: PLUGIN_CLIENT_SECRET! }),
    signal: AbortSignal.timeout(30000),
  })
  const body = res.ok ? await res.json().catch(() => null) as TokenBody | null : null
  if (!body?.access_token) throw new Error(`token request failed: HTTP ${res.status}`) // never print the body: it may echo credentials
  token = body.access_token
  until = Date.now() + Math.max(0, (body.expires_in ?? 60) - 30) * 1000
  return token
}

async function post<T = unknown>(path: string, payload: unknown): Promise<PostResult<T>> {
  let res!: Response
  for (const force of [false, true]) {
    res = await fetch(PLACETFLOW_URL!.replace(/\/$/, '') + '/api/plugin' + path, {
      method: 'POST', body: JSON.stringify(payload), signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (await getToken(force)) },
    })
    if (res.status !== 401) break
  }
  return { status: res.status, body: await res.json().catch(() => null) as T | null }
}

// One acquire round; true when a job was handled (ask again at once).
async function step(): Promise<boolean> {
  const { status, body } = await post<PluginAcquireResponse>('/jobs/acquire', {})
  if (status !== 200) throw new Error(`acquire: HTTP ${status}`) // 429/5xx: retry; 401 after refresh or 403: plugin disabled
  for (const job of body?.jobs ?? []) {
    const id = encodeURIComponent(job.jobId)
    try {
      const r = await post(`/jobs/${id}/complete`, handle(job))
      log(`job ${job.jobId}: ${r.status === 200 ? 'completed' : `complete refused HTTP ${r.status}`}`)
    } catch (err) {
      if ((err as Error).cause || (err as Error).name === 'TimeoutError') throw err // network: back off, the job is still locked to us
      const r = await post(`/jobs/${id}/fail`, { message: (`${(err as Error).name}: ${(err as Error).message}` || 'error').slice(0, 500) })
      log(`job ${job.jobId}: failed (${(err as Error).name}), fail HTTP ${r.status}`)
    }
  }
  return (body?.jobs ?? []).length > 0
}

async function main(): Promise<void> {
  if (!PLUGIN_CLIENT_SECRET) {
    log('PLUGIN_CLIENT_SECRET is empty: set it (see README.md), then restart; waiting')
    for (;;) await sleep(3600000) // wait instead of exiting: an exited container looks like a failed start
  }
  let errors = 0
  for (;;) {
    let delay: number
    try { delay = (await step()) ? 0 : IDLE; errors = 0 } catch (e) {
      errors++
      delay = Math.min(BACKOFF_MAX, IDLE * 2 ** errors) // 6, 12, 24, 30 s
      log(`backing off ${delay / 1000}s: ${(e as Error).message}`)
    }
    if (delay) await sleep(delay)
  }
}

main()
