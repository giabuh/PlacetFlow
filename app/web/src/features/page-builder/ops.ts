// SPDX-License-Identifier: Apache-2.0
// Page edits as pure functions. Each takes the workspace the parent owns and answers with a complete valid one, or says why
// not. Editing a page the workflow generates stores that page first, in the same step.
import { generatedPages, type AppFlow } from '../../../../server/studio/app.ts'
import { isWorkspace, LIMITS, type Block, type BlockType, type Page, type Workspace } from '../../../../server/studio/workspace.ts'
import { allowedOn, catalog, isContainer, kindName } from './catalog.ts'

export type Refusal = 'not-found' | 'not-container' | 'wrong-page' | 'one-form' | 'too-many-blocks' | 'too-deep' | 'inside-itself' | 'too-many-pages'
  | 'too-many-links' | 'generated' | 'expression' | 'invalid'
// id: the block or page the edit leaves in hand. An edit that changes nothing answers with the same workspace object.
export type Edit = { ok: true; workspace: Workspace; id: string } | { ok: false; reason: Refusal }
// index: position among the children of parent; null is the page itself.
export type Place = { parent: string | null; index: number }

const no = (reason: Refusal): Edit => ({ ok: false, reason })
const slot = (p: Pick<Page, 'id' | 'kind' | 'step'>) => (p.kind === 'custom' ? 'custom:' + p.id : p.kind + ':' + (p.step ?? ''))

// Stored pages over generated ones, in the order resolveApp shows them, with blocks as they are stored.
export function pagesOf(flow: AppFlow, w: Workspace): Page[] {
  const stored = new Map(w.pages.map((p) => [slot(p), p]))
  // A workflow nobody has named yet gives pages without a title, which cannot be stored.
  const generated = generatedPages(flow, w).map((p) => (p.title ? p : { ...p, title: kindName(p.kind) }))
  const slots = new Set(generated.map(slot))
  return [...generated.map((p) => stored.get(slot(p)) ?? p), ...w.pages.filter((p) => !slots.has(slot(p)))]
}
export const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...flat(b.children ?? [])])
const height = (b: Block): number => 1 + Math.max(0, ...(b.children ?? []).map(height))
export const findBlock = (blocks: Block[], id: string) => flat(blocks).find((b) => b.id === id)
// The way down to a block, from the page to the block itself.
export function pathTo(blocks: Block[], id: string): Block[] {
  for (const b of blocks) {
    if (b.id === id) return [b]
    const below = pathTo(b.children ?? [], id)
    if (below.length) return [b, ...below]
  }
  return []
}
function freeId(base: string, used: Set<string>) {
  let id = base
  for (let n = 2; used.has(id); n++) id = base + '-' + n
  used.add(id)
  return id
}

