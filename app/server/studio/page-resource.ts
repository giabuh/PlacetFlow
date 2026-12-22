// SPDX-License-Identifier: Apache-2.0
// Adds a shared page layout to an application. Ids are renewed, so a layout can be added twice.
import { generatedPages, resolveApp, type AppFlow } from './app.ts'
import type { Resource } from './resource.ts'
import { isWorkspace, LIMITS, type Block, type Page, type Workspace } from './workspace.ts'

export type PageResource = Extract<Resource, { kind: 'page' }>
// missing: fields the layout names that this workflow does not offer on that page. The blocks are added all the same, and the
// application's own findings and repair deal with them.
export type Placed = { ok: true; workspace: Workspace; page: string; blocks: string[]; missing: string[] } | { ok: false; problem: string }

const free = (base: string, used: Set<string>) => {
  let id = base
  for (let n = 2; used.has(id); n++) id = base + '-' + n
  used.add(id)
  return id
}
const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...flat(b.children ?? [])])

// at: where a group of blocks goes. index counts top-level blocks and defaults to the end. A whole page ignores it.
export function placeLayout(flow: AppFlow, w: Workspace, item: PageResource, at?: { page: string; index?: number }): Placed {
  const generated = generatedPages(flow, w)
  const all = [...w.pages, ...generated.filter((g) => !w.pages.some((p) => p.kind === g.kind && p.step === g.step))]
  const target = item.use === 'page' ? { id: free('page', new Set(all.map((p) => p.id))), kind: 'custom' as const, title: item.title, audience: [], nav: true, blocks: [] }
    : all.find((p) => p.id === at?.page)
  if (!target) return { ok: false, problem: 'Chọn trang để thêm các khối này.' }
  const used = new Set(flat(target.blocks).map((b) => b.id))
  const renew = (b: Block): Block => ({ ...structuredClone(b), id: free(b.type, used), ...(b.children && { children: b.children.map(renew) }) })
  const blocks = item.blocks.map(renew)
  const index = at?.index ?? target.blocks.length
  const page: Page = { ...target, blocks: [...target.blocks.slice(0, index), ...blocks, ...target.blocks.slice(index)] }
  if (flat(page.blocks).length > LIMITS.blocks) return { ok: false, problem: 'Mỗi trang chứa tối đa ' + LIMITS.blocks + ' khối. Xóa bớt khối rồi thử lại.' }
  const pages = w.pages.some((p) => p.id === page.id) ? w.pages.map((p) => (p.id === page.id ? page : p)) : [...w.pages, page]
  if (pages.length > LIMITS.pages) return { ok: false, problem: 'Ứng dụng lưu tối đa ' + LIMITS.pages + ' trang đã chỉnh. Xóa bớt trang rồi thử lại.' }
  const workspace = { ...w, pages }
  if (!isWorkspace(workspace)) return { ok: false, problem: 'Ứng dụng không nhận được bố cục này.' }
  const ids = flat(blocks).map((b) => b.id)
  const missing = resolveApp(flow, workspace).findings.filter((f) => f.code === 'field-missing' && f.page === page.id && ids.includes(f.block ?? '')).flatMap((f) => f.field ?? [])
  return { ok: true, workspace, page: page.id, blocks: ids, missing: [...new Set(missing)] }
}
