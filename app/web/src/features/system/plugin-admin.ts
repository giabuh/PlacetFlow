// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the plugin admin page: what a manifest may touch, and what an install preview allows.
import type { PluginContract, PluginInstallResponse, PluginManifest, PluginPreviewResponse } from '../../../../server/plugins/types.ts'

export type InstallState = 'invalid' | 'new' | 'upgrade' | 'major-blocked'
export type InstallOutcome = 'secret' | 'no-secret' | 'upgrade'

const names = (list: Array<{ id: string; label?: string }> | null | undefined): string => (list ?? []).map((x) => x.label || x.id).join(', ')

// The lines an admin reads before installing: reads, writes, branches, egress, license.
function dataLines(m: PluginContract): string[] {
  const reads = names(m.reads), writes = names(m.writes)
  return [
    reads ? `Đọc từ hồ sơ: ${reads}` : 'Không đọc dữ liệu nào của hồ sơ',
    writes ? `Ghi lại vào hồ sơ: ${writes}` : 'Không ghi dữ liệu nào vào hồ sơ',
    `Chia trường hợp: ${names(m.ports)}`,
  ]
}

export function permissionLines(m: PluginManifest): string[] {
  const egress = m.egress ?? []
  return [
    ...(m.schema === 2 ? m.operations.flatMap((op) => [op.title, ...dataLines(op)]) : dataLines(m)),
    egress.length ? `Gửi dữ liệu ra ngoài tới: ${egress.join(', ')}` : 'Không gửi dữ liệu ra ngoài',
    `Giấy phép: ${m.license}`,
  ]
}

// 'invalid' (problems, or nothing to install), 'new', 'upgrade' (same major), 'major-blocked' (new major: the server
// refuses it with the list of processes still on the old major, so the page warns before and shows that list after).
export function installState(answer: Pick<PluginPreviewResponse, 'manifest' | 'problems' | 'upgrade'> | null | undefined): InstallState {
  if (!answer?.manifest || answer.problems?.length) return 'invalid'
  if (!answer.upgrade) return 'new'
  return answer.upgrade.major ? 'major-blocked' : 'upgrade'
}

// What the page shows after POST /api/admin/plugins: 'secret' (new client, show it once), 'no-secret' (new install whose
// Keycloak client already existed: the server's message says to generate one) or 'upgrade' (the live secret is untouched).
export const installOutcome = (done: Partial<PluginInstallResponse>): InstallOutcome => (done.secret ? 'secret' : done.message ? 'no-secret' : 'upgrade')

// Deep link from the community hub: ?tab=catalog&plugin=<id>. 'missing' only means something once the catalog list has loaded.
export function deepLinkOf(query: Record<string, string | undefined> | null | undefined, catalogIds: string[]): { tab: 'catalog' | null; plugin: string | null; missing: boolean } {
  const id = query?.plugin
  const plugin = typeof id === 'string' && id.length <= 29 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) ? id : null
  return { tab: query?.tab === 'catalog' ? 'catalog' : null, plugin, missing: !!plugin && !catalogIds.includes(plugin) }
}
