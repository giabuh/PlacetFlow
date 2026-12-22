// SPDX-License-Identifier: Apache-2.0
// Presentation hints travel with a deployed definition. They never grant access to a target.
export const blocks = ['summary', 'links', 'tasks', 'history'] as const
export type Block = typeof blocks[number]
export type Workspace = {
  version: 1
  blocks: Block[]
  open: 'page' | 'panel' | 'dialog'
  view: 'list' | 'board'
  create: string
  subject: string
  registers: string[]
  workflows: string[]
}
export const defaultWorkspace = (): Workspace => ({
  version: 1, blocks: [...blocks], open: 'page', view: 'list',
  create: '', subject: '', registers: [], workflows: [],
})
export const studioKey = (id: string) => 'pfapp-' + id.replaceAll('-', '').slice(0, 16)

function unique(v: unknown, max: number, accepts: (value: string) => boolean): v is string[] {
  return Array.isArray(v) && v.length <= max && new Set(v).size === v.length &&
    v.every(x => typeof x === 'string' && accepts(x))
}
export function isWorkspace(value: unknown): value is Workspace {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  const keys = Object.keys(defaultWorkspace())
  const label = (s: unknown) => typeof s === 'string' && s.length <= 60 && s.trim() === s &&
    !/[\x00-\x1f\x7f]|[$#]\{/.test(s)
  return Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k)) &&
    v.version === 1 && unique(v.blocks, blocks.length, b => blocks.some(key => b === key)) && v.blocks.includes('tasks') &&
    (v.open === 'page' || v.open === 'panel' || v.open === 'dialog') && (v.view === 'list' || v.view === 'board') &&
    label(v.create) && label(v.subject) &&
    unique(v.registers, 10, id => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) &&
    unique(v.workflows, 10, key => /^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/.test(key))
}
export function workspaceOf(objects: Record<string,string>): Workspace | undefined {
  if (!objects.giaoDien) return
  try {
    const value: unknown = JSON.parse(objects.giaoDien)
    if (isWorkspace(value)) return value
  } catch { /* Never render untrusted definitions as instructions. */ }
}
