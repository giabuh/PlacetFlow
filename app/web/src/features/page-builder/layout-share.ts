// SPDX-License-Identifier: Apache-2.0
// A page layout as a file: read one a stranger made, match its fields to this workflow, or write one from a page. Reading only
// looks; the page joins the application in one edit.
import { contextOf, resolveApp, type AppFlow, type FlowField } from '../../../../server/studio/app.ts'
import { placeLayout, type PageResource } from '../../../../server/studio/page-resource.ts'
import { resource, resourceFormat, sharedPages } from '../../../../server/studio/resource.ts'
import type { Block, Condition, FieldRule, Page, PageKind, Workspace } from '../../../../server/studio/workspace.ts'
import { t } from '../../core/terms.ts'
import { readZip, type PickedFile } from '../canvas/model/zip-read.ts'
import { allowedOn, kindName, nameOf } from './catalog.ts'
import { flat, pagesOf } from './ops.ts'

const MAX_FILE = 256 * 1024
const MOST = 400 // characters of an error that may quote the file
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export async function readLayout(file: PickedFile): Promise<PageResource> {
  if (!/\.(json|zip)$/i.test(file.name)) throw new Error('Chọn tệp JSON hoặc ZIP của một mẫu trang.')
  if (file.size! > MAX_FILE) throw new Error('Chọn tệp dưới 256 KB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text: string
  if (/\.zip$/i.test(file.name)) text = (await readZip(bytes, 'resource'))[0].content
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { throw new Error('Tệp không phải văn bản UTF-8.') }
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Error('Tệp bị hỏng hoặc thiếu nội dung nên không đọc được. Tải lại tệp rồi thử lại.') }
  const format = isObj(value) && typeof value.format === 'string' ? value.format : ''
  if (format.startsWith('placetflow-application/')) throw new Error(`Đây là gói ứng dụng, không phải mẫu trang. Muốn dùng gói này, bấm Tạo ${t('quyTrinh')} rồi chọn Mở từ tệp.`)
  if (Number(/^placetflow-resource\/(\d{1,6})$/.exec(format)?.[1]) > 1) throw new Error('Mẫu này được tạo từ phiên bản PlacetFlow mới hơn. Cập nhật PlacetFlow rồi thử lại.')
  if (format !== resourceFormat || (value as Record<string, unknown>).kind !== 'page') throw new Error('Tệp này không phải mẫu trang của PlacetFlow.')
  try { return resource(value) as PageResource } catch (e) {
    const { message } = e as Error
    throw new Error('Mẫu trang này chưa dùng được. ' + (message.length > MOST ? message.slice(0, MOST) + '…' : message))
  }
}

// type: what a matched field has to be for the block to work with it.
// hidden, names: the blocks where the layout hides the field or shows it under another name.
export type FieldUse = { id: string; label: string; blocks: string[]; type: 'number' | 'text' | 'any'; hidden: string[]; names: Record<string, string[]> }
export type Matches = Record<string, string>

export function fieldUses(item: PageResource): FieldUse[] {
  const uses = new Map<string, FieldUse>()
  for (const b of flat(item.blocks)) {
    const see = (id: string | undefined, type: FieldUse['type'] = 'any') => {
      if (id === undefined) return
      const u = uses.get(id) ?? { id, label: '', blocks: [], type: 'any', hidden: [], names: {} }
      uses.set(id, { ...u, label: u.label || (b.fields?.labels && Object.hasOwn(b.fields.labels, id) ? b.fields.labels[id] : ''),
        type: u.type === 'any' ? type : u.type, blocks: [...new Set([...u.blocks, nameOf(b)])] })
    }
    see(b.measure?.sum, 'number')
    see(b.measure?.field)
    for (const id of [...b.fields?.order ?? [], ...b.fields?.hide ?? [], ...Object.keys(b.fields?.labels ?? {})]) see(id)
    for (const id of b.fields?.hide ?? []) uses.get(id)!.hidden = [...new Set([...uses.get(id)!.hidden, nameOf(b)])]
    for (const [id, name] of Object.entries(b.fields?.labels ?? {})) {
      const u = uses.get(id)!
      uses.set(id, { ...u, names: { ...u.names, [name]: [...new Set([...Object.hasOwn(u.names, name) ? u.names[name] : [], nameOf(b)])] } })
    }
    for (const c of b.when ?? []) see(c.field, typeof c.value === 'number' ? 'number' : c.value === undefined ? 'any' : 'text')
  }
  return [...uses.values()]
}

const offeredOn = (flow: AppFlow, kind: PageKind, step?: string): FlowField[] => (kind === 'create' ? flow.start.fields : contextOf(flow, step))
export const matchOptions = (use: FieldUse, flow: AppFlow, kind: PageKind, step?: string): FlowField[] =>
  offeredOn(flow, kind, step).filter((f) => use.type === 'any' || (f.type === 'long') === (use.type === 'number'))
// A field of the same name is only a first guess; the person sees it and can change it.
export const firstMatches = (item: PageResource, flow: AppFlow, kind: PageKind, step?: string): Matches =>
  Object.fromEntries(fieldUses(item).filter((u) => matchOptions(u, flow, kind, step).some((f) => f.id === u.id)).map((u) => [u.id, u.id]))

