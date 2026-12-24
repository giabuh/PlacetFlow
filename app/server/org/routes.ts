// SPDX-License-Identifier: Apache-2.0
// Who is signed in, the roles and the organization's name and words.
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../errors.ts'
import type { bffToken as platformBffToken, gw as platformGw } from '../infra/platform.ts'
import { ORG_NAME, loadConfig, readConfig, clearConfigCache, mayConfigure } from './config.ts'
import { validateConfig, configFrom } from './terms.ts'
import { publicOrg } from './public.ts'
import { DEMO_ORG } from './demo.ts'
import { coreVersion } from '../version.ts'
import { DEMO_DATA } from '../workflow/templates.ts'
import type { ConfigResponse, MeResponse, OrgConfig, OrgConfigRow, PublicOrgResponse, RoleRow, VersionResponse } from './types.ts'

// What a save changed, as { orgName: [before, after], 'terms.hoSo': […] }; null when the state before could not be read.
function changesOf(before: OrgConfig | null, after: OrgConfig): Record<string, unknown[]> | null {
  if (!before) return null
  const flat = ({ terms, ...rest }: OrgConfig): Record<string, unknown> => ({ ...rest, ...Object.fromEntries(Object.entries(terms).map(([k, v]) => [`terms.${k}`, v])) })
  const [old, now] = [flat(before), flat(after)]
  return Object.fromEntries(Object.keys(now).filter((k) => old[k] !== now[k]).map((k) => [k, [old[k], now[k]]]))
}

export function orgConfigRoutes(app: FastifyInstance, ctx: { gw: typeof platformGw; bffToken: typeof platformBffToken; aiReady: () => boolean }): void {
const { gw, bffToken, aiReady } = ctx

app.get('/api/version', async (): Promise<VersionResponse> => ({ version: coreVersion() }))
app.get('/api/me', async (req): Promise<MeResponse> => ({ username: req.user.username, roles: req.user.roles }))

app.get('/api/roles', async (): Promise<RoleRow[]> => gw<RoleRow[]>(await bffToken(), '/data/vai_tro?select=ma,ten,phong_ban&order=ma'))

// No service token is one more failed read for loadConfig, which warns and answers the last value or the defaults.
app.get('/api/config', async (req): Promise<ConfigResponse> => ({ ...await loadConfig(gw, await bffToken().catch(() => null), req.log), ai: aiReady() }))

// Public: the landing page shown before login (spec 2026-11-12-landing-placetflow).
app.get('/public/to-chuc', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req): Promise<PublicOrgResponse> =>
  publicOrg(await loadConfig(gw, await bffToken().catch(() => null), req.log), { demoData: DEMO_DATA, demoOrg: DEMO_ORG }))

// The whole organization's name and words: not for a process administrator (spec §4.6).
app.put('/api/admin/config', async (req): Promise<ConfigResponse> => {
  if (!mayConfigure(req.user.roles)) throw new HttpError(403, 'Bạn không có quyền đổi thông tin của tổ chức')
  const fields = validateConfig(req.body, ORG_NAME)
  const svc = await bffToken()
  const before = await readConfig(gw, svc).catch(() => null) // for the log only
  const [row] = await gw<OrgConfigRow[]>(svc, '/data/cau_hinh?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: true, ...fields, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: req.user.username },
  })
  const config = configFrom(row, ORG_NAME)
  clearConfigCache(config)
  req.log.info({ by: req.user.username, changed: changesOf(before, config) }, 'settings changed')
  return { ...config, ai: aiReady() }
})
}
