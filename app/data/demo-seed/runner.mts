// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Replays the demo scenario tables (doanh-nghiep.mts, truong.mts here) through the app's real API, as each demo user.
import { setTimeout as delay } from 'node:timers/promises'

const ENDS = ['cho-duyet', 'cho-bo-sung', 'da-duyet', 'tu-choi']

export function shouldSeed(env) {
  // A pack from app/goi installs its own data; only the two bundled samples get the scenario tables.
  return env.DEMO_DATA !== 'false' && [undefined, '', 'mac-dinh', 'truong'].includes(env.DEMO_PACK)
}

export function checkShape(scenarios) {
  const titles = new Set()
  scenarios.forEach((s, i) => {
    const at = `scenario #${i + 1} (${s.values?.title ?? s.process ?? '?'})`
    if (!ENDS.includes(s.end)) throw new Error(`${at}: unknown end "${s.end}"`)
    if (!s.owner) throw new Error(`${at}: missing owner`)
    if (!s.process) throw new Error(`${at}: missing process`)
    if (!s.values?.title) throw new Error(`${at}: missing values.title`)
    if (titles.has(s.values.title)) throw new Error(`${at}: duplicate title "${s.values.title}"`)
    titles.add(s.values.title)
    for (const st of s.steps ?? []) {
      if (st.decision === 'bo-sung' && !st.comment?.trim()) throw new Error(`${at}: bo-sung step by ${st.by} needs a comment`)
    }
  })
}

export async function seed({ base, password, scenarios, log = console.log, fetch = globalThis.fetch, pdf, pollMs = 1500, waitMs = 180_000 }) {
  const tokens = new Map() // user -> { token, until }
  const definitions = new Map() // owner -> processes list
  let pdfKey

  async function token(user) {
    const cached = tokens.get(user)
    if (cached && Date.now() < cached.until) return cached.token
    const res = await fetch(`${base}/auth/realms/placetflow/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: user, password }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`login ${user}: ${res.status}`)
    const { access_token, expires_in } = await res.json()
    tokens.set(user, { token: access_token, until: Date.now() + (expires_in - 30) * 1000 })
    return access_token
  }

  async function call(user, path, init) {
    const res = await fetch(`${base}/api${path}`, {
      ...init, headers: { Authorization: `Bearer ${await token(user)}`, ...init?.headers }, signal: AbortSignal.timeout(75_000),
    })
    if (!res.ok) throw new Error(`${user} ${path}: ${res.status} ${(await res.text?.().catch(() => '') ?? '').slice(0, 200)}`)
    return res.json()
  }
  const api = (user, path, body) => body === undefined ? call(user, path)
    : call(user, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  // Polls the user's inbox for the open task of this request. A supplement task is matched the same way: the inbox lists
  // every task with its process-instance "title" variable, so a supplement task carries the request's own title.
  async function waitTask(user, title) {
    const deadline = Date.now() + 100_000
    do {
      const task = (await api(user, '/tasks')).find((t) => t.title === title)
      if (task) return task
      await delay(pollMs)
    } while (Date.now() < deadline)
    throw new Error(`no task "${title}" for ${user} within 100 s`)
  }

  async function processes(owner) {
    // Wait for the bundled processes to be deployed; a non-empty list is enough. One deadline for the whole run,
    // so a never-deployed list costs waitMs once and every later scenario is skipped at once.
    for (;;) {
      if (!definitions.get(owner)?.length) definitions.set(owner, await api(owner, '/processes'))
      if (definitions.get(owner).length || Date.now() > waitDeadline) return definitions.get(owner)
      await delay(Math.max(pollMs, 1000))
    }
  }

  const waitDeadline = Date.now() + waitMs
  let done = 0, skipped = 0
  for (const [i, s] of scenarios.entries()) {
    const title = s.values.title
    try {
      const list = await processes(s.owner)
      const def = list.find((p) => p.key === s.process)
      if (!def || (s.needs === 'node-red' && !list.some((p) => p.key === 'dang-ky-nha-cung-cap'))) {
        skipped++; log(`Bỏ qua "${title}": quy trình chưa có`); continue
      }
      const values = { ...s.values }
      if (s.attachment === 'de-cuong') {
        if (!pdf) { skipped++; log(`Bỏ qua "${title}": thiếu tệp đề cương`); continue }
        pdfKey ??= (await call(s.owner, '/files', { method: 'POST',
          headers: { 'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent('de-cuong-mau.pdf') }, body: pdf })).key
        values.attachment = pdfKey
      }
      await api(s.owner, '/requests', { processId: def.id, values })
      for (const step of s.steps ?? []) {
        const task = await waitTask(step.by, title)
        await api(step.by, `/tasks/${task.id}`, { values: step.decision
          ? { decision: step.decision, comment: step.comment ?? '' }
          : { ...values, ...step.resubmit } })
      }
      done++
    } catch (e) {
      skipped++; log(`Lỗi "${title}": ${e.message}`)
    }
    log(`Seed dữ liệu mẫu: ${i + 1}/${scenarios.length}`)
  }
  return { done, skipped }
}
