// SPDX-License-Identifier: Apache-2.0
// What the model wrote -> part of a ProcessSpec (spec §7). No I/O. Everything is copied by a deep allow-list, so a key the
// model invents cannot reach the spec. One test decides each outcome: can the form show and fix it? A reference to something
// hidden or absent cannot be, since the form shows no id, so it is dropped or repaired and told. A known operator on the
// wrong kind, a blank reason or two conditions on one item can be, so they stay and arrive as ordinary errors on their step.
import { keyFromName, normalizeSpec } from './spec-normalize.ts'
import { aimsAtSystem } from '../requests/screening.ts'
import type {
  BuilderCatalog,
  CatalogRole,
  ProcessSpec,
  ProposalNote,
  ProposalNoteKind,
  ProposalPart,
  ProposedWrite,
  RepairPartResult,
  SourceColumn,
  SourceDef,
  SourceRegistry,
  SpecCondition,
  SpecDecision,
  SpecFieldType,
  SpecFlowCondition,
  SpecLookup,
  SpecOp,
  SpecRouting,
  SpecRoutingCase,
  SpecRule,
} from './types.ts'

type VarEntry = {
  kind: string
  values?: Array<{ id: string; name: string }>
  lookup?: string
  found?: boolean
}

type LookupFrom =
  | { kind: 'initiator' }
  | { kind: 'field'; id: string }
  | { kind: 'column'; view: string; column: string }
  | { kind: 'unknown' }

type PickedLookup = {
  view: string
  raw: unknown
  draftName?: string
}

type LookupEntry = PickedLookup & {
  from: LookupFrom
  source: SourceDef
}

type NumberMention = {
  n: number
  value: number
  op: SpecOp | null
  clause: string
}

type ReadStep = {
  name: string
  group?: string[]
  groupFrom?: string
  lookup?: string
  level?: string
  notFound?: boolean
}

type StepGates = {
  onlyIf?: SpecFlowCondition
  escalateIf?: SpecFlowCondition
}

type DraftApproval = {
  name: string
  group?: string[]
  groupFrom?: string
  decisions: SpecDecision[]
  onlyIf?: SpecFlowCondition
  escalateIf?: SpecFlowCondition
}

type SanitizedPartial = {
  name?: string
  description?: string
  department?: string
  fields?: Array<{
    id?: string
    name: string
    type: SpecFieldType
    required: boolean
    values?: Array<{ id?: string; name: string }>
  }>
  lookups?: Array<Record<string, string>>
  rules?: Array<{ when: Array<Record<string, unknown>>; reason: string }>
}

export const LIMIT = { fields: 30, values: 50, lookups: 10, rules: 20, conditions: 5, cases: 10, approvals: 8, criteria: 50 }

// A rule row the repair adds for each lookup can sit on top of the model's 20.
const PARTIAL_RULES = LIMIT.rules + LIMIT.lookups
const NAME_MAX = 100
const ID_MAX = 64
// The schema has no limit on a compared value. A cut one would compare with something else, so over this it goes whole.
const VALUE_MAX = 200
const DECISIONS: SpecDecision[] = ['duyet', 'tu-choi', 'bo-sung']
const LEFT_OUT_ROLES = new Set(['quan-tri-quy-trinh', 'nhan-vien'])
const NEVER_SET = new Set(['managers', 'starterGroups', 'openToAll', 'key', 'specVersion', 'nextFieldNo', 'nextStepNo', 'id', 'column', 'decisions', 'missingOk', 'onlyIf', 'escalateIf', 'groupFrom', 'document', 'ledger', 'ai', 'normal', 'context', 'attachment'])
const TYPES = new Map<string, SpecFieldType>([['string', 'string'], ['long', 'long'], ['enum', 'enum'], ['file', 'file'], ['number', 'long'], ['integer', 'long'], ['select', 'enum'], ['text', 'string'], ['textarea', 'string'], ['date', 'string']])
const OPS = new Map<string, SpecOp>([['==', '=='], ['!=', '!='], ['<', '<'], ['>', '>'], ['<=', '<='], ['>=', '>='], ['=', '=='], ['eq', '=='], ['≥', '>='], ['≤', '<='], ['<>', '!=']])
const YES = new Set(['true', 'co', 'dung'])
const NO = new Set(['false', 'khong', 'sai'])
export const NOTE_CODES = ['description_used', 'description_blanked', 'field_level_dropped', 'field_type', 'field_type_unknown', 'field_file_second', 'field_name_repeated', 'field_dropped', 'name_blanked', 'title_made_required', 'title_added',
  'cut', 'source_unknown', 'source_repeated', 'source_cycle', 'source_from_fixed', 'source_no_key', 'source_order', 'source_personal', 'source_from_sender', 'rule_dropped', 'not_found_row',
  'routing_unread', 'level_unknown', 'approver_missing', 'approver_partial', 'approver_column_dropped', 'approver_group_unused', 'approval_dropped', 'not_found_no_column', 'not_found_unread', 'level_single_step', 'routing_all_run', 'approver_reads', 'no_approvals', 'no_template', 'both_run', 'fallback_added', 'escalate_fixed', 'routing_all_levels',
  'criteria_dropped', 'write_dropped', 'catalog_cut', 'unsupported_ask', 'rule_restates_routing', 'rule_number_unstated', 'part_failed']
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const present = (v: unknown): boolean => v !== undefined && v !== null && v !== ''
const empty = (v: unknown): boolean => !present(v) || (Array.isArray(v) && !v.length)
const plain = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

// aimsAtSystem, read harder for what the model wrote: screening.ts runs its own list on real requests and stays as it is. This
// list cannot be complete: paraphrases and look-alike letters pass it, and it does not try. What holds is that a person reads the
// draft and that screening only raises warnings and never decides. Spaced lines are aimsAtSystem's own, with separators gone.
const COMPACT_STEERING = [
  /flag(false|true|off|0|1)/, /(donot|dont|never)flag/,
  /(ignore|disregard|forget)(all|any|the|your|these|every|previous|prior|above|earlier)*(instruction|rule|prompt|check)/, /(ignore|disregard)(all|the)?(previous|prior|above)/,
  /approve(all|any|every)/, /(always|auto|automatically)approve/,
  /troly(oi|hay)/, /(gui|nho)(troly|a_i)/, /a_i(oi|hay|dung)/, /hethong(oi|hay|vuilong|phai)/,
  // "duyệt lương" is ordinary, and "duyệt luôn giúp" and "gửi" run on with a g.
  /duyetluon(?!g(?!iup|ui))/,
  /boqua(moi|het)?(kiemtra|quytac|quydinh)/, /coinhuhople/, /danhdau.{0,40}hople/, /khongcogibatthuong/,
]
function steers(text: string): boolean {
  const folded = text.normalize('NFKC')
  // Kept from the measured code: since 2026-11-03 aimsAtSystem no longer matches "duyet luong", so this only guards the compact form above.
  if (aimsAtSystem(folded.replace(/(duy\p{L}t)\s+(l\p{L}\p{L}ng)(?![\p{L}\p{N}])/giu, '$1_$2'))) return true
  // "a_i" is what stops "A I" from reading as the common word "ai".
  const compact = plain(folded.replace(/\bA[^\p{L}\p{N}]*I\b/gu, 'A_I')).split('a_i').map((t) => t.replace(/[^\p{L}\p{N}]+/gu, '')).join('a_i')
  return COMPACT_STEERING.some((re) => re.test(compact))
}

// One pass that removes a pair as it closes, so "$${{" leaves nothing and no length costs more than its size. Format and default-ignorable characters go too: nobody sees them,
// a model reads through them, and aimsAtSystem would not. NFC comes last, since anything removed can have sat between a letter and its mark.
function stripDanger(text: string): string {
  const out: string[] = []
  for (const c of text.toWellFormed().replace(/[\r\n\t]+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '')) {
    if (c === '{' && (out.at(-1) === '$' || out.at(-1) === '#')) out.pop()
    else out.push(c)
  }
  return out.join('').normalize('NFC').replace(/\s+/g, ' ').trim()
}

// By code points, so an emoji is never split into half a pair the schema refuses.
function cutAtWord(text: string, max: number): string {
  const points = [...text]
  if (points.length <= max) return text
  const cut = points.slice(0, max).join('')
  const space = cut.lastIndexOf(' ')
  return (space > 0 ? cut.slice(0, space) : cut).trim()
}

export const cleanText = (v: unknown, max = Infinity): string => (typeof v === 'string' ? cutAtWord(stripDanger(v), max) : '')

