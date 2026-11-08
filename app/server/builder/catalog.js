// SPDX-License-Identifier: Apache-2.0
// What the designer may offer: data sources, role groups (without the markers of §4.2) and document templates.
// Its own module so Part D can read it without importing the routes.
import { loadSources } from '../sources/lookup.js'
import { availableTemplates, templateLabel, templateTitle } from '../workflow/templates.js'

export async function loadCatalog(gw, svc) {
  const [sources, roles] = await Promise.all([loadSources(gw, svc), gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma')])
  return {
    sources: Object.values(sources).map(({ view, nhan, phong_ban: phongBan, cot, ca_nhan: caNhan, cot_nhom_duyet: nhomDuyet }) => (
      { view, nhan, phong_ban: phongBan, cot, ca_nhan: caNhan !== false, cot_nhom_duyet: nhomDuyet ?? [] })),
    roles: roles.filter(({ ma }) => ma !== 'admin').map(({ ma, ten, phong_ban: phongBan }) => ({ ma, ten, phong_ban: phongBan })),
    templates: [...availableTemplates()].map((code) => ({ code, label: templateLabel(code), title: templateTitle(code) })),
  }
}
