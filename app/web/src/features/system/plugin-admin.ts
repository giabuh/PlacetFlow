// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure helpers of the plugin admin page: what a manifest may touch, and what an install preview allows.
const names = (list) => (list ?? []).map((x) => x.label || x.id).join(', ')

// The lines an admin reads before installing: reads, writes, branches, egress, license.
export function permissionLines(m) {
  const reads = names(m.reads), writes = names(m.writes), egress = m.egress ?? []
  return [
    reads ? `Đọc từ hồ sơ: ${reads}` : 'Không đọc dữ liệu nào của hồ sơ',
    writes ? `Ghi lại vào hồ sơ: ${writes}` : 'Không ghi dữ liệu nào vào hồ sơ',
    `Rẽ nhánh: ${names(m.ports)}`,
    egress.length ? `Gửi dữ liệu ra ngoài tới: ${egress.join(', ')}` : 'Không gửi dữ liệu ra ngoài',
    `Giấy phép: ${m.license}`,
  ]
}

// 'invalid' (problems, or nothing to install), 'new', 'upgrade' (same major), 'major-blocked' (new major: the server
// refuses it with the list of processes still on the old major, so the page warns before and shows that list after).
export function installState(answer) {
  if (!answer?.manifest || answer.problems?.length) return 'invalid'
  if (!answer.upgrade) return 'new'
  return answer.upgrade.major ? 'major-blocked' : 'upgrade'
}

// What the page shows after POST /api/admin/plugins: 'secret' (new client, show it once), 'no-secret' (new install whose
// Keycloak client already existed: the server's message says to generate one) or 'upgrade' (the live secret is untouched).
export const installOutcome = (done) => (done.secret ? 'secret' : done.message ? 'no-secret' : 'upgrade')

// Deep link from the community hub: ?tab=catalog&plugin=<id>. 'missing' only means something once the catalog list has loaded.
export function deepLinkOf(query, catalogIds) {
  const id = query?.plugin
  const plugin = typeof id === 'string' && id.length <= 29 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) ? id : null
  return { tab: query?.tab === 'catalog' ? 'catalog' : null, plugin, missing: !!plugin && !catalogIds.includes(plugin) }
}