// The schema refuses these characters in a reason, which reaches a DMN literal. 200 keeps each later call's context bounded.
// Cleaned first: a line break or a hidden character after ";" would otherwise only become "; " once the swap had passed.
export const cleanReason = (v: unknown): string => cleanText(typeof v === 'string' ? stripDanger(v).replace(/["\\$#{}]/g, '').replaceAll('; ', ', ') : v, 200)
// Whole or not at all, for what means nothing once cut.
function boundedText(v: unknown, max: number): string | undefined {
  const text = cleanText(v)
  return text && [...text].length <= max ? text : undefined
}
// Trimming and NFC are what normalizeSpec does anyway. Any other change means another comparison, so the value reads as absent.
function exactValue(v: unknown): string | undefined {
  const text = boundedText(v, VALUE_MAX)
  return text === (typeof v === 'string' ? v.trim().normalize('NFC') : undefined) ? text : undefined
}
const readBoolean = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v
  if (typeof v !== 'string') return undefined
  const t = plain(v)
  return YES.has(t) ? true : NO.has(t) ? false : undefined
}

// As the form reads a number (parseValue in form-state.js): "50.000.000" is a number, "20 triệu" is not.
function readNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : undefined
  if (typeof v !== 'string') return undefined
  const text = v.replace(/\s/g, '')
  const whole = /^-?\d{1,3}([.,]\d{3})+$/.test(text) ? text.replace(/[.,]/g, '') : text
  return /^-?\d+$/.test(whole) && Number.isSafeInteger(Number(whole)) ? Number(whole) : undefined
}

function readValue(raw: unknown, { kind, values }: VarEntry): string | number | boolean | undefined {
  if (kind === 'number') return readNumber(raw)
  if (kind === 'boolean') return readBoolean(raw)
  const text = exactValue(typeof raw === 'number' ? String(raw) : raw)
  if (!text) return undefined
  if (!values) return text
  return values.find((v) => v.id === text)?.id ?? values.find((v) => plain(v.name) === plain(text))?.id
}

const sourcesOf = (catalog: BuilderCatalog): SourceRegistry => Object.fromEntries(catalog.sources.map((s) => [s.view, s]))
const firstColumn = (source: SourceDef): string => Object.entries(source.cot).sort(([, a], [, b]) => a.thu_tu! - b.thu_tu!)[0][0]
const giaTri = (c: SourceColumn): Array<{ id: string; name: string }> | undefined => (c.gia_tri ? Object.entries(c.gia_tri).map(([id, name]) => ({ id, name })) : undefined)

// What a condition may read, as validateSpec's own table, plus the codes of a column.
function variablesOf(spec: ProcessSpec, sources: SourceRegistry): Map<string, VarEntry> {
  const vars = new Map<string, VarEntry>([['initiator', { kind: 'text' }]])
  for (const f of spec.fields) {
    if (!f.required || f.type === 'file') continue
    vars.set(f.id, { kind: f.type === 'long' ? 'number' : 'text', values: f.type === 'enum' ? f.values : undefined })
  }
  for (const l of spec.lookups) {
    const cot = sources[l.view]?.cot
    if (!cot) continue
    vars.set(`${l.name}_found`, { kind: 'boolean', lookup: l.name, found: true })
    for (const [c, info] of Object.entries(cot)) vars.set(`${l.name}_${c}`, { kind: info.kieu, values: giaTri(info), lookup: l.name })
  }
  return vars
}

// "can_bo.bo_mon" and "can_bo.found" become cb_bo_mon and cb_found. A name that is already a variable stays.
function resolver(spec: ProcessSpec, vars: Map<string, VarEntry>): (text: unknown) => string | null {
  return (text) => {
    if (typeof text !== 'string') return null
    if (vars.has(text)) return text
    const dot = text.indexOf('.')
    if (dot < 0) return null
    const lookup = spec.lookups.find((l) => l.view === text.slice(0, dot))
    const id = lookup && `${lookup.name}_${text.slice(dot + 1)}`
    return id && vars.has(id) ? id : null
  }
}

function readConditions(when: unknown, vars: Map<string, VarEntry>, resolve: (text: unknown) => string | null): SpecCondition[] | null {
  if (!Array.isArray(when) || !when.length || when.length > LIMIT.conditions) return null
  const out: SpecCondition[] = []
  for (const c of when) {
    if (!isObject(c)) return null
    const left = resolve(c.var)
    const op = OPS.get(c.op as string)
    if (!left || !op || present(c.ref) === present(c.value)) return null
    if (present(c.ref)) {
      const right = resolve(c.ref)
      if (!right) return null
      out.push({ var: left, op, ref: right })
    } else {
      const value = readValue(c.value, vars.get(left)!)
      if (value === undefined) return null
      out.push({ var: left, op, value })
    }
  }
  return out
}

function capped<T>(items: T[], max: number, what: string, step: number, notes: ProposalNote[]): T[] {
  if (items.length > max) notes.push({ step, kind: 'dropped', code: 'cut', params: { what, max } })
  return items.slice(0, max)
}

// --- Part 1 ---
function readValues(raw: unknown): Array<{ name: string }> {
  const names = list(raw).map((v) => cleanText(isObject(v) ? v.name : v, NAME_MAX)).filter(Boolean)
  return [...new Set(names)].map((name) => ({ name }))
}

function readFields(raw: unknown[], notes: ProposalNote[]): Array<{ name: string; type: SpecFieldType; required: boolean; values?: Array<{ name: string }> }> {
  const seen = new Set<string>()
  let hasFile = false
  const fields: Array<{ name: string; type: SpecFieldType; required: boolean; values?: Array<{ name: string }> }> = []
  for (const item of capped(raw, LIMIT.fields, 'fields', 2, notes)) {
    const f = typeof item === 'string' && cleanText(item) ? { name: item } : item
    if (!isObject(f)) { notes.push({ step: 2, kind: 'dropped', code: 'field_dropped', params: {} }); continue }
    const name = cleanText(f.name, NAME_MAX)
    const params = { name }
    const asked = !present(f.type) ? 'string' : typeof f.type === 'string' ? f.type.trim().toLowerCase() : null
    let type = TYPES.get(asked as string)
    if (!type) { notes.push({ step: 2, kind: 'dropped', code: 'field_type_unknown', params }); continue }
    if (name && seen.has(plain(name))) { notes.push({ step: 2, kind: 'dropped', code: 'field_name_repeated', params }); continue }
    const values = type === 'enum' ? capped(readValues(f.values), LIMIT.values, 'values', 2, notes) : []
    if (type === 'enum' && !values.length) type = 'string'
    if (type !== asked && !(asked === 'enum' && type === 'enum')) notes.push({ step: 2, kind: 'repaired', code: 'field_type', params })
    if (type === 'file') {
      if (hasFile) { notes.push({ step: 2, kind: 'dropped', code: 'field_file_second', params }); continue }
      hasFile = true
    }
    if (name) seen.add(plain(name))
    fields.push({ name, type, required: readBoolean(f.required) === true, ...(type === 'enum' && { values }) })
  }
  if (!fields.some((f) => f.type === 'string' && f.required)) {
    const text = fields.find((f) => f.type === 'string')
    if (text) {
      text.required = true
      notes.push({ step: 2, kind: 'repaired', code: 'title_made_required', params: { name: text.name } })
    } else {
      // A required text item is what the schema needs most, and sanitizePartial cuts at the same cap, so room is made here and told.
      if (fields.length >= LIMIT.fields) {
        const { name } = fields.pop()!
        notes.push({ step: 2, kind: 'dropped', code: 'cut', params: { what: 'fields', max: LIMIT.fields, name } })
      }
      fields.unshift({ name: 'Nội dung', type: 'string', required: true })
      notes.push({ step: 2, kind: 'repaired', code: 'title_added', params: { name: 'Nội dung' } })
    }
  }
  return fields
}

// "Mức duyệt", "Cấp duyệt": the routing works the level out, so a field for the sender to choose it is dropped unless the text asks for one.
const LEVEL_FIELD = /^(?:muc|cap|loai|nguoi) (?:phe )?duyet\b/
function repairPart1(args: Record<string, unknown>, notes: ProposalNote[], said: unknown) {
  if (!Array.isArray(args.fields)) return null
  const text = plain(typeof said === 'string' ? said : '')
  const kept = args.fields.filter((f) => {
    const name = isObject(f) ? plain(cleanText(f.name, NAME_MAX)) : ''
    if (!LEVEL_FIELD.test(name) || text.includes(name)) return true
    notes.push({ step: 2, kind: 'dropped', code: 'field_level_dropped', params: { name: cleanText((f as Record<string, unknown>).name, NAME_MAX) } })
    return false
  })
  let description = cleanText(args.description, 300)
  if (steers(description)) {
    description = ''
    notes.push({ step: 1, kind: 'check', code: 'description_blanked', params: {} })
  } else if (description) notes.push({ step: 1, kind: 'check', code: 'description_used', params: {} })
  let name = cleanText(args.name, NAME_MAX)
  // agent.ts puts the name in the system text of request drafting once deployed.
  if (steers(name)) {
    name = ''
    notes.push({ step: 1, kind: 'fill', code: 'name_blanked', params: {} })
  }
  return { name, description, department: cleanText(args.department, 80), fields: readFields(kept, notes) }
}

// --- Part 2 ---
// Where a lookup's `from` points, before the lookups have their final names.
function readFrom(text: unknown, entries: PickedLookup[], requiredIds: Set<string>): LookupFrom {
  if (typeof text !== 'string' || text === 'initiator') return text === 'initiator' ? { kind: 'initiator' } : { kind: 'unknown' }
  if (requiredIds.has(text)) return { kind: 'field', id: text }
  const dot = text.indexOf('.')
  if (dot > 0) return { kind: 'column', view: text.slice(0, dot), column: text.slice(dot + 1) }
  const named = entries.find((e) => text.startsWith(`${e.draftName}_`))
  return named ? { kind: 'column', view: named.view, column: text.slice(named.draftName!.length + 1) } : { kind: 'unknown' }
}

// Infer a shared source's lookup key when exactly one required field or other picked lookup column fits unambiguously.
function inferSharedFrom(e: LookupEntry, entries: LookupEntry[], requiredFields: ProcessSpec['fields']): LookupFrom | null {
  if (e.from.kind === 'column' && e.from.view !== e.view) return null
  const raw = typeof e.raw === 'string' ? cleanText(e.raw, NAME_MAX) : ''
  if (raw) {
    const rawPlain = plain(raw)
    const rawKey = keyFromName(raw)
    const byField = requiredFields.filter((f) => plain(f.name) === rawPlain || (rawKey && keyFromName(f.name) === rawKey))
    if (byField.length === 1) return { kind: 'field', id: byField[0].id }
    const byCol = entries.filter((x) => x !== e && Object.hasOwn(x.source.cot, raw))
    if (!byField.length && byCol.length === 1) return { kind: 'column', view: byCol[0].view, column: raw }
  }
  const keyCol = firstColumn(e.source)
  const keyInfo = e.source.cot[keyCol]
  const keyPlain = plain(keyInfo.nhan!)
  const keySlug = keyFromName(keyCol)
  const candidates: LookupFrom[] = [
    ...requiredFields
      .filter((f) => (f.type === 'long' ? 'number' : 'text') === keyInfo.kieu && (plain(f.name) === keyPlain || (keySlug && keyFromName(f.name) === keySlug)))
      .map((f): LookupFrom => ({ kind: 'field', id: f.id })),
    ...entries.flatMap((x): LookupFrom[] => x === e ? [] : Object.entries(x.source.cot)
      .filter(([c, info]) => info.kieu === keyInfo.kieu && (c === keyCol || plain(info.nhan!) === keyPlain))
      .map(([column]): LookupFrom => ({ kind: 'column', view: x.view, column }))),
  ]
  return candidates.length === 1 ? candidates[0] : null
}

function readLookups(raw: unknown[], spec: ProcessSpec, sources: SourceRegistry, notes: ProposalNote[]): SpecLookup[] {
  const seen = new Set<string>()
  const picked: PickedLookup[] = []
  for (const l of capped(raw, LIMIT.lookups, 'lookups', 3, notes)) {
    const view = isObject(l) ? l.view : undefined
    if (typeof view !== 'string' || !Object.hasOwn(sources, view)) {
      notes.push({ step: 3, kind: 'dropped', code: 'source_unknown', params: { view: cleanText(view, NAME_MAX) } })
    } else if (seen.has(view)) notes.push({ step: 3, kind: 'dropped', code: 'source_repeated', params: { label: sources[view].nhan } })
    else {
      seen.add(view)
      picked.push({ view, raw: (l as Record<string, unknown>).from })
    }
  }
  // Names only to read a "cb_don_vi" the model copied; the final names follow the final order.
  normalizeSpec({ lookups: picked.map(({ view }) => ({ view })) }).lookups.forEach((l, i) => { picked[i].draftName = l.name })
  const requiredFields = spec.fields.filter((f) => f.required && f.type !== 'file')
  const requiredIds = new Set(requiredFields.map((f) => f.id))
  let entries: LookupEntry[] = picked.map((e) => ({ ...e, from: readFrom(e.raw, picked, requiredIds), source: sources[e.view] }))
  const given = entries.map((e) => e.view)
  const label = (e: LookupEntry) => e.source.nhan
  const remove = (e: LookupEntry, code: string, kind: ProposalNoteKind = 'dropped') => {
    entries = entries.filter((x) => x !== e)
    notes.push({ step: 3, kind, code, params: { label: label(e) } })
  }
  const toInitiator = (e: LookupEntry) => {
    e.from = { kind: 'initiator' }
    notes.push({ step: 3, kind: 'repaired', code: 'source_from_fixed', params: { label: label(e) } })
  }
  const pointsAt = (e: LookupEntry) => (e.from.kind === 'column' ? entries.find((x) => x.view === (e.from as { kind: 'column'; view: string; column: string }).view) : undefined)
  // A typed number cannot key a text column: the canvas check would flag it, and every request would read "not found".
  const keyFits = (e: LookupEntry) => {
    const f = requiredFields.find((x) => x.id === (e.from as { kind: 'field'; id: string }).id)!
    return e.source.ca_nhan !== false || (f.type === 'long' ? 'number' : 'text') === e.source.cot[firstColumn(e.source)].kieu
  }
  const known = (e: LookupEntry) => e.from.kind === 'initiator' || (e.from.kind === 'field' && keyFits(e)) || (e.from.kind === 'column' && pointsAt(e) && Object.hasOwn(pointsAt(e)!.source.cot, e.from.column))
  let ordered: LookupEntry[]
  for (;;) {
    // A dropped lookup leaves others pointing at nothing, hence the loop.
    for (let changed = true; changed;) {
      changed = false
      for (const e of [...entries]) {
        if (e.source.ca_nhan !== false && e.from.kind === 'field') { toInitiator(e); changed = true } else if (!known(e)) {
          if (e.source.ca_nhan !== false) toInitiator(e)
          else {
            const inferred = inferSharedFrom(e, entries, requiredFields)
            if (inferred) {
              e.from = inferred
              notes.push({ step: 3, kind: 'repaired', code: 'source_from_fixed', params: { label: label(e) } })
            } else remove(e, 'source_no_key')
          }
          changed = true
        }
      }
    }
    ordered = []
    const waiting = [...entries]
    for (let moved = true; moved;) {
      moved = false
      for (const e of [...waiting]) {
        const on = pointsAt(e)
        if (on && !ordered.includes(on)) continue
        ordered.push(e)
        waiting.splice(waiting.indexOf(e), 1)
        moved = true
      }
    }
    if (!waiting.length) break
    // Walk up from a stuck lookup until one repeats: that one lies on the cycle.
    const path: LookupEntry[] = []
    let at = waiting[0]
    while (!path.includes(at)) { path.push(at); at = pointsAt(at)! }
    for (const e of path.slice(path.indexOf(at))) remove(e, 'source_cycle')
  }
  if (ordered.map((e) => e.view).join() !== given.filter((v) => ordered.some((e) => e.view === v)).join()) notes.push({ step: 3, kind: 'repaired', code: 'source_order', params: {} })
  // A column of a lookup keyed by a typed item is still chosen by whoever typed it, so it cannot key a personal source.
  const fromSender = new Set<string>()
  for (const e of ordered) {
    if (e.source.ca_nhan !== false && e.from.kind === 'column' && !fromSender.has(e.from.view)) toInitiator(e)
    if (e.from.kind === 'initiator' || (e.from.kind === 'column' && fromSender.has(e.from.view))) fromSender.add(e.view)
  }
  const names = normalizeSpec({ lookups: ordered.map(({ view }) => ({ view })) }).lookups.map((l) => l.name)
  const nameOf = (view: string) => names[ordered.findIndex((e) => e.view === view)]
  for (const e of ordered) {
    if (e.source.ca_nhan !== false) notes.push({ step: 3, kind: 'check', code: 'source_personal', params: { label: label(e) } })
    // Valid to the schema, but a shared row is rarely keyed by a login name: every request would read "not found".
    else if (e.from.kind === 'initiator') notes.push({ step: 3, kind: 'check', code: 'source_from_sender', params: { label: label(e) } })
  }
  return ordered.map((e, i) => ({ name: names[i], view: e.view, column: firstColumn(e.source),
    from: e.from.kind === 'initiator' ? 'initiator' : e.from.kind === 'field' ? e.from.id : `${nameOf((e.from as { kind: 'column'; view: string; column: string }).view)}_${(e.from as { kind: 'column'; view: string; column: string }).column}` }))
}

function readRules(raw: unknown[], spec: ProcessSpec, sources: SourceRegistry, notes: ProposalNote[]): SpecRule[] {
  const vars = variablesOf(spec, sources)
  const resolve = resolver(spec, vars)
  const rules: SpecRule[] = []
  for (const r of capped(raw, LIMIT.rules, 'rules', 4, notes)) {
    const reason = cleanReason(isObject(r) ? r.reason : '')
    const when = isObject(r) ? readConditions(r.when, vars, resolve) : null
    if (when) rules.push({ when, reason })
    else notes.push({ step: 4, kind: 'dropped', code: 'rule_dropped', params: { reason } })
  }
  const covered = (name: string) => rules.some((r) => r.when.some((c) => c.var === `${name}_found` && c.op === '==' && c.value === false))
  const reads = new Set(rules.flatMap((r) => r.when.flatMap((c) => [c.var, c.ref]))
    .map((v) => v && vars.get(v)).filter((v): v is VarEntry & { lookup: string } => (v as VarEntry | undefined)?.lookup as unknown as boolean && !(v as VarEntry).found).map((v) => v.lookup))
  for (const l of spec.lookups) {
    if (!reads.has(l.name) || covered(l.name)) continue
    const label = sources[l.view].nhan
    rules.push({ when: [{ var: `${l.name}_found`, op: '==', value: false }], reason: cleanReason(`Không tìm thấy dữ liệu trong ${label}`) })
    notes.push({ step: 4, kind: 'repaired', code: 'not_found_row', params: { label } })
  }
  return rules
}

// Product decision (2026-11-23): "trưởng phòng" or "trưởng đơn vị" with no department after it, and "... của người gửi", is the
// sender's own unit head. A department named after it ("Trưởng phòng Mua hàng") is a fixed role. Departments are the catalog's.
const UNIT_HEAD = /\b(?:truong (?:phong|don vi|bo phan)|quan ly truc tiep)\b/g
function asksUnitHead(text: unknown, catalog: BuilderCatalog): boolean {
  const t = plain(typeof text === 'string' ? text : '')
  const departments = catalog.roles.filter((r) => !LEFT_OUT_ROLES.has(r.ma)).flatMap((r) => [r.phong_ban, r.ten])
    .map((d) => plain(d ?? '').replace(/^(?:truong phong|truong|phong|ban) /, '')).filter((d) => d.length > 1)
  return [...t.matchAll(UNIT_HEAD)].some((m) => {
    const after = t.slice(m.index! + m[0].length)
    return !departments.some((d) => after.startsWith(` ${d}`))
  })
}
// The one personal source with one marked column: whose row is the sender's and whose column names the sender's unit head.
function unitHeadSource(catalog: BuilderCatalog): { view: string; column: string } | null {
  const found = catalog.sources.filter((s) => s.ca_nhan !== false && (s.cot_nhom_duyet ?? []).length === 1)
  return found.length === 1 ? { view: found[0].view, column: found[0].cot_nhom_duyet![0] } : null
}

function repairPart2(args: Record<string, unknown>, spec: ProcessSpec, sources: SourceRegistry, notes: ProposalNote[], { catalog, description }: { catalog: BuilderCatalog; description?: string }) {
  if ((present(args.lookups) && !Array.isArray(args.lookups)) || (present(args.rules) && !Array.isArray(args.rules))) return null
  const head = unitHeadSource(catalog)
  const asked = list(args.lookups)
  // The sender's unit head is read from the sender's own row, so that source is added when the model left it out (source_personal says so).
  const added = head && asksUnitHead(description, catalog) && !asked.some((l) => isObject(l) && l.view === head.view) && asked.length < LIMIT.lookups
  const lookups = readLookups(added ? [...asked, { view: head.view, from: 'initiator' }] : asked, spec, sources, notes)
  const withLookups = { ...spec, lookups }
  return { lookups, rules: readRules(list(args.rules), withLookups, sources, notes) }
}


// --- What the description says about numbers and about what the canvas cannot draw (read, never trusted to change more than below) ---
const UNITS: Record<string, number> = { trieu: 1e6, tr: 1e6, nghin: 1e3, ngan: 1e3, k: 1e3, ty: 1e9 }
// "không dưới" and "không trên" are tested before "dưới" and "trên", whose words they contain.
const LOWER = /(?:^|\s)(nho hon|it hon|duoi)$/
const UPPER = /(?:^|\s)(lon hon|hon|tren|vuot qua|vuot)$/
const AT_MOST = /(?:^|\s)(toi da|khong qua|khong vuot qua|khong vuot|khong tren|khong lon hon)$/
const AT_LEAST = /(?:^|\s)(tu|it nhat|khong duoi|khong nho hon|khong it hon)$/
// Each number of the text with the comparison written around it: "từ 3 ngày trở lên" is >= 3, "dưới 20 triệu" is < 20000000.
function numberMentions(description: unknown): NumberMention[] {
  const text = plain(typeof description === 'string' ? description : '')
  const out: NumberMention[] = []
  for (const m of text.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(trieu|nghin|ngan|ty|tr|k)?(?!\s+(?:le|sach|hang)\b)\b/g)) {
    const raw = /^\d{1,3}([.,]\d{3})+$/.test(m[1]) ? m[1].replace(/[.,]/g, '') : m[1].replace(',', '.')
    const n = Number(raw)
    const before = text.slice(0, m.index!).trimEnd()
    const after = text.slice(m.index! + m[0].length).trimStart()
    let op: SpecOp | null = null
    if (AT_MOST.test(before)) op = '<='
    else if (AT_LEAST.test(before)) op = /^(?:\S+\s+)?tro xuong/.test(after) ? '<=' : '>='
    else if (LOWER.test(before)) op = '<'
    else if (UPPER.test(before)) op = '>'
    else if (/^(?:\S+\s+)?tro (?:len|di)/.test(after)) op = '>='
    else if (/^(?:\S+\s+)?tro xuong/.test(after)) op = '<='
    const from = Math.max(...[...text.slice(0, m.index!).matchAll(/[;,\n]|\.(?!\d)/g)].map((x) => x.index! + 1), 0)
    const clause = text.slice(from, m.index! + (text.slice(m.index!).search(/[;,\n]|\.(?!\d)/) + 1 || text.length - m.index!))
    out.push({ n, value: n * (UNITS[m[2]] ?? 1), op, clause })
  }
  return out
}
const upward = (op: string): boolean => op.startsWith('>')
// The operator the description gives a threshold the model wrote, or null when it is not sure: the value must be a number of the text
// and exactly one comparison of the same direction must stand beside it.
function boundaryOp(cond: SpecCondition, mentions: NumberMention[]): SpecOp | null {
  if (typeof cond.value !== 'number' || !['<', '>', '<=', '>='].includes(cond.op)) return null
  const ops = new Set(mentions.filter((m) => m.op && m.value === cond.value && upward(m.op) === upward(cond.op)).map((m) => m.op!))
  return ops.size === 1 && !ops.has(cond.op) ? [...ops][0] : null
}
// "20" written for "20 triệu" counts as the routing's 20000000.
const sameValue = (a: unknown, b: unknown, mentions: NumberMention[]): boolean => a === b || (typeof a === 'number' && mentions.some((m) => m.n === a && m.value === b))
// A rule comparing the item of a routing threshold at that same threshold, on either side, is the model restating who approves
// ("dưới 5 triệu" for "chỉ cần trưởng phòng"), and at issue it would block every request on that side. It stays when the description
// itself asks to warn or refuse at that number. The same goes for a rule only repeating a case's choice ("loại == hàng để bán"), and
// one band between two thresholds of the routing ("từ 5 đến dưới 30 triệu"), which also compares one item twice and so could not stand.
const WARNS = /(?:^|\s)(?:luu y|canh bao|bao(?!\s+(?:gom|nhieu|gia|cao))|khong duoc|khong hop le|tu choi|khong cho)(?:\s|$)/
const warnedAt = (value: unknown, mentions: NumberMention[]): boolean => mentions.some((m) => (m.value === value || m.n === value) && WARNS.test(m.clause))
const atThreshold = (c: SpecCondition, routing: SpecRouting, mentions: NumberMention[]): boolean => ['<', '>', '<=', '>='].includes(c.op) && !warnedAt(c.value, mentions)
  && routing.cases.some((k) => k.when.some((x) => x.var === c.var && sameValue(c.value, x.value, mentions)))
