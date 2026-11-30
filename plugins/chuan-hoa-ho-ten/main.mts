// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Plugin service: signs in to Keycloak with its own client credentials, takes jobs from the PlacetFlow plugin broker
// (docs/schema/plugin-api.openapi.yaml), answers with logic.mjs. Node 20, stdlib only. Same loop as plugins/mst-check.
import { handle } from './logic.mts'

const IDLE = 3000, BACKOFF_MAX = 30000
const { PLACETFLOW_URL, KEYCLOAK_TOKEN_URL, PLUGIN_CLIENT_ID, PLUGIN_CLIENT_SECRET } = process.env
const log = (m) => console.log(m)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let token = null, until = 0
async function getToken(force = false) {
  if (!force && token && Date.now() < until) return token
  const res = await fetch(KEYCLOAK_TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: PLUGIN_CLIENT_ID, client_secret: PLUGIN_CLIENT_SECRET }),
    signal: AbortSignal.timeout(30000),
  })
  const body = res.ok ? await res.json().catch(() => null) : null
  if (!body?.access_token) throw new Error(`token request failed: HTTP ${res.status}`) // never print the body: it may echo credentials
  token = body.access_token
  until = Date.now() + Math.max(0, (body.expires_in ?? 60) - 30) * 1000
  return token
}

async function post(path, payload) {
  let res
  for (const force of [false, true]) {
    res = await fetch(PLACETFLOW_URL.replace(/\/$/, '') + '/api/plugin' + path, {
      method: 'POST', body: JSON.stringify(payload), signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (await getToken(force)) },
    })
    if (res.status !== 401) break
  }
  return { status: res.status, body: await res.json().catch(() => null) }
}

// One acquire round; true when a job was handled (ask again at once).
async function step() {
  const { status, body } = await post('/jobs/acquire', {})
  if (status !== 200) throw new Error(`acquire: HTTP ${status}`) // 429/5xx: retry; 401 after refresh or 403: plugin disabled
  for (const job of body?.jobs ?? []) {
    const id = encodeURIComponent(job.jobId)
    try {
      const r = await post(`/jobs/${id}/complete`, handle(job))
      log(`job ${job.jobId}: ${r.status === 200 ? 'completed' : `complete refused HTTP ${r.status}`}`)
    } catch (err) {
      if (err.cause || err.name === 'TimeoutError') throw err // network: back off, the job is still locked to us
      const r = await post(`/jobs/${id}/fail`, { message: (`${err.name}: ${err.message}` || 'error').slice(0, 500) })
      log(`job ${job.jobId}: failed (${err.name}), fail HTTP ${r.status}`)
    }
  }
  return (body?.jobs ?? []).length > 0
}

async function main() {
  if (!PLUGIN_CLIENT_SECRET) {
    log('PLUGIN_CLIENT_SECRET is empty: set it (see README.md), then restart; waiting')
    for (;;) await sleep(3600000) // wait instead of exiting: an exited container looks like a failed start
  }
  let errors = 0
  for (;;) {
    let delay
    try { delay = (await step()) ? 0 : IDLE; errors = 0 } catch (e) {
      errors++
      delay = Math.min(BACKOFF_MAX, IDLE * 2 ** errors) // 6, 12, 24, 30 s
      log(`backing off ${delay / 1000}s: ${e.message}`)
    }
    if (delay) await sleep(delay)
  }
}

main()
