// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the extensions page: what a manifest may touch, the two lists, the state of a row, the command to run.
import type { CatalogListedEntry, PluginContract, PluginInstallResponse, PluginListItem, PluginManifest, PluginPreviewResponse } from '../../../../server/plugins/types.ts'
import type { Tone } from '../../ui/status.ts'
import { t } from '../../core/terms.ts'

export type InstallState = 'invalid' | 'new' | 'upgrade' | 'major-blocked'
// Where an extension is added from.
export type AddFrom = { mode: 'catalog'; entry: CatalogListedEntry } | { mode: 'url' } | { mode: 'file' }
export type InstallOutcome = 'secret' | 'no-secret' | 'upgrade'

const names = (list: Array<{ id: string; label?: string }> | null | undefined): string => (list ?? []).map((x) => x.label || x.id).join(', ')

function dataLines(m: PluginContract): string[] {
  const reads = names(m.reads), writes = names(m.writes)
  return [
    reads ? `Đọc từ ${t('hoSo')}: ${reads}` : `Không đọc dữ liệu nào của ${t('hoSo')}`,
    writes ? `Ghi lại vào ${t('hoSo')}: ${writes}` : `Không ghi dữ liệu nào vào ${t('hoSo')}`,
    `Trả lời một trong các kết quả: ${names(m.ports)}`,
  ]
}

// What an administrator reads before adding: per thing it does, then where it sends data.
export function permissionGroups(m: PluginManifest): { title: string; lines: string[] }[] {
  const egress = m.egress ?? []
  const out = egress.length ? `Gửi dữ liệu ra ngoài tới: ${egress.join(', ')}` : 'Không gửi dữ liệu ra ngoài'
  return m.schema === 2 ? [...m.operations.map((op) => ({ title: op.title, lines: dataLines(op) })), { title: '', lines: [out] }] : [{ title: '', lines: [...dataLines(m), out] }]
}

// 'invalid' (problems, or nothing to install), 'new', 'upgrade' (same major), 'major-blocked' (new major: the server
// refuses it with the list of processes still on the old major, so the page warns before and shows that list after).
export function installState(answer: Pick<PluginPreviewResponse, 'manifest' | 'problems' | 'upgrade'> | null | undefined): InstallState {
  if (!answer?.manifest || answer.problems?.length) return 'invalid'
  if (!answer.upgrade) return 'new'
  return answer.upgrade.major ? 'major-blocked' : 'upgrade'
}

// What the page shows after an install: 'secret' (new client, show it once), 'no-secret' (new install whose Keycloak client
// already existed: a key has to be made) or 'upgrade' (the live key is untouched).
export const installOutcome = (done: Partial<PluginInstallResponse>): InstallOutcome => (done.secret ? 'secret' : done.message ? 'no-secret' : 'upgrade')

// The id in a link from the community hub: ?tab=catalog&plugin=<id>.
export function linkedPlugin(query: Record<string, string | undefined> | null | undefined): string | null {
  const id = query?.plugin
  return typeof id === 'string' && id.length <= 29 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) ? id : null
}

// Where an extension comes from.
export type AddFrom = { mode: 'catalog'; entry: CatalogListedEntry } | { mode: 'url' } | { mode: 'file' }
export type Installed = PluginListItem & { update?: CatalogListedEntry; elsewhere?: CatalogListedEntry }

// One list of two parts. An installed extension carries its own newer version and, if another catalog has it too, that entry; what
// can be added is there once per catalog, in its newest version.
export function twoLists(plugins: PluginListItem[], entries: CatalogListedEntry[]): { installed: Installed[]; addable: CatalogListedEntry[] } {
  const have = new Set(plugins.map((p) => p.id))
  const rising = [...entries].sort((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true }))
  const last = (id: string, state: string) => rising.filter((e) => e.id === id && e.state === state).at(-1)
  const newest = new Map(rising.filter((e) => !have.has(e.id) && e.state === 'chua-cai').map((e) => [`${e.catalog.url} ${e.id}`, e]))
  return { installed: plugins.map((p) => ({ ...p, update: last(p.id, 'co-ban-moi'), elsewhere: last(p.id, 'nguon-khac') })), addable: [...newest.values()].sort((a, b) => a.title.localeCompare(b.title, 'vi')) }
}

export function installedState(p: Pick<PluginListItem, 'enabled' | 'disabled_reason' | 'connected'>): [Tone, string] {
  if (!p.enabled) return p.disabled_reason ? ['bad', 'Đã bị thu hồi'] : ['neutral', 'Đang tắt']
  return p.connected ? ['good', 'Đang chạy'] : ['wait', 'Chưa kết nối']
}

// The key goes into the command here, in the browser: the server never sends the two together (run-snippet.ts writes this place).
const SECRET_PLACE = '<dán khóa bí mật>'
export const withKey = (text: string, secret: string | null | undefined): string => (secret ? text.replaceAll(SECRET_PLACE, () => secret) : text)
export const replacing = (docker: string, clientId: string): string => `docker rm -f ${clientId}\n${docker}`