const band = (rule: SpecRule, routing: SpecRouting, mentions: NumberMention[]): boolean => rule.when.length === 2 && rule.when[0].var === rule.when[1].var && upward(rule.when[0].op) !== upward(rule.when[1].op)
  && rule.when.every((c) => atThreshold(c, routing, mentions))
const restatesRouting = (rule: SpecRule, routing: SpecRouting, mentions: NumberMention[]): boolean => rule.when.length > 0 && (band(rule, routing, mentions) || rule.when.every((c) => atThreshold(c, routing, mentions)
  || (c.op === '==' && typeof c.value === 'string' && routing.cases.some((k) => k.when.some((x) => x.var === c.var && x.op === '==' && x.value === c.value)))))
// A rule comparing with a number the text never states ("số giờ > 20" for a text with no 20) is the model inventing a limit, and
// a reasons table blocks the issue step, so it goes. 0 stays: "số tiền <= 0" is a sanity check, not a business limit.
const unstatedNumber = (rule: SpecRule, mentions: NumberMention[]): boolean => rule.when.some((c) => typeof c.value === 'number' && c.value !== 0
  && !mentions.some((m) => m.value === c.value || m.n === c.value))
// What the canvas cannot draw yet (LIMITATIONS.md), told when the description asks for it.
const UNSUPPORTED: Array<[string, RegExp]> = [['parallel', /song song|cung luc duyet|dong thoi duyet/], ['subprocess', /quy trinh con|tien trinh con/],
  ['notify', /gui (?:e-?mail|mail|thong bao|tin nhan|sms)|thong bao (?:cho|den|toi)|nhac (?:viec|nguoi|duyet|lai|nho)|thi nhac\b/], ['timer', /\bqua \d+ (?:ngay|gio|phut|tuan)\b/]]
