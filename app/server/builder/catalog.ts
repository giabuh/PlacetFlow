// SPDX-License-Identifier: Apache-2.0
// What the designer may offer: data sources, role groups (without the markers of §4.2) and document templates.
// Its own module so Part D can read it without importing the routes.
import { enabledPlugins } from '../plugins/registry.ts'
import { loadSources } from '../sources/lookup.ts'
import { availableTemplates, templateLabel, templateTitle } from '../workflow/templates.ts'
import type { GwOptions } from '../infra/platform.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { CatalogResponse, CatalogRole, SourceDef } from './types.ts'

type GwLike = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

export async function loadCatalog(gw: GwLike, svc: string): Promise<CatalogResponse> {
  const [sources, roles, plugins] = await Promise.all([
    loadSources(gw, svc) as Promise<Record<string, SourceDef>>,
    gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma') as Promise<CatalogRole[]>,
    // A plugin list that cannot be read must not take the whole catalog down: the palette just offers none.
    enabledPlugins({ gw, bffToken: async () => svc }).then((m) => [...m.values()] as PluginManifest[], () => [] as PluginManifest[]),
  ])
  return {
    sources: Object.values(sources).map(({ view, nhan, phong_ban: phongBan, cot, ca_nhan: caNhan, cot_nhom_duyet: nhomDuyet }) => (
      { view, nhan, phong_ban: phongBan, cot, ca_nhan: caNhan !== false, cot_nhom_duyet: nhomDuyet ?? [] })),
    roles: roles.filter(({ ma }) => ma !== 'admin').map(({ ma, ten, phong_ban: phongBan }) => ({ ma, ten, phong_ban: phongBan })),
    plugins: plugins.map(({ id, version, title, description, config, reads, writes, ports, tryResult, egress }) => (
      { id, version, title, description, config, reads, writes, ports, tryResult, egress })),
    templates: [...availableTemplates()].map((code) => ({ code, label: templateLabel(code), title: templateTitle(code) })),
  }
}
