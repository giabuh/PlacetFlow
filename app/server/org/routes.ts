// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Who is signed in, the roles and the organization's name and words.
import { HttpError } from '../errors.ts'
import { ORG_NAME, loadConfig, clearConfigCache, CONFIG_ROLE } from './config.ts'
import { validateConfig, configFrom } from './terms.ts'
import { publicOrg } from './public.ts'
import { DEMO_ORG } from './demo.ts'
import { coreVersion } from '../version.ts'
import { DEMO_DATA } from '../workflow/templates.ts'

export function orgConfigRoutes(app, ctx) {
const { gw, bffToken } = ctx

app.get('/api/version', async () => ({ version: coreVersion() }))
app.get('/api/me', async (req) => ({ username: req.user.username, roles: req.user.roles }))

app.get('/api/roles', async () => gw(await bffToken(), '/data/vai_tro?select=ma,ten,phong_ban&order=ma'))

// No service token is one more failed read for loadConfig, which warns and answers the last value or the defaults.
app.get('/api/config', async (req) => loadConfig(gw, await bffToken().catch(() => null), req.log))

// Public: the landing page shown before login (spec 2026-11-12-landing-placetflow).
app.get('/public/to-chuc', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) =>
  publicOrg(await loadConfig(gw, await bffToken().catch(() => null), req.log), { demoData: DEMO_DATA, demoOrg: DEMO_ORG }))

// The whole organization's name and words: not for a process administrator (spec §4.6).
app.put('/api/admin/config', async (req) => {
  if (!req.user.roles.includes(CONFIG_ROLE)) throw new HttpError(403, 'Bạn không có quyền đổi cài đặt của tổ chức')
  const fields = validateConfig(req.body, ORG_NAME)
  const [row] = await gw(await bffToken(), '/data/cau_hinh?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: true, ...fields, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: req.user.username },
  })
  const config = configFrom(row, ORG_NAME)
  clearConfigCache(config)
  req.log.info({ by: req.user.username }, 'settings changed')
  return config
})
}