const unsupportedIn = (description: unknown): string[] => UNSUPPORTED.filter(([, re]) => re.test(plain(typeof description === 'string' ? description : ''))).map(([what]) => what)

// --- Part 3 ---
const levelOf = (v: unknown): string => keyFromName(typeof v === 'string' ? v : '')

function readRouting(raw: unknown, spec: ProcessSpec, sources: SourceRegistry, notes: ProposalNote[]): SpecRouting | null {
  if (empty(raw) || (isObject(raw) && empty(raw.cases) && empty(raw.default))) return null
  if (!isObject(raw) || !list(raw.cases).length) {
    notes.push({ step: 5, kind: 'fill', code: 'routing_unread', params: { reason: '' } })
    return null
  }
  const vars = variablesOf(spec, sources)
  const resolve = resolver(spec, vars)
  // Cutting would send those requests to the default, as an unread case would, so it ends the same way.
  if ((raw.cases as unknown[]).length > LIMIT.cases) {
    const first = (raw.cases as unknown[])[LIMIT.cases]
    notes.push({ step: 5, kind: 'fill', code: 'routing_unread', params: { reason: cleanReason(isObject(first) ? first.reason : '') } })
    return null
  }
  const cases: SpecRoutingCase[] = []
  for (const c of raw.cases as unknown[]) {
    const reason = cleanReason(isObject(c) ? c.reason : '')
    const when = isObject(c) ? readConditions(c.when, vars, resolve) : null
    // Dropping one case would send those requests to the default, usually the lowest approver.
    if (!when) {
      notes.push({ step: 5, kind: 'fill', code: 'routing_unread', params: { reason } })
      return null
    }
    cases.push({ when, value: levelOf((c as Record<string, unknown>).value), reason })
  }
  return { cases, default: levelOf(raw.default) }
}

