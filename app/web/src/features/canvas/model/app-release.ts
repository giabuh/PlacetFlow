// SPDX-License-Identifier: Apache-2.0
// An application's draft and releases on the server (/api/admin/studio, kind 'app'). Only requests and comparisons: the graph being
// edited stays in the Canvas's own store.
import type { AppDraft, describeApp, Finding, Impact } from '../../../../../server/studio/generic.ts'
import type { MigrationPreview } from '../../../../../server/studio/generic.ts'
import type { SentenceChange } from '../../../../../server/canvas/sentences.ts'
import { rekey } from '../../../../../server/studio/rekey.ts'
import { studioKey } from '../../../../../server/studio/workspace.ts'
import type { ApiOptions } from '../../../core/api.ts'
import { t } from '../../../core/terms.ts'
import { maTuTen } from './cong-khai.ts'
import type { CanvasGraph } from './types.ts'

export type AppScope = 'all' | 'page'
export type AppRow = { id: string; revision: number; active: number | null; slug: string; version: string }
export type AppSummary = { id: string; name: string; revision: number; active: number | null; kind?: string; edited?: boolean }
export type AppHistory = { active: number | null; revision: number; pending: { token: string; scope: AppScope } | null; releases: AppVersion[] }
// published_at, published_by: null for a version from before the server kept them. so: 1 for the first one. khac: what it changed
// against the one before, null for the first.
export type AppVersion = ReturnType<typeof describeApp> & { published_at: string | null; published_by: string | null; so: number; khac: string[] | null }
// cau: the steps that read differently from the release in use, null for a first one. stopped: that release takes no new case.
export type AppReport = Impact & { active: number | null; scope: AppScope; cau: SentenceChange[] | null; stopped?: true }
export type AppFinding = Finding
export type AppAction = 'recover' | 'cancel' | 'rollback'
type Api = <X>(path: string, options?: ApiOptions) => Promise<X>
export type AppSource = AppDraft
type Answer = Pick<AppRow, 'id' | 'revision' | 'active'> & { source: AppDraft }

export const SCOPES: Record<AppScope, string> = { all: 'Cả quy trình', page: 'Chỉ giao diện' }
const NEW_KEY = 'pfapp-moi'

// The key of an application comes from its id. A graph not saved yet carries a stand-in, so it never competes with a process of the same name.
// What is sent carries the stand-in too: the server sets the key itself, and one that changed between two saves would read as a
// changed workflow, which cannot be published as "Chỉ giao diện".
export function asApp(graph: CanvasGraph, id?: string): CanvasGraph {
  const key = id ? studioKey(id) : NEW_KEY
  return graph.process.key === key && graph.process.keySource === 'imported' ? graph : rekey(graph, key, 'imported')
}
export const slugOf = (name: string): string => {
  const slug = maTuTen(name).replace(/^[^a-z]+/, '')
  return slug.length > 2 ? slug : 'ung-dung'
}

type Pack = { slug: string; version: string }
export const packOf = (graph: CanvasGraph): Pack => ({ slug: slugOf(graph.process.name), version: '1.0.0' })
export const sourceOf = (graph: CanvasGraph, { slug, version }: Pack): AppSource => ({ kind: 'app', graph: asApp(graph), slug, version })

export function appClient(api: Api) {
  const post = <X>(row: AppRow, op: string, body: object) => api<X>(`/admin/studio/${row.id}/${op}`, { method: 'POST', body: { revision: row.revision, base: row.active, ...body } })
  return {
    async open(id: string): Promise<{ row: AppRow; source: AppSource; graph: CanvasGraph }> {
      const { revision, active, source } = await api<Answer>(`/admin/studio/${encodeURIComponent(id)}`)
      if (source.kind !== 'app') throw new Error('Ứng dụng này tạo bằng phiên bản trước. Mở từ mục Ứng dụng bản trước ở màn hình bắt đầu.')
      return { row: { id, revision, active, slug: source.slug, version: source.version }, source, graph: asApp(source.graph, id) }
    },
    // Without a row this makes the application. draft: the id of the new draft, so sending it again finds what the first try made; the
    // application's own id is the one in the answer.
    async save(row: AppRow | null, sent: AppSource, draft?: string): Promise<{ row: AppRow; source: AppSource }> {
      const { graph, slug, version } = sent
      const meta = { slug, version }
      const { id, revision, active, source } = row ? await post<Answer>(row, 'save', { source: sent })
        : await api<Answer>('/admin/studio', { method: 'POST', body: { graph, ...meta, ...(draft && { id: draft }) } })
      return { row: { id, revision, active, ...meta }, source: source ?? sent }
    },
    // source: the draft as the server gave it. A publication releases that one, whatever the board shows by then.
    review: (row: AppRow, source: AppSource, scope: AppScope | 'auto') => post<AppReport>(row, 'impact', { source, scope }),
    publish: (row: AppRow, scope: AppScope) => post<{ active: number }>(row, 'publish', { scope }),
    history: (row: AppRow) => api<AppHistory>(`/admin/studio/${row.id}/releases`),
    change: (row: AppRow, action: AppAction, at: { target?: number; token?: string }) => post<Pick<AppRow, 'revision' | 'active'>>(row, action, at),
    compare: (row: AppRow, target: number) => post<MigrationPreview>(row, 'migration-preview', { target }),
  }
}
export type AppClient = ReturnType<typeof appClient>

const canonical = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? ''
export const sameContent = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b)
const same = sameContent

// In the words of the person choosing between two copies; where blocks stand on the board is not a difference worth a line.
export function compareDrafts(server: CanvasGraph, mine: CanvasGraph): string[] {
  const out: string[] = []
  if (server.process.name !== mine.process.name) out.push(`Tên: “${server.process.name}” trên máy chủ, “${mine.process.name}” ở đây.`)
  const both = <X extends { id: string }>(word: string, a: X[], b: X[], name: (x: X) => string, body: (x: X) => unknown) => {
    const old = new Map(a.map((x) => [x.id, x]))
    for (const x of b) {
      const other = old.get(x.id)
      old.delete(x.id)
      if (!other) out.push(`${word} “${name(x)}” chỉ có ở đây.`)
      else if (!same(body(other), body(x))) out.push(`${word} “${name(x)}” khác nhau.`)
    }
    for (const x of old.values()) out.push(`${word} “${name(x)}” chỉ có trên máy chủ.`)
  }
  both('Bước', server.nodes, mine.nodes, (n) => n.name || n.id, ({ position, size, ...n }) => n)
  if (!same(server.edges, mine.edges)) out.push('Đường nối giữa các bước khác nhau.')
  const { pages: before = [], ...settings } = server.process.workspace ?? {}
  const { pages: after = [], ...now } = mine.process.workspace ?? {}
  both('Trang', before, after, (p) => p.title, (p) => p)
  if (!same(settings, now)) out.push('Thiết lập ứng dụng khác nhau.')
  const rest = ({ nodes, edges, notes, process: { name, workspace, key, keySource, ...process }, ...g }: CanvasGraph) => ({ ...g, process })
  if (!same(rest(server), rest(mine))) out.push(`Nhóm phụ trách hoặc thiết lập ${t('quyTrinh')} khác nhau.`)
  return out
}