function withFields(b: Block, matches: Matches, pageId: (shared: string) => string): Block {
  const to = (id: string | undefined) => (id !== undefined && Object.hasOwn(matches, id) && matches[id]) || undefined
  const list = (ids: string[] | undefined) => [...new Set((ids ?? []).flatMap((id) => to(id) ?? []))]
  const { fields, measure, when, action, children, ...rest } = b
  const [order, hide, labels] = [list(fields?.order), list(fields?.hide), Object.entries(fields?.labels ?? {}).flatMap(([id, s]) => (to(id) ? [[to(id)!, s]] : []))]
  const rule: FieldRule = { ...(order.length && { order }), ...(hide.length && { hide }), ...(labels.length && { labels: Object.fromEntries(labels) }) }
  const { sum, by, field } = measure ?? {}
  const amount = { ...(to(sum) && { sum: to(sum) }), ...(by === 'field' ? (to(field) ? { by, field: to(field) } : { by: 'stage' as const }) : by && { by }) }
  const conditions = (when ?? []).flatMap((c): Condition[] => (to(c.field) ? [{ ...c, field: to(c.field)! }] : []))
  return { ...rest, ...(Object.keys(rule).length && { fields: rule }), ...(Object.keys(amount).length && { measure: amount }), ...(conditions.length && { when: conditions }),
    ...(action && { action: action.kind === 'page' ? { ...action, page: pageId(action.page) } : action }), ...(children && { children: children.map((c) => withFields(c, matches, pageId)) }) }
}

// todo: what the added blocks still need, in the words of the application's own findings.
export type Added = { ok: true; workspace: Workspace; id: string; todo: string[] } | { ok: false; problem: string }
// A field without a match leaves the blocks that used it. at: the open page, for a group of blocks.
export function addLayout(flow: AppFlow, w: Workspace, item: PageResource, matches: Matches, at?: string): Added {
  const pages = pagesOf(flow, w)
  const kind = item.use === 'page' ? 'custom' : pages.find((p) => p.id === at)?.kind
  const misfit = kind && flat(item.blocks).find((b) => !allowedOn(b.type, kind))
  if (misfit) return { ok: false, problem: 'Khối ' + nameOf(misfit) + ' không dùng được ở loại trang này (' + kindName(kind) + ').' + (item.use === 'blocks' ? ' Mở một trang khác rồi thêm lại.' : '') }
  const pageId = (shared: string) => pages.find((p) => p.kind === shared)?.id ?? shared
  const placed = placeLayout(flow, w, { ...item, blocks: item.blocks.map((b) => withFields(b, matches, pageId)) }, at === undefined ? undefined : { page: at })
  if (!placed.ok) return placed
  const blocks = new Map(flat(placed.workspace.pages.find((p) => p.id === placed.page)!.blocks).filter((b) => placed.blocks.includes(b.id)).map((b) => [b.id, b]))
  const todo = resolveApp(flow, placed.workspace).findings.flatMap((f) => (f.page === placed.page && f.block && blocks.has(f.block) ? [nameOf(blocks.get(f.block)!) + ': ' + f.message] : []))
  return { ok: true, workspace: placed.workspace, id: placed.page, todo: [...new Set(todo)] }
}

export type LayoutMeta = { title: string; id: string; version: string }
// left: what stays here because it belongs to this application.
export type Shared = { item: PageResource | null; left: string[]; problems: string[] }
export function layoutFrom(page: Page, pages: Page[], meta: LayoutMeta): Shared {
  const left: string[] = []
  const strip = (b: Block): Block[] => {
    const name = nameOf(b)
    if (b.type === 'form') { left.push('Biểu mẫu của trang'); return [] }
    const { register, stages, when, action, children, ...rest } = b
    if (register) left.push(name + ': sổ đang chọn')
    if (stages) left.push(name + ': các bước được tính')
    const conditions = when?.filter((c) => c.value === undefined)
    if (when && conditions!.length < when.length) left.push(name + ': điều kiện so với một giá trị')
    const target = action?.kind === 'page' ? pages.find((p) => p.id === action.page)?.kind : undefined
    const shared = sharedPages.find((k) => k === target)
    const kept = action?.kind === 'create' ? action : shared && { kind: 'page' as const, page: shared }
    if (action && !kept) left.push(name + (action.kind === 'start' ? ': ' + t('quyTrinh') + ' được bắt đầu' : ': trang được mở'))
    const inside = children?.flatMap(strip)
    if (children?.length && !inside!.length) return []
    return [{ ...rest, ...(conditions?.length && { when: conditions }), ...(kept && { action: kept }), ...(inside && { children: inside }) }]
  }
  const blocks = page.blocks.flatMap(strip)
  const problems = [
    ...(meta.title.trim() ? [] : ['Tên mẫu không để trống.']),
    ...(/^[a-z][a-z0-9-]{2,39}$/.test(meta.id) ? [] : ['Mã mẫu có từ 3 đến 40 ký tự, bắt đầu bằng chữ, gồm chữ thường không dấu, số và gạch ngang.']),
    ...(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(meta.version) ? [] : ['Phiên bản gồm ba số, ví dụ 1.2.0.']),
    ...(blocks.length ? [] : ['Trang này không có khối nào chia sẻ được. Biểu mẫu đi theo bước của ' + t('quyTrinh') + ' nên không nằm trong mẫu.']),
  ]
  if (problems.length) return { item: null, left, problems }
  const item = { format: resourceFormat, kind: 'page', id: meta.id, version: meta.version, title: meta.title.trim(), use: page.kind === 'home' || page.kind === 'custom' ? 'page' : 'blocks', blocks }
  try { return { item: resource(JSON.parse(JSON.stringify(item))) as PageResource, left, problems } } catch (e) { return { item: null, left, problems: [(e as Error).message] } }
}