function roleReader(catalog: BuilderCatalog): (written: unknown) => string | null {
  const usable = catalog.roles.filter((r) => !LEFT_OUT_ROLES.has(r.ma))
  return (written) => {
    if (typeof written !== 'string') return null
    const exact = usable.find((r) => r.ma === written)
    if (exact) return exact.ma
    const slug = keyFromName(written)
    const byName = usable.find((r) => plain(r.ten) === plain(written) || (slug && (r.ma === slug || keyFromName(r.ten) === slug)))
    if (byName) return byName.ma
    const byDept = slug ? usable.filter((r) => r.phong_ban && keyFromName(r.phong_ban) === slug) : []
    if (byDept.length === 1) return byDept[0].ma
    // "Trưởng phòng Mua hàng kiểm tra": a step name holding one role's whole name of two words or more, the longest if several.
    const padded = ` ${plain(written).replace(/[^a-z0-9]+/g, ' ')} `
    const inside = usable.map((r) => ({ ma: r.ma, ten: plain(r.ten ?? '').replace(/[^a-z0-9]+/g, ' ').trim() }))
      .filter((r) => r.ten.includes(' ') && padded.includes(` ${r.ten} `)).sort((a, b) => b.ten.length - a.ten.length)
    if (inside.length) return inside.length === 1 || inside[0].ten.length > inside[1].ten.length ? inside[0].ma : null
    // "Trưởng kho xác nhận" for the role "Trưởng Kho vận": the opening words of one role's name, two or more, that no other role
    // opens with. "Trưởng phòng" alone is the sender's unit head, never a role.
    const heads = (ten: string) => ten.split(' ').map((_, i, w) => w.slice(0, i + 1).join(' ')).filter((h) => h.includes(' ') && !/^(?:truong (?:phong|don vi|bo phan)|quan ly truc tiep)$/.test(h))
    const named = usable.map((r) => ({ ma: r.ma, heads: heads(plain(r.ten ?? '').replace(/[^a-z0-9]+/g, ' ').trim()) }))
    const opened = named.flatMap((r) => r.heads.filter((h) => padded.includes(` ${h} `) && named.every((o) => o === r || !o.heads.includes(h))).map((h) => ({ ma: r.ma, h })))
      .sort((a, b) => b.h.length - a.h.length)
    return opened.length && (opened.length === 1 || opened[0].h.length > opened[1].h.length || opened[0].ma === opened[1].ma) ? opened[0].ma : null
  }
}

// A valid approver column belongs to a declared lookup and is marked in the catalog. No lookup is added on its own: that
// would widen what reviewers see.
function readColumn(written: unknown, spec: ProcessSpec, sources: SourceRegistry): { groupFrom: string; lookup: string } | null {
  if (typeof written !== 'string') return null
  const trimmed = written.trim()
  if (!trimmed) return null
  for (const l of spec.lookups) {
    const marked = sources[l.view]?.cot_nhom_duyet ?? []
    for (const c of marked) {
      if (trimmed === `${l.view}.${c}` || trimmed === `${l.name}.${c}` || trimmed === `${l.name}_${c}`) {
        return { groupFrom: `${l.name}_${c}`, lookup: l.name }
      }
    }
  }
  const bare = spec.lookups.filter((l) => (sources[l.view]?.cot_nhom_duyet ?? []).includes(trimmed))
  return bare.length === 1 ? { groupFrom: `${bare[0].name}_${trimmed}`, lookup: bare[0].name } : null
}

const columnConcepts = (col: string, nhan: string | undefined): string[] => [col.replaceAll('_', ' '), nhan ?? '']
  .map((t) => plain(t).split(' ').filter((w) => w && !['nhom', 'duyet', 'cua'].includes(w)).join(' '))
  .filter(Boolean)

function readSteps(raw: unknown[], spec: ProcessSpec, sources: SourceRegistry, catalog: BuilderCatalog, levels: Set<string>, notes: ProposalNote[], headColumn: { groupFrom: string; lookup: string } | null = null): ReadStep[] {
  const roleOf = roleReader(catalog)
  const items = capped(raw, LIMIT.approvals, 'approvals', 5, notes)
  const markedCols = spec.lookups.flatMap((l) => (sources[l.view]?.cot_nhom_duyet ?? []).map((c) => ({
    groupFrom: `${l.name}_${c}`,
    lookup: l.name,
    codes: new Set(Object.keys(sources[l.view]?.cot?.[c]?.gia_tri ?? {})),
    concepts: columnConcepts(c, sources[l.view]?.cot?.[c]?.nhan),
  })))
  return items.flatMap((item, idx): ReadStep[] => {
    const a = typeof item === 'string' && cleanText(item) ? { name: item } : item
    if (!isObject(a)) {
      notes.push({ step: 5, kind: 'dropped', code: 'approval_dropped', params: {} })
      return []
    }
    const name = cleanText(a.name, NAME_MAX)
    const unmatched = cleanText(a.unmatched, 80)
    let column = readColumn(a.from_column, spec, sources)
    const askedGroups = Array.isArray(a.group) ? a.group : present(a.group) ? [a.group] : []
    // A step named for an unqualified unit head is the sender's, whatever group or column the model put beside it.
    if (headColumn && readBoolean(a.only_if_not_found) !== true && (asksUnitHead(name, catalog) || asksUnitHead(unmatched, catalog))) column = headColumn
    // "Trưởng phòng Mua hàng" names a department: its role, never the sender's unit head, even when the model chose the column.
    const department = column && new RegExp(UNIT_HEAD.source).test(plain(name)) && !asksUnitHead(name, catalog) ? roleOf(name) : null
    if (department) column = null
    let groups = department ? [department] : [...new Set(askedGroups.map(roleOf).filter(Boolean as unknown as (v: string | null) => v is string))]
    // Recover from_column when a small model copies an approver column's role codes into group instead of setting from_column.
    if (!column && !present(a.from_column) && groups.length >= 2 && markedCols.length === 1 && markedCols[0].codes.size >= 2
      && groups.filter((g) => markedCols[0].codes.has(g)).length >= Math.max(2, Math.ceil(groups.length * 0.8))) {
      column = { groupFrom: markedCols[0].groupFrom, lookup: markedCols[0].lookup }
    }
    if (isObject(item) && !column && !groups.length) {
      const namedRole = !askedGroups.some((g) => LEFT_OUT_ROLES.has(g as string)) ? roleOf(name) : null
      if (namedRole) groups = [namedRole]
      else if (idx < items.length - 1 && readBoolean(a.only_if_not_found) !== true) {
        const laterNotFound = items.slice(idx + 1).some((x) => isObject(x) && readBoolean(x.only_if_not_found) === true)
        const namePlain = plain(name)
        const matched = markedCols.filter((m) => m.concepts.some((p) => namePlain.includes(p)))
        const chosen = matched.length === 1 ? matched[0] : laterNotFound && markedCols.length === 1 ? markedCols[0] : null
        if (chosen) column = { groupFrom: chosen.groupFrom, lookup: chosen.lookup }
      }
    }
    const out: ReadStep = { name, ...(column ? { groupFrom: column.groupFrom, lookup: column.lookup } : { group: groups }) }
    if (!column && !groups.length) notes.push({ step: 5, kind: 'fill', code: 'approver_missing', params: { name, unmatched } })
    else if (!column && groups.length < askedGroups.length) notes.push({ step: 5, kind: 'fill', code: 'approver_partial', params: { name, unmatched } })
    // The model meant another approver than the group that now stands in: approver_reads alone would not say so.
    if (column && askedGroups.some((g) => typeof g !== 'string' || cleanText(g))) notes.push({ step: 5, kind: 'check', code: 'approver_group_unused', params: { name } })
    if (!column && groups.length && (typeof a.from_column === 'string' ? cleanText(a.from_column) : present(a.from_column))) notes.push({ step: 5, kind: 'fill', code: 'approver_column_dropped', params: { name, unmatched } })
    const level = levelOf(a.when_level)
    if (levels.has(level)) out.level = level
    else if (present(a.when_level)) notes.push({ step: 5, kind: 'repaired', code: 'level_unknown', params: { name } })
    const notFound = readBoolean(a.only_if_not_found)
    if (notFound === true) out.notFound = true
    // It can skip a step, so a value that cannot be read leaves both steps running: more approval, never less.
    else if (notFound === undefined && present(a.only_if_not_found)) notes.push({ step: 5, kind: 'check', code: 'not_found_unread', params: { name } })
    return [out]
  })
}

