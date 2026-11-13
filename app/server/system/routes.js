// SPDX-License-Identifier: Apache-2.0
// The health of the core services, and the AI model settings, for the system administrator.
import { HttpError } from '../errors.js'
import { isSystemAdmin, measureStatus, clearStatusCache } from './status.js'
import { getAi, saveAi, thuAi } from '../ai/config.js'
import { providerOf, activeKey } from '../ai/llm.js'

export function systemRoutes(app, ctx) {
const { gw, bffToken, deps } = ctx
const env = deps.env ?? process.env
const adminOnly = (req) => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
}

app.get('/api/admin/status', async (req) => {
  adminOnly(req)
  return measureStatus({ gw, bffToken, fetch: deps.fetch, env: deps.env, llm: { provider: providerOf(env), anthropicKey: activeKey(env) } })
})

// The key is never in a response: only its last 4 characters.
app.get('/api/admin/ai', async (req) => {
  adminOnly(req)
  return getAi(gw, await bffToken(), env, req.log)
})

app.put('/api/admin/ai', async (req) => {
  adminOnly(req)
  const view = await saveAi(gw, await bffToken(), req.body, { user: req.user, env, log: req.log })
  clearStatusCache()
  req.log.info({ by: req.user.username, cheDo: view.cheDo }, 'AI settings changed')
  return view
})

app.post('/api/admin/ai/thu', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
  adminOnly(req)
  return thuAi(req.body, { env, makeClient: deps.makeAnthropic })
})
}
