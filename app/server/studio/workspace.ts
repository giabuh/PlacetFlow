// SPDX-License-Identifier: Apache-2.0
// Presentation of an application, carried inside the deployed definition (data object giaoDien). Only what an administrator
// changed is stored: a page the workflow can generate is never written down, so it keeps following the workflow (app.ts).
// Nothing here grants access. The server filters pages, fields and records for the viewer before it answers.
import { palettes, type Palette } from './presentation.ts'

export const blockTypes = ['heading', 'text', 'divider', 'section', 'columns', 'tabs', 'button', 'links',
  'stats', 'chart', 'tasks', 'records', 'register', 'form', 'summary', 'history'] as const
export type BlockType = typeof blockTypes[number]
export const containers: readonly BlockType[] = ['section', 'columns', 'tabs']
export const pageKinds = ['home', 'create', 'record', 'step', 'custom'] as const
export type PageKind = typeof pageKinds[number]
export const views = ['list', 'table', 'board', 'calendar', 'gallery'] as const
export type View = typeof views[number]
export const scopes = ['all', 'mine', 'waiting', 'open', 'done'] as const
export type Scope = typeof scopes[number]
export const devices = ['desktop', 'tablet', 'phone'] as const
export type Device = typeof devices[number]
export const widths = [3, 4, 6, 8, 12] as const
export type Width = typeof widths[number]
export const tones = ['plain', 'accent', 'quiet'] as const
export const conditionOps = ['eq', 'ne', 'gt', 'lt', 'filled', 'empty'] as const

// Overrides on top of the fields the workflow offers. A field added later still appears; hiding one is explicit.
export type FieldRule = { order?: string[]; hide?: string[]; labels?: Record<string, string> }
// Presentation only. A hidden block is not a secret: restrict the step's fields (reads) for that.
export type Condition = { field: string; op: typeof conditionOps[number]; value?: string | number }
export type Action =
  | { kind: 'create' }
  | { kind: 'page'; page: string }
  // map: start field of the other workflow <- field of the open record.
  | { kind: 'start'; workflow: string; map: Record<string, string> }
export type Measure = { sum?: string; by?: 'stage' | 'month' | 'field'; field?: string }
export type Block = {
  id: string
  type: BlockType
  title?: string
  text?: string
  tone?: typeof tones[number]
  fields?: FieldRule
  view?: View
  scope?: Scope
  stages?: string[]
  measure?: Measure
  register?: string
  action?: Action
  when?: Condition[]
  width?: Partial<Record<Device, Width>>
  hideOn?: Device[]
  children?: Block[]
}
// audience: local role codes; empty means everyone who may open the application.
export type Page = { id: string; kind: PageKind; step?: string; title: string; audience: string[]; nav: boolean; blocks: Block[] }
// A case can belong to a row of a register that outlives it. code: the start field holding the row's code;
// columns: register column index <- start field.
export type RecordLink = { register: string; code: string; columns: Record<string, string> }
export type Workspace = {
  version: 2
  subject: string
  create: string
  open: 'page' | 'panel' | 'dialog'
  view: View
  palette: Palette
  pages: Page[]
  registers: string[]
  workflows: string[]
  record?: RecordLink
}
export const defaultWorkspace = (): Workspace => ({
  version: 2, subject: '', create: '', open: 'page', view: 'list', palette: 'blue', pages: [], registers: [], workflows: [],
})
export const studioKey = (id: string) => 'pfapp-' + id.replaceAll('-', '').slice(0, 16)

export const LIMITS = { pages: 40, blocks: 60, depth: 4, json: 100_000 }
const ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/
const FIELD = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/
const KEY = /^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/
const ROLE = /^[a-z0-9-]{1,64}$/
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const only = (v: Obj, need: string[], may: string[] = []) =>
  need.every((k) => Object.hasOwn(v, k)) && Object.keys(v).every((k) => need.includes(k) || may.includes(k))
const among = (list: readonly unknown[], v: unknown) => list.includes(v)
const matches = (re: RegExp) => (v: unknown): v is string => typeof v === 'string' && re.test(v)
const listOf = (v: unknown, max: number, ok: (x: unknown) => boolean) =>
  Array.isArray(v) && v.length <= max && new Set(v).size === v.length && v.every(ok)
