// SPDX-License-Identifier: Apache-2.0
// Who is signed in, the roles and the organization's name and words.
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../errors.ts'
import type { bffToken as platformBffToken, gw as platformGw } from '../infra/platform.ts'
import { ORG_NAME, loadConfig, clearConfigCache, CONFIG_ROLE } from './config.ts'
import { validateConfig, configFrom } from './terms.ts'
import { publicOrg } from './public.ts'
import { DEMO_ORG } from './demo.ts'
import { coreVersion } from '../version.ts'
import { DEMO_DATA } from '../workflow/templates.ts'
import type { AiState } from '../ai/types.ts'
import type { ConfigResponse, MeResponse, OrgConfigRow, PublicOrgResponse, RoleRow, VersionResponse } from './types.ts'

export function orgConfigRoutes(app: FastifyInstance, ctx: { gw: typeof platformGw; bffToken: typeof platformBffToken; aiState: () => AiState }): void {
const { gw, bffToken, aiState } = ctx

app.get('/api/version', async (): Promise<VersionResponse> => ({ version: coreVersion() }))
app.get('/api/me', async (req): Promise<MeResponse> => ({ username: req.user.username, roles: req.user.roles }))

app.get('/api/roles', async (): Promise<RoleRow[]> => gw<RoleRow[]>(await bffToken(), '/data/vai_tro?select=ma,ten,phong_ban&order=ma'))

// No service token is one more failed read for loadConfig, which warns and answers the last value or the defaults.
app.get('/api/config', async (req): Promise<ConfigResponse> => ({ ...await loadConfig(gw, await bffToken().catch(() => null), req.log), ai: aiState() }))

// Public: the landing page shown before login (spec 2026-11-12-landing-placetflow).
app.get('/public/to-chuc', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req): Promise<PublicOrgResponse> =>
  publicOrg(await loadConfig(gw, await bffToken().catch(() => null), req.log), { demoData: DEMO_DATA, demoOrg: DEMO_ORG }))

// The whole organization's name and words: not for a process administrator (spec §4.6).
app.put('/api/admin/config', async (req): Promise<ConfigResponse> => {
  if (!req.user.roles.includes(CONFIG_ROLE)) throw new HttpError(403, 'Bạn không có quyền đổi cài đặt của tổ chức')
  const fields = validateConfig(req.body, ORG_NAME)
  const [row] = await gw<OrgConfigRow[]>(await bffToken(), '/data/cau_hinh?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: true, ...fields, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: req.user.username },
  })
  const config = configFrom(row, ORG_NAME)
  clearConfigCache(config)
  req.log.info({ by: req.user.username }, 'settings changed')
  return { ...config, ai: aiState() }
})
}