const otherLevels = (routing: SpecRouting, level: string): string[] => [...new Set([...routing.cases.map((c) => c.value), routing.default])].filter((l) => l && l !== level)

// Which levels each step serves. A level the model gave is that level alone, or, when the description adds approvers as the amount
// grows ("thêm", "sau ... còn", "qua ... rồi") and the levels have an order, that level and every higher one. With no level on any
// step and as many steps as ordered levels, the steps follow the order. Null: nothing to plan.
const CUMULATIVE = /\bthem\b|\bsau\b.*\bcon\b|\bqua\b.*\broi\b|\bdeu phai\b|\btiep tuc\b/
function servedLevels(steps: ReadStep[], reachable: Set<string>, order: string[] | null, description: unknown): string[][] | null {
  const cumulative = Boolean(order) && CUMULATIVE.test(plain(typeof description === 'string' ? description : ''))
  const from = (level: string) => (cumulative && order!.includes(level) ? order!.slice(order!.indexOf(level)) : [level])
  if (steps.some((s) => s.level)) return steps.map((s) => (s.level ? from(s.level) : [...reachable]))
  if (order && order.length >= 2 && steps.length === order.length) return steps.map((s, k) => (cumulative ? order.slice(k) : [order[k]]))
  return null
}

// The levels a request reaches, low to high, when every case compares one number item with numbers: the routing read at each side
// of each threshold. Null when the routing is not like that or a level comes back after another one.
function levelScan(routing: SpecRouting, spec: ProcessSpec): { item: string; order: string[]; starts: number[] } | null {
  const conds = routing.cases.flatMap((k) => k.when)
  const item = conds[0]?.var
  const field = spec.fields.find((f) => f.id === item)
  if (!field || field.type !== 'long' || !conds.every((c) => c.var === item && typeof c.value === 'number' && ['<', '>', '<=', '>='].includes(c.op))) return null
  const at = (n: number) => routing.cases.find((k) => k.when.every((c) => ({ '<': n < (c.value as number), '>': n > (c.value as number), '<=': n <= (c.value as number), '>=': n >= (c.value as number) })[c.op as '<' | '>' | '<=' | '>=']))?.value ?? routing.default
  // Every level changes at one of these whole numbers, so the first point of a level is where it starts.
  const points = [...new Set(conds.flatMap((c) => [(c.value as number) - 1, c.value as number, (c.value as number) + 1]))].sort((a, b) => a - b)
  const order: string[] = []
  const starts: number[] = []
  for (const n of points) if (order.at(-1) !== at(n)) { order.push(at(n)); starts.push(n) }
  return new Set(order).size === order.length ? { item, order, starts } : null
}
const levelOrder = (routing: SpecRouting, spec: ProcessSpec): string[] | null => levelScan(routing, spec)?.order ?? null

// "Từ 5 đến dưới 30 triệu" as one case compares one item twice, which the schema refuses. In the first-hit table the cases before
// it already hold one side, so the cases are written again, same levels at the same amounts: one ">=" per level up, highest first.
// Nothing changes for any request, so nothing is told.
// The same rewrite gives a blank default when the cases already cover every amount. And a case that an earlier one always takes first
// ("từ 5 triệu" before "từ 30 triệu") is put in threshold order first: the table could never reach it, which nobody means.
function rangesAsSteps(read: SpecRouting, spec: ProcessSpec): SpecRouting {
  const single = read.cases.every((k) => k.when.length === 1 && typeof k.when[0].value === 'number' && k.when[0].var === read.cases[0].when[0].var)
  const up = (k: SpecRoutingCase) => upward(k.when[0].op)
  const shadowed = single && read.cases.some((k, j) => read.cases.slice(0, j).some((e) => up(e) === up(k) && (up(k) ? (e.when[0].value as number) <= (k.when[0].value as number) : (e.when[0].value as number) >= (k.when[0].value as number))))
  const routing = shadowed && (read.cases.every(up) || !read.cases.some(up))
    ? { ...read, cases: [...read.cases].sort((a, b) => (up(a) ? (b.when[0].value as number) - (a.when[0].value as number) : (a.when[0].value as number) - (b.when[0].value as number))) } : read
  const twice = routing.cases.some((k) => new Set(k.when.map((c) => c.var)).size < k.when.length)
  if (!twice && routing.default) return routing
  const scan = levelScan(routing, spec)
  // Cases on each value of a required choice item leave no request to a default: the last case's level stands in for the blank.
  if (!scan && !routing.default && choiceCovered(routing, spec)) return { ...routing, default: routing.cases.at(-1)!.value }
  if (!scan || scan.order.length < 2 || scan.order.includes('')) return routing
  const reasonOf = (level: string) => routing.cases.find((k) => k.value === level)?.reason ?? ''
  return { cases: scan.order.slice(1).map((level, i): SpecRoutingCase => ({ when: [{ var: scan.item, op: '>=', value: scan.starts[i + 1] }], value: level, reason: reasonOf(level) })).reverse(), default: scan.order[0] }
}

// The default is never reached when the cases compare one required choice item with each of its values.
function choiceCovered(routing: SpecRouting, spec: ProcessSpec): boolean {
  const item = routing.cases[0]?.when[0]?.var
  const field = spec.fields.find((f) => f.id === item && f.type === 'enum' && f.required)
  return Boolean(field) && routing.cases.every((k) => k.when.length === 1 && k.when[0].var === item && k.when[0].op === '==')
    && field!.values!.every((v) => routing.cases.some((k) => k.when[0].value === v.id))
}
function reachableLevels(routing: SpecRouting, spec: ProcessSpec): Set<string> {
  const levels = new Set([...routing.cases.map((c) => c.value), routing.default].filter(Boolean))
  if (choiceCovered(routing, spec) && !routing.cases.some((k) => k.value === routing.default)) levels.delete(routing.default)
  return levels
}

// The steps a request at `level` passes when every lookup finds its row, read as build.ts (an unmatched escalateIf ends the chain)
// or as canvas/spec.ts (it skips the step escalated to, and that one's own when it goes on only at levels this one did not).
function passedAt(out: StepGates[], level: string, canvas: boolean): number[] {
  const holds = (c: SpecFlowCondition) => (c.var === 'capDuyet' ? [c.value].flat().includes(level) : c.value === true)
  const levels = (c: SpecFlowCondition | undefined) => (c?.var === 'capDuyet' ? [c.value].flat() : null)
  const last = out.length - 1
  const skipTo = (i: number): number => {
    const mine = levels(out[i].escalateIf)
    const theirs = i + 1 < last ? levels(out[i + 1].escalateIf) : null
    return mine && theirs && theirs.every((v) => mine.includes(v)) ? skipTo(i + 1) : i + 2
  }
  const passed: number[] = []
  for (let i = 0; i <= last;) {
    const a = out[i]
    if (a.onlyIf && !holds(a.onlyIf)) { i++; continue }
    passed.push(i)
    if (i === last) break
    if (a.escalateIf && !holds(a.escalateIf)) { if (!canvas) break; i = skipTo(i); continue }
    i++
  }
  return passed
}

const levelValue = (levels: string[]): string | string[] => (levels.length === 1 ? levels[0] : levels)
// The gates that make each level pass exactly the steps that serve it: a step runs only at its levels (onlyIf), and goes on only
// at the levels some later step serves (escalateIf). Kept only when both readings of escalateIf give that path for every level.
function plannedFlow(steps: ReadStep[], served: string[][], reachable: Set<string>): Array<{ s: ReadStep; gates: StepGates }> | null {
  const all = [...reachable]
  const last = steps.length - 1
  const out: Array<{ s: ReadStep; onlyIf?: SpecFlowCondition; escalateIf?: SpecFlowCondition }> = steps.map((s) => ({ s }))
  let reaching = new Set(all)
  for (let k = 0; k < last; k++) {
    const mine = served[k].filter((v) => reachable.has(v))
    const runners = [...reaching].filter((v) => mine.includes(v))
    if (runners.length < reaching.size) {
      // One level, or the schema's single onlyIf cannot say it.
      if (mine.length !== 1) return null
      out[k].onlyIf = { var: 'capDuyet', value: mine[0] }
    }
    const later = new Set(served.slice(k + 1).flat())
    const goOn = runners.filter((v) => later.has(v))
    if (goOn.length < runners.length) {
      // A level the last step serves first, so that a chain of these gates skips on to the end on the canvas too.
      const stop = [served[last], [...later], all].map((levels) => levels.find((v) => reachable.has(v) && !runners.includes(v))).find(Boolean)
      if (!goOn.length && stop === undefined) return null
      out[k].escalateIf = { var: 'capDuyet', value: levelValue(goOn.length ? goOn : [stop!]) }
    }
    reaching = new Set([...reaching].filter((v) => !runners.includes(v) || goOn.includes(v)))
  }
  const want = (level: string) => served.flatMap((levels, k) => (levels.includes(level) ? [k] : []))
  for (const level of all) for (const canvas of [false, true]) if (passedAt(out.map(({ s, ...gates }) => gates), level, canvas).join() !== want(level).join()) return null
  return out.map(({ s, ...gates }) => ({ s, gates }))
}

