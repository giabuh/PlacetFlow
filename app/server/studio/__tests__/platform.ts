// SPDX-License-Identifier: Apache-2.0
// The data service and the engine as the release routes see them, in memory: drafts, releases, deployments and register permissions.
import { HttpError } from '../../errors.ts'
import type { AppDraft } from '../generic.ts'

type Pending = { token: string; base: number | null; scope: string; source: AppDraft; artifact: string }
type Row = { id: string; owner: string; revision: number; active: number | null; source: AppDraft; pending: Pending | null }
type Switch = { p_app: string; p_revision: number; p_base: number | null; p_target: number; p_token: string | null; p_groups: string[]; p_definition: string; p_deployment: string }
type Body = Row & Switch & { p_book: string; p_actor: string; p_process: string; p_columns: number[] }
type Book = { id: string; owner: string }
type Grant = { book: string; process_key: string; owner: string; columns: number[] }
type Frozen = { app_id: string; revision: number; source: AppDraft; definition: string; deployment: string; artifact: string; scope: string }

// What jsonb gives back: object keys by length, then by bytes. A release must compile to the same bytes after a round trip.
const jsonb = <T>(v: T): T => JSON.parse(JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))) : x))

export function platform() {
  const apps: Row[] = []
  const releases: Frozen[] = []
  const deployments: { id: string; name: string; def: { id: string; key: string; deploymentId: string; suspended: boolean }; xml: string }[] = []
  const state = { user: { id: 'u1', username: 'ql', roles: ['quan-tri-quy-trinh', 'quan-ly'] }, roles: ['quan-ly', 'nhan-vien', 'kho', 'kiem-soat'],
    decisions: [] as string[], loseAnswer: false, tasks: [] as string[], switched: [] as Switch[], books: [] as Book[], grants: [] as Grant[], closed: false, beforePatch: () => {} }
  async function gw(_: string, path: string, opts: { method?: string; body?: Body; form?: FormData; raw?: boolean } = {}): Promise<unknown> {
    const url = new URL('http://x' + path)
    const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '')
    if (url.pathname === '/data/studio_app') {
      if (opts.method === 'POST') { const { owner, source } = jsonb(opts.body!); const row: Row = { id: crypto.randomUUID(), revision: 1, active: null, pending: null, owner, source }; apps.push(row); return [row] }
      if (opts.method === 'PATCH') state.beforePatch()
      const found = apps.filter((a) => (!eq('id') || a.id === eq('id')) && a.owner === eq('owner') && (!eq('revision') || a.revision === Number(eq('revision'))) &&
        (url.searchParams.get('pending') !== 'is.null' || !a.pending) && (!eq('pending->>token') || a.pending?.token === eq('pending->>token')))
      if (opts.method === 'PATCH') for (const a of found) Object.assign(a, jsonb(opts.body!))
      return found.map((a) => structuredClone({ ...a, ...(url.searchParams.get('select')?.includes('kind:') && { kind: a.source.kind ?? null }) }))
    }
    if (url.pathname === '/data/studio_release') return structuredClone(releases.filter((r) => (!eq('app_id') || r.app_id === eq('app_id')) &&
      (!eq('revision') || r.revision === Number(eq('revision')))).sort((a, b) => b.revision - a.revision))
    if (url.pathname === '/data/rpc/studio_switch') {
      const p = opts.body!
      state.switched.push(p)
      const a = apps.find((x) => x.id === p.p_app)!
      if (a.revision !== p.p_revision || a.active !== p.p_base || !p.p_groups.length || p.p_groups.some((g) => !state.roles.includes(g))) return false
      if (p.p_token) {
        if (a.pending?.token !== p.p_token) return false
        releases.push({ app_id: a.id, revision: a.revision, source: a.pending.source, definition: p.p_definition, deployment: p.p_deployment, artifact: a.pending.artifact, scope: a.pending.scope })
        a.pending = null
      } else a.revision++
      a.active = p.p_target
      return true
    }
    if (url.pathname === '/data/register_book') return state.books.filter((b) => b.id === eq('id'))
    if (url.pathname === '/data/register_workflow') return state.grants.filter((g) => g.book === eq('book') && g.process_key === eq('process_key') && g.owner === eq('owner'))
    if (url.pathname === '/data/rpc/register_allow') {
      const { p_book: book, p_actor: owner, p_process: process_key, p_columns: columns } = opts.body!
      if (state.closed) return false
      if (state.books.some((b) => b.id === book && b.owner === owner)) { state.grants.push({ book, process_key, owner, columns }); return true }
      return state.grants.some((g) => g.book === book && g.process_key === process_key)
    }
    if (url.pathname === '/data/vai_tro') return state.roles.map((ma) => ({ ma, ten: ma }))
    if (['/data/nguon_du_lieu', '/data/plugin', '/data/cau_hinh', '/data/ns_don_vi', '/data/ns_can_bo'].includes(url.pathname)) return []
    if (url.pathname === '/workflow-dmn/dmn-repository/decisions') return { total: state.decisions.includes(url.searchParams.get('key')!) ? 1 : 0 }
    if (url.pathname === '/workflow-dmn/dmn-repository/deployments') { state.decisions.push(...[...(await (opts.form!.get('file') as File).text()).matchAll(/<decision id="([^"]+)"/g)].map((m) => m[1])); return {} }
    if (url.pathname === '/workflow/repository/deployments') {
      if (opts.method !== 'POST') { const data = deployments.filter((d) => d.name === url.searchParams.get('name')); return { total: data.length, data } }
      const id = 'dep' + (deployments.length + 1)
      const file = opts.form!.get('file') as File
      const key = file.name.split('.')[0]
      deployments.push({ id, name: url.searchParams.get('deploymentName')!, xml: await file.text(), def: { id: key + ':' + (deployments.length + 1) + ':x', key, deploymentId: id, suspended: false } })
      if (state.loseAnswer) throw new HttpError(502, 'down')
      return { id }
    }
    if (url.pathname === '/workflow/repository/process-definitions') { const data = deployments.filter((d) => d.id === url.searchParams.get('deploymentId')).map((d) => d.def); return { total: data.length, data } }
    if (url.pathname.endsWith('/resourcedata')) return deployments.find((d) => url.pathname.includes(encodeURIComponent(d.def.id)))!.xml
    if (url.pathname === '/workflow/runtime/tasks') { const id = url.searchParams.get('processDefinitionId'); return { total: state.tasks.length, data: state.tasks.map((taskDefinitionKey) => ({ processDefinitionId: id, taskDefinitionKey })) } }
    throw new Error('Unexpected gateway request: ' + path)
  }
  return { apps, releases, deployments, state, gw }
}