// Every edit leaves through here, so none can hand the parent something the definition would refuse.
function leave(workspace: Workspace, id: string): Edit {
  if (workspace.pages.length > LIMITS.pages) return no('too-many-pages')
  if (workspace.registers.length > 10 || workspace.workflows.length > 10) return no('too-many-links')
  return isWorkspace(workspace) ? { ok: true, workspace, id } : no(/[$#]\{/.test(JSON.stringify(workspace)) ? 'expression' : 'invalid')
}
function savePage(w: Workspace, page: Page, id: string): Edit {
  const pages = w.pages.some((p) => p.id === page.id) ? w.pages.map((p) => (p.id === page.id ? page : p)) : [...w.pages, page]
  return leave({ ...w, pages }, id)
}
function put(blocks: Block[], at: Place, block: Block): Block[] {
  if (at.parent === null) return [...blocks.slice(0, at.index), block, ...blocks.slice(at.index)]
  return blocks.map((b) => (b.children ? { ...b, children: b.id === at.parent ? put(b.children, { parent: null, index: at.index }, block) : put(b.children, at, block) } : b))
}
// Why this subtree may not land there, or null.
function cannotPlace(page: Page, at: Place, block: Block): Refusal | null {
  const way = at.parent === null ? [] : pathTo(page.blocks, at.parent)
  if (at.parent !== null && !way.length) return 'not-found'
  if (way.length && !isContainer(way.at(-1)!.type)) return 'not-container'
  return way.length + height(block) > LIMITS.depth ? 'too-deep' : null
}
function cannotAdd(page: Page, at: Place, block: Block): Refusal | null {
  const added = flat([block])
  if (added.some((b) => !allowedOn(b.type, page.kind))) return 'wrong-page'
  if (added.some((b) => b.type === 'form') && flat(page.blocks).some((b) => b.type === 'form')) return 'one-form'
  if (flat(page.blocks).length + added.length > LIMITS.blocks) return 'too-many-blocks'
  return cannotPlace(page, at, block)
}

const without = (blocks: Block[], id: string): Block[] =>
  blocks.filter((b) => b.id !== id).map((b) => (b.children ? { ...b, children: without(b.children, id) } : b))
// Where a block is now.
export function placeOf(blocks: Block[], id: string): Place | null {
  const way = pathTo(blocks, id)
  if (!way.length) return null
  const parent = way.at(-2)
  return { parent: parent?.id ?? null, index: (parent?.children ?? blocks).findIndex((b) => b.id === id) }
}
const pageIn = (flow: AppFlow, w: Workspace, id: string) => pagesOf(flow, w).find((p) => p.id === id)

export function insertBlock(flow: AppFlow, w: Workspace, pageId: string, type: BlockType, at: Place): Edit {
  const page = pageIn(flow, w, pageId)
  if (!page) return no('not-found')
  const id = freeId(type, new Set(flat(page.blocks).map((b) => b.id)))
  const block: Block = { id, type, ...catalog()[type].start, ...(isContainer(type) && { children: [] }) }
  const refusal = cannotAdd(page, at, block)
  return refusal ? no(refusal) : savePage(w, { ...page, blocks: put(page.blocks, at, block) }, id)
}

// at counts positions on the page as it is, with the block still in its old place.
export function moveBlock(flow: AppFlow, w: Workspace, pageId: string, id: string, at: Place): Edit {
  const page = pageIn(flow, w, pageId)
  const from = page && placeOf(page.blocks, id)
  if (!page || !from) return no('not-found')
  const block = findBlock(page.blocks, id)!
  if (at.parent !== null && findBlock([block], at.parent)) return no('inside-itself')
  const refusal = cannotPlace(page, at, block)
  if (refusal) return no(refusal)
  const index = at.parent === from.parent && at.index > from.index ? at.index - 1 : at.index
  if (at.parent === from.parent && index === from.index) return { ok: true, workspace: w, id }
  return savePage(w, { ...page, blocks: put(without(page.blocks, id), { parent: at.parent, index }, block) }, id)
}

export type Way = 'up' | 'down' | 'in' | 'out'
// The place one step away, for buttons and keys. In: the container just before, or else the one just after.
export function nudge(blocks: Block[], id: string, way: Way): Place | null {
  const from = placeOf(blocks, id)
  if (!from) return null
  const beside = from.parent === null ? blocks : findBlock(blocks, from.parent)!.children!
  if (way === 'up') return from.index > 0 ? { ...from, index: from.index - 1 } : null
  if (way === 'down') return from.index < beside.length - 1 ? { ...from, index: from.index + 2 } : null
  if (way === 'out') {
    const parent = from.parent === null ? null : placeOf(blocks, from.parent)!
    return parent && { ...parent, index: parent.index + 1 }
  }
  const [before, after] = [beside[from.index - 1], beside[from.index + 1]]
  if (before?.children) return { parent: before.id, index: before.children.length }
  return after?.children ? { parent: after.id, index: 0 } : null
}

export function duplicateBlock(flow: AppFlow, w: Workspace, pageId: string, id: string): Edit {
  const page = pageIn(flow, w, pageId)
  const from = page && placeOf(page.blocks, id)
  if (!page || !from) return no('not-found')
  const used = new Set(flat(page.blocks).map((b) => b.id))
  const renew = (b: Block): Block => ({ ...b, id: freeId(b.type, used), ...(b.children && { children: b.children.map(renew) }) })
  const copy = renew(findBlock(page.blocks, id)!)
  const at = { ...from, index: from.index + 1 }
  const refusal = cannotAdd(page, at, copy)
  return refusal ? no(refusal) : savePage(w, { ...page, blocks: put(page.blocks, at, copy) }, copy.id)
}

export function removeBlock(flow: AppFlow, w: Workspace, pageId: string, id: string): Edit {
  const page = pageIn(flow, w, pageId)
  if (!page || !findBlock(page.blocks, id)) return no('not-found')
  return savePage(w, { ...page, blocks: without(page.blocks, id) }, id)
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const linked = (list: string[], key: string | undefined) => (key === undefined || list.includes(key) ? list : [...list, key])
// An undefined value clears the setting. A register or workflow a block uses joins the application's links.
export function updateBlock(flow: AppFlow, w: Workspace, pageId: string, id: string, change: Partial<Omit<Block, 'id' | 'type' | 'children'>>): Edit {
  const page = pageIn(flow, w, pageId)
  const block = page && findBlock(page.blocks, id)
  if (!page || !block) return no('not-found')
  const next = Object.fromEntries(Object.entries({ ...block, ...change }).filter(([, v]) => v !== undefined)) as Block
  if (same(next, block)) return { ok: true, workspace: w, id }
  const swap = (blocks: Block[]): Block[] => blocks.map((b) => (b.id === id ? next : b.children ? { ...b, children: swap(b.children) } : b))
  return savePage({ ...w, registers: linked(w.registers, change.register),
    workflows: linked(w.workflows, change.action?.kind === 'start' ? change.action.workflow : undefined) }, { ...page, blocks: swap(page.blocks) }, id)
}

export function updatePage(flow: AppFlow, w: Workspace, id: string, change: Partial<Pick<Page, 'title' | 'audience' | 'nav'>>): Edit {
  const page = pageIn(flow, w, id)
  if (!page) return no('not-found')
  const next = { ...page, ...change }
  return same(next, page) ? { ok: true, workspace: w, id } : savePage(w, next, id)
}
export const renamePage = (flow: AppFlow, w: Workspace, id: string, title: string) => updatePage(flow, w, id, { title: title.trim() })

export function addPage(flow: AppFlow, w: Workspace, title: string): Edit {
  const id = freeId('page', new Set(pagesOf(flow, w).map((p) => p.id)))
  return savePage(w, { id, kind: 'custom', title, audience: [], nav: true, blocks: [] }, id)
}
// Stores a generated page as it is now. The other edits do this by themselves.
export function customizePage(flow: AppFlow, w: Workspace, id: string): Edit {
  const page = pageIn(flow, w, id)
  if (!page) return no('not-found')
  return w.pages.includes(page) ? { ok: true, workspace: w, id } : savePage(w, page, id)
}
const drop = (w: Workspace, id: string): Edit =>
  (w.pages.some((p) => p.id === id) ? leave({ ...w, pages: w.pages.filter((p) => p.id !== id) }, id) : { ok: true, workspace: w, id })
export const isGenerated = (flow: AppFlow, w: Workspace, id: string) => generatedPages(flow, w).some((g) => slot(g) === slot(pageIn(flow, w, id) ?? { id, kind: 'custom' }))
// A page of the workflow goes back to following it. Only a page the workflow no longer makes can be removed.
export const resetPage = (flow: AppFlow, w: Workspace, id: string): Edit => (isGenerated(flow, w, id) ? drop(w, id) : no('not-found'))
export const removePage = (flow: AppFlow, w: Workspace, id: string): Edit => (isGenerated(flow, w, id) ? no('generated') : drop(w, id))