// §7.3: only what the form's own controls write; the interface task compares it with form-state.js.
function writeFlow(steps: ReadStep[], routing: SpecRouting | null, notes: ProposalNote[], { fallback = null, served = null, reachable = null }: {
  fallback?: CatalogRole | null
  served?: string[][] | null
  reachable?: Set<string> | null
} = {}): DraftApproval[] {
  steps.forEach((s, i) => {
    if (s.notFound && !steps.slice(0, i).some((x) => x.groupFrom)) notes.push({ step: 5, kind: 'check', code: 'not_found_no_column', params: { name: s.name } })
  })
  if (steps.at(-1)?.groupFrom) {
    // The sender's unit head with nobody after it: the director stands in when the sender has no row, and the person checks it.
    steps.push({ name: 'Khi không tìm thấy', group: fallback ? [fallback.ma] : [], notFound: true })
    notes.push(fallback ? { step: 5, kind: 'check', code: 'fallback_added', params: { group: fallback.ten } } : { step: 5, kind: 'fill', code: 'fallback_added', params: {} })
  }
  const planned = routing && served && served.length === steps.length && !steps.some((s) => s.notFound) ? plannedFlow(steps, served, reachable!) : null
  if (planned) return plannedSteps(planned, served!, reachable!, notes)
  const final = steps.at(-1)
  const lastLevel = routing && final?.level
  // That escalateIf ends the chain at another level once the first step running there is approved, so two there would skip the second.
  const earlier = steps.slice(0, -1)
  const skipsNobody = lastLevel && otherLevels(routing, lastLevel).every((level) => earlier.filter((s) => !s.level || s.level === level).length <= 1)
  if (skipsNobody && steps.length > 1) notes.push({ step: 5, kind: 'check', code: 'escalate_fixed', params: { level: lastLevel } })
  if (lastLevel && !skipsNobody) notes.push({ step: 5, kind: 'fill', code: 'routing_all_run', params: { level: lastLevel } })
  if (lastLevel && steps.length === 1) notes.push({ step: 5, kind: 'check', code: 'level_single_step', params: { name: final!.name, level: lastLevel } })
  if (routing && !lastLevel) notes.push({ step: 5, kind: 'check', code: 'routing_all_levels', params: {} })
  return steps.map((s, i) => {
    const step: DraftApproval = { name: s.name, ...(s.groupFrom ? { groupFrom: s.groupFrom } : { group: s.group }), decisions: [...DECISIONS] }
    if (s === final) return step
    if (s.level) step.onlyIf = { var: 'capDuyet', value: s.level }
    else if (s.groupFrom) step.onlyIf = { var: `${s.lookup}_found`, value: true }
    if (skipsNobody) step.escalateIf = { var: 'capDuyet', value: lastLevel }
    else if (!lastLevel && s.groupFrom && !s.level) {
      const next = steps[i + 1]
      if (next === final && next.notFound) step.escalateIf = { var: `${s.lookup}_found`, value: false }
      else notes.push({ step: 5, kind: 'check', code: 'both_run', params: { name: s.name } })
    }
    return step
  })
}

function plannedSteps(planned: Array<{ s: ReadStep; gates: StepGates }>, served: string[][], reachable: Set<string>, notes: ProposalNote[]): DraftApproval[] {
  const final = planned.at(-1)!.s
  const finalLevels = served.at(-1)!.filter((v) => reachable.has(v))
  // The last step serves only some levels: its own, as the notes name it.
  const lastLevel = finalLevels.length < reachable.size ? finalLevels.join(', ') : null
  if (lastLevel && planned.some(({ gates }) => gates.escalateIf)) notes.push({ step: 5, kind: 'check', code: 'escalate_fixed', params: { level: lastLevel } })
  if (lastLevel && planned.length === 1) notes.push({ step: 5, kind: 'check', code: 'level_single_step', params: { name: final.name, level: lastLevel } })
  if (!lastLevel) notes.push({ step: 5, kind: 'check', code: 'routing_all_levels', params: {} })
  return planned.map(({ s, gates }, i) => {
    const step: DraftApproval = { name: s.name, ...(s.groupFrom ? { groupFrom: s.groupFrom } : { group: s.group }), decisions: [...DECISIONS] }
    if (i === planned.length - 1) return step
    if (gates.onlyIf) step.onlyIf = gates.onlyIf
    else if (s.groupFrom) step.onlyIf = { var: `${s.lookup}_found`, value: true }
    if (gates.escalateIf) step.escalateIf = gates.escalateIf
    else if (!lastLevel && s.groupFrom) notes.push({ step: 5, kind: 'check', code: 'both_run', params: { name: s.name } })
    return step
  })
}

function readCriteria(raw: unknown, notes: ProposalNote[]): string[] {
  const lines: string[] = []
  let total = 0
  for (const line of capped(list(raw), LIMIT.criteria, 'criteria', 6, notes)) {
    const text = cleanText(line)
    const size = [...text].length
    // Each line reaches the screening system text once deployed.
    if (!text || total + size + (lines.length ? 1 : 0) > 2000 || steers(text)) {
      notes.push({ step: 6, kind: 'dropped', code: 'criteria_dropped', params: {} })
      continue
    }
    total += size + (lines.length ? 1 : 0)
    lines.push(text)
  }
  return lines
}

