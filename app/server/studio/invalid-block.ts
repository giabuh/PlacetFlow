// SPDX-License-Identifier: Apache-2.0
// Where a page setting is wrong, for the person who writes the file. isWorkspace only answers yes or no.
import { defaultWorkspace, isWorkspace, LIMITS } from './workspace.ts'

const WRONG = 'thiết lập không hợp lệ.'
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const valid = (page: unknown) => isWorkspace({ ...defaultWorkspace(), pages: [page] })
const holds = (blocks: unknown[]) => valid({ id: 'page', kind: 'custom', title: 'x', audience: [], nav: true, blocks })
const nameOf = (v: Record<string, unknown>) => [v.title, v.id].find((x) => typeof x === 'string' && x) ?? '?'

// The file may come from a stranger: neither the depth nor the length of the answer follows it.
const MOST = 20
export function invalidBlocks(blocks: unknown, depth = 1): string[] {
  return (Array.isArray(blocks) && depth <= LIMITS.depth ? blocks : []).filter((b) => !holds([b])).flatMap((b) => {
    if (!isObj(b)) return ['khối “?”: ' + WRONG]
    const inside = invalidBlocks(b.children, depth + 1)
    return inside.length ? inside : ['khối “' + nameOf(b) + '”: ' + WRONG]
  }).slice(0, MOST)
}
export function invalidPages(workspace: unknown): string[] {
  const pages = isObj(workspace) && Array.isArray(workspace.pages) ? workspace.pages : []
  return pages.filter((p) => !valid(p)).flatMap((p) => {
    const at = 'Trang “' + (isObj(p) ? nameOf(p) : '?') + '”', inside = isObj(p) ? invalidBlocks(p.blocks) : []
    return inside.length ? inside.map((x) => at + ', ' + x) : [at + ': ' + WRONG]
  }).slice(0, MOST)
}