// Flowable evaluates expressions in a data object, so none may travel in a label.
const label = (v: unknown, max = 60): v is string => typeof v === 'string' && v.length <= max && v.trim() === v && !/[\x00-\x1f\x7f]|[$#]\{/.test(v)
const prose = (v: unknown) => typeof v === 'string' && v.length <= 2000 && !/[\x00-\x09\x0b-\x1f\x7f]|[$#]\{/.test(v)
const mapOf = (v: unknown, max: number, key: (k: string) => boolean, value: (x: unknown) => boolean) =>
  isObj(v) && Object.keys(v).length <= max && Object.entries(v).every(([k, x]) => key(k) && value(x))
const optional = (v: Obj, k: string, ok: (x: unknown) => boolean) => !Object.hasOwn(v, k) || ok(v[k])

const isRule = (v: unknown) => isObj(v) && only(v, [], ['order', 'hide', 'labels']) &&
  optional(v, 'order', (x) => listOf(x, 100, matches(FIELD))) && optional(v, 'hide', (x) => listOf(x, 100, matches(FIELD))) &&
  optional(v, 'labels', (x) => mapOf(x, 100, matches(FIELD), (s) => label(s) && s !== ''))
const isCondition = (v: unknown) => isObj(v) && only(v, ['field', 'op'], ['value']) && matches(FIELD)(v.field) && among(conditionOps, v.op) &&
  (v.op === 'filled' || v.op === 'empty' ? v.value === undefined : label(v.value, 200) || (typeof v.value === 'number' && Number.isFinite(v.value)))
const isAction = (v: unknown) => isObj(v) && (
  (v.kind === 'create' && only(v, ['kind'])) ||
  (v.kind === 'page' && only(v, ['kind', 'page']) && matches(ID)(v.page)) ||
  (v.kind === 'start' && only(v, ['kind', 'workflow', 'map']) && matches(KEY)(v.workflow) && mapOf(v.map, 40, matches(FIELD), matches(FIELD))))
const isMeasure = (v: unknown) => isObj(v) && only(v, [], ['sum', 'by', 'field']) && optional(v, 'sum', matches(FIELD)) &&
  optional(v, 'by', (x) => among(['stage', 'month', 'field'], x)) && (v.by === 'field') === Object.hasOwn(v, 'field') && optional(v, 'field', matches(FIELD))
const isRecord = (v: unknown) => isObj(v) && only(v, ['register', 'code', 'columns']) && matches(UUID)(v.register) && matches(FIELD)(v.code) &&
  mapOf(v.columns, 20, (k) => /^1?[0-9]$/.test(k), matches(FIELD))

const BLOCK_KEYS = ['title', 'text', 'tone', 'fields', 'view', 'scope', 'stages', 'measure', 'register', 'action', 'when', 'width', 'hideOn', 'children']
function isPage(v: unknown): v is Page {
  if (!isObj(v) || !only(v, ['id', 'kind', 'title', 'audience', 'nav', 'blocks'], ['step']) || !matches(ID)(v.id) || !among(pageKinds, v.kind) ||
      !label(v.title) || !v.title || !listOf(v.audience, 20, matches(ROLE)) || typeof v.nav !== 'boolean' ||
      (v.kind === 'step') !== Object.hasOwn(v, 'step') || !optional(v, 'step', matches(ID))) return false
  const seen = new Set<string>()
  const block = (b: unknown, depth: number): boolean => {
    if (depth > LIMITS.depth || !isObj(b) || !only(b, ['id', 'type'], BLOCK_KEYS) || !matches(ID)(b.id) || seen.has(b.id) || !among(blockTypes, b.type)) return false
    seen.add(b.id)
    const holds = containers.includes(b.type as BlockType)
    return optional(b, 'title', (x) => label(x)) && optional(b, 'text', prose) && optional(b, 'tone', (x) => among(tones, x)) &&
      optional(b, 'fields', isRule) && optional(b, 'view', (x) => among(views, x)) && optional(b, 'scope', (x) => among(scopes, x)) &&
      optional(b, 'stages', (x) => listOf(x, 40, matches(ID))) && optional(b, 'measure', isMeasure) && optional(b, 'register', matches(UUID)) &&
      optional(b, 'action', isAction) && optional(b, 'when', (x) => Array.isArray(x) && x.length <= 5 && x.every(isCondition)) &&
      optional(b, 'width', (x) => mapOf(x, 3, (k) => among(devices, k), (w) => among(widths, w))) &&
      optional(b, 'hideOn', (x) => listOf(x, 2, (d) => among(devices, d))) &&
      (holds ? Array.isArray(b.children) && b.children.every((c) => block(c, depth + 1)) : !Object.hasOwn(b, 'children'))
  }
  return Array.isArray(v.blocks) && v.blocks.every((b) => block(b, 1)) && seen.size <= LIMITS.blocks
}

export function isWorkspace(value: unknown): value is Workspace {
  if (!isObj(value) || !only(value, Object.keys(defaultWorkspace()), ['record'])) return false
  const v = value
  if (v.version !== 2 || !label(v.subject) || !label(v.create) || !among(['page', 'panel', 'dialog'], v.open) || !among(views, v.view) ||
      !among(palettes, v.palette) || !listOf(v.registers, 10, matches(UUID)) || !listOf(v.workflows, 10, matches(KEY)) || !optional(v, 'record', isRecord) ||
      !Array.isArray(v.pages) || v.pages.length > LIMITS.pages || !v.pages.every(isPage)) return false
  const pages = v.pages as Page[]
  const single = pages.filter((p) => p.kind !== 'custom').map((p) => p.kind + ':' + (p.step ?? ''))
  return new Set(pages.map((p) => p.id)).size === pages.length && new Set(single).size === single.length && JSON.stringify(v).length <= LIMITS.json
}

// Version 1 only named the subject and the way a case opens. Everything it could say is still valid.
function upgrade(value: unknown): unknown {
  if (!isObj(value) || value.version !== 1) return value
  const { subject, create, open, view, registers, workflows } = value
  return { ...defaultWorkspace(), subject, create, open, view, registers, workflows }
}
export function workspaceOf(objects: Record<string, string>): Workspace | undefined {
  if (!objects.giaoDien) return
  try {
    const value = upgrade(JSON.parse(objects.giaoDien))
    if (isWorkspace(value)) return value
  } catch { /* An unreadable declaration falls back to the generated pages, never to instructions. */ }
}