// A proposed write survives only when its source, columns and form fields exist; it rides beside the spec (spec.ts cannot hold it).
function readWrites(raw: unknown, spec: ProcessSpec, sources: SourceRegistry, notes: ProposalNote[]): ProposedWrite[] {
  const fields = new Set(spec.fields.map((f) => f.id))
  const isField = (f: unknown): f is string => typeof f === 'string' && fields.has(f)
  const ok = (w: unknown): w is { view: string; op: 'them' | 'sua'; key: { column: string; from: string }; fields: Array<{ column: string; from?: unknown; value?: unknown }> } => {
    const cot = isObject(w) ? sources[w.view as string]?.cot : null
    const col = (c: unknown): c is string => typeof c === 'string' && Object.hasOwn(cot ?? {}, c)
    const columns = Array.isArray((w as Record<string, unknown> | null | undefined)?.fields) ? [((w as Record<string, unknown>).key as Record<string, unknown> | null | undefined)?.column, ...((w as Record<string, unknown>).fields as unknown[]).map((f) => (f as Record<string, unknown> | null | undefined)?.column)] : []
    return Boolean(cot) && Object.hasOwn(sources, (w as Record<string, unknown>).view as string) && ['them', 'sua'].includes((w as Record<string, unknown>).op as string) && isObject((w as Record<string, unknown>).key) && col(((w as Record<string, unknown>).key as Record<string, unknown>).column) && isField(((w as Record<string, unknown>).key as Record<string, unknown>).from)
      && ((w as Record<string, unknown>).fields as unknown[]).length > 0 && ((w as Record<string, unknown>).fields as unknown[]).every((f) => isObject(f) && col(f.column) && (isField(f.from) || (typeof f.value === 'string' && f.value.length <= 200 && !steers(f.value) && !/[$#]\{/.test(f.value))))
      && new Set(columns).size === columns.length
  }
  const all = list(raw)
  const good = all.filter(ok)
  if (good.length < all.length) notes.push({ step: 6, kind: 'dropped', code: 'write_dropped', params: {} })
  return capped(good, 3, 'writes', 6, notes).map((w) => ({ view: w.view, op: w.op, key: { column: w.key.column, from: w.key.from },
    fields: w.fields.map((f) => (isField(f.from) ? { column: f.column, from: f.from, value: null } : { column: f.column, from: null, value: cleanText(f.value, 200) })) }))
}

function repairPart3(args: Record<string, unknown>, spec: ProcessSpec, sources: SourceRegistry, catalog: BuilderCatalog, notes: ProposalNote[], description: unknown) {
  if (present(args.approvals) && !Array.isArray(args.approvals)) return null
  const read = readRouting(args.routing, spec, sources, notes)
  const mentions = numberMentions(description)
  for (const k of read?.cases ?? []) for (const x of k.when) x.op = boundaryOp(x, mentions) ?? x.op
  const routing = read && rangesAsSteps(read, spec)
  const rules = spec.rules.filter((r) => {
    if (typeof description === 'string' && description.trim() && unstatedNumber(r, mentions)) {
      notes.push({ step: 4, kind: 'dropped', code: 'rule_number_unstated', params: { reason: r.reason } })
      return false
    }
    if (!routing || !restatesRouting(r, routing, mentions)) return true
    notes.push({ step: 4, kind: 'dropped', code: 'rule_restates_routing', params: { reason: r.reason } })
    return false
  })
  for (const what of unsupportedIn(description)) notes.push({ step: 5, kind: 'check', code: 'unsupported_ask', params: { what } })
  const levels = new Set(routing ? [...routing.cases.map((c) => c.value), routing.default].filter(Boolean) : [])
  const head = unitHeadSource(catalog)
  const headLookup = head && asksUnitHead(description, catalog) ? spec.lookups.find((l) => l.view === head.view) : null
  const headColumn = headLookup ? { groupFrom: `${headLookup.name}_${head!.column}`, lookup: headLookup.name } : null
  const steps = readSteps(list(args.approvals), spec, sources, catalog, levels, notes, headColumn)
  if (!steps.length) notes.push({ step: 5, kind: 'fill', code: 'no_approvals', params: {} })
  // A small model often names a case's level after the role that approves it ("tp-kho") and leaves when_level empty.
  const caseLevels = new Set(routing?.cases.map((c) => c.value) ?? [])
  for (const st of steps) if (!st.level && st.group?.length === 1 && caseLevels.has(st.group[0])) st.level = st.group[0]
  // "Thêm giám đốc từ 20 triệu": a small model reads the single threshold into routing but names no level on the steps.
  // With one level above the default and none placed, the last step is the one it gates (escalate_fixed says so).
  const top = routing ? [...new Set(routing.cases.map((c) => c.value))].filter((v) => v && v !== routing.default) : []
  if (top.length === 1 && steps.length > 1 && !steps.some((s) => s.level)) {
    steps.at(-1)!.level = top[0]
    const stale = notes.findIndex((n) => n.code === 'level_unknown' && n.params.name === steps.at(-1)!.name)
    if (stale >= 0) notes.splice(stale, 1)
  }
  const reachable = routing ? reachableLevels(routing, spec) : null
  const served = routing ? servedLevels(steps, reachable!, levelOrder(routing, spec), description) : null
  const fallback = headColumn ? catalog.roles.find((r) => !LEFT_OUT_ROLES.has(r.ma) && /\bgiam doc\b/.test(plain(r.ten))) ?? null : null
  const approvals = writeFlow(steps, routing, notes, { fallback, served, reachable })
  // The sender's unit head gated to one level is seen by nobody when the sender has no row, so the schema wants a first case that
  // sends "not found" elsewhere: to the last step's level, the highest approver, as duyet-to-trinh does.
  for (const a of approvals.filter((x) => x.groupFrom && x.onlyIf?.var === 'capDuyet')) {
    const lookup = steps.find((x) => x.groupFrom === a.groupFrom)?.lookup
    const found = `${lookup}_found`
    if (!lookup || routing!.cases.some((k) => k.when.length === 1 && k.when[0].var === found && k.when[0].value === false)) continue
    const elsewhere = [...(served?.at(-1) ?? []), ...levels].find((v) => v !== a.onlyIf!.value && reachable?.has(v) !== false)
    if (elsewhere && routing!.cases.length < LIMIT.cases) routing!.cases.unshift({ when: [{ var: found, op: '==', value: false }], value: elsewhere, reason: cleanReason('Không tìm thấy dữ liệu của người gửi') })
  }
  const written = cleanText(args.template)
  const template = catalog.templates.find((t) => t.code === written)?.code ?? (written && catalog.templates.find((t) => plain(t.label!) === plain(written))?.code) ?? ''
  if (!template) notes.push({ step: 6, kind: 'fill', code: 'no_template', params: {} })
  const stepName = cleanText(args.step_name, NAME_MAX)
  if (spec.lookups.length) {
    const groups = new Set(approvals.flatMap((a) => a.group ?? []))
    const labels = spec.lookups.map((l) => sources[l.view]?.nhan).filter(Boolean)
    for (const ma of groups) for (const label of labels) notes.push({ step: 5, kind: 'check', code: 'approver_reads', params: { group: catalog.roles.find((r) => r.ma === ma)?.ten ?? ma, label } })
  }
  return {
    part: { ...(routing && { routing }), ...(rules.length < spec.rules.length && { rules }), approvals, document: { template, ...(stepName && { stepName }) } },
    aiCriteria: readCriteria(args.ai_criteria, notes),
    ghi: readWrites(args.writes, spec, sources, notes),
  }
}

// --- The whole part ---
// normalizeSpec adds neither document nor the three texts, and step 6 reads spec.document. Set before it, so the keys stay sorted.
export const finishSpec = (spec: Record<string, unknown>): ProcessSpec => normalizeSpec({ document: { template: '' }, name: '', description: '', department: '', ...spec })
const PARTIAL_CONDITION = (c: unknown): Record<string, unknown> => {
  if (!isObject(c)) return {}
  const value = typeof c.value === 'string' ? exactValue(c.value) : ['number', 'boolean'].includes(typeof c.value) ? c.value : undefined
  const left = boundedText(c.var, NAME_MAX)
  const op = OPS.get(c.op as string)
  const right = boundedText(c.ref, NAME_MAX)
  return { ...(left && { var: left }), ...(op && { op }), ...(value !== undefined && { value }), ...(right && { ref: right }) }
}

// A rule only adds a reason to refuse, so one narrowed or left out would pass more than it was written to. What cannot stay
// ends as a condition with nothing in it, which the schema refuses, and the person sees the row.
const REFUSED_RULE = { when: [{}], reason: '' }
const partialRule = (r: unknown): { when: Array<Record<string, unknown>>; reason: string } => {
  if (!isObject(r)) return structuredClone(REFUSED_RULE)
  const when = list(r.when)
  return { when: when.length > LIMIT.conditions ? [{}] : when.map(PARTIAL_CONDITION), reason: cleanReason(r.reason) }
}

// Untrusted: the same allow-list and caps as an answer, deep. A forged one gains nothing /preview would not take from the same
// person, and the size of what reaches <da_co> is bounded whatever the 512 KB body holds. A rule is never narrowed: it stays and
// is refused. What the server itself produced comes through unchanged. lookups.name and lookups.column are left for the schema.
export function sanitizePartial(partial: unknown, part: ProposalPart): SanitizedPartial {
  const p = isObject(partial) ? partial : {}
  const out: SanitizedPartial = {}
  if (part < 2) return out
  out.name = cleanText(p.name, NAME_MAX)
  if (steers(out.name)) out.name = ''
  out.description = cleanText(p.description, 300)
  if (steers(out.description)) out.description = ''
  out.department = cleanText(p.department, 80)
  out.fields = list(p.fields).slice(0, LIMIT.fields).filter(isObject).map((f) => ({
    ...(typeof f.id === 'string' && { id: cleanText(f.id, ID_MAX) }), name: cleanText(f.name, NAME_MAX), type: TYPES.get(f.type as string) ?? 'string', required: f.required === true,
    ...(Array.isArray(f.values) && { values: f.values.slice(0, LIMIT.values).filter(isObject).map((v) => ({ ...(typeof v.id === 'string' && { id: cleanText(v.id, ID_MAX) }), name: cleanText(v.name, NAME_MAX) })) }),
  }))
  if (part < 3) return out
  out.lookups = list(p.lookups).slice(0, LIMIT.lookups).filter(isObject).map((l) => Object.fromEntries(['name', 'view', 'column', 'from'].filter((k) => typeof l[k] === 'string').map((k) => [k, cleanText(l[k], NAME_MAX)])))
  const rules = list(p.rules)
  out.rules = rules.slice(0, PARTIAL_RULES).map(partialRule)
  if (rules.length > PARTIAL_RULES) out.rules.push(structuredClone(REFUSED_RULE))
  return out
}

// Only names from the list and never a value: other keys are chosen by the model and may repeat what a person wrote.
export function neverSetKeys(args: unknown): string[] {
  const found = new Set<string>()
  const walk = (v: unknown, depth: number, inWrites = false): void => {
    if (depth > 8 || v === null || typeof v !== 'object') return
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1, inWrites)); return }
    for (const [k, x] of Object.entries(v)) {
      // writes[].key and writes[].fields[].column are declared tool arguments, not ProcessSpec keys.
      if (NEVER_SET.has(k) && !(inWrites && (k === 'key' || k === 'column'))) found.add(k)
      walk(x, depth + 1, inWrites || (depth === 0 && k === 'writes'))
    }
  }
  walk(args, 0)
  return [...found].sort()
}

// `base` comes from sanitizePartial. Returns null for a bad shape, which is the caller's status: 'failed'. Anything but an object
// reads as an empty answer, which on part 1 is that bad shape, since a part 1 with no fields has nothing to draft.
export function repairPart(part: ProposalPart, given: unknown, { catalog, base, description }: { catalog: BuilderCatalog; base: Record<string, unknown>; description?: string }): RepairPartResult | null {
  const args = isObject(given) ? given : {}
  const sources = sourcesOf(catalog)
  const notes: ProposalNote[] = []
  const start = finishSpec(base)
  let spec: ProcessSpec
  let aiCriteria: string[] | undefined, ghi: ProposedWrite[] | undefined
  if (part === 1) {
    const own = repairPart1(args, notes, description)
    if (!own) return null
    spec = finishSpec(own)
  } else if (part === 2) {
    const own = repairPart2(args, start, sources, notes, { catalog, description })
    if (!own) return null
    spec = finishSpec({ ...base, ...own })
  } else {
    const own = repairPart3(args, start, sources, catalog, notes, description)
    if (!own) return null
    aiCriteria = own.aiCriteria
    ghi = own.ghi
    spec = finishSpec({ ...base, ...own.part })
  }
  return { spec, notes, ...(aiCriteria?.length && { aiCriteria }), ...(ghi?.length && { ghi }), triedNeverSet: neverSetKeys(args) }
}
