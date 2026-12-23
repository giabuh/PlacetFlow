// SPDX-License-Identifier: Apache-2.0
// Pure and without imports. Only the BFF runs it: the designer form gets normalization through POST …/preview, since two
// copies could disagree about an id, and an id a rule names must be the same on both sides.
type NormalizedCondition =
  | { var: string; op: '==' | '!=' | '<' | '>' | '<=' | '>='; value: string | number | boolean; ref?: never }
  | { var: string; op: '==' | '!=' | '<' | '>' | '<=' | '>='; ref: string; value?: never }

type NormalizedSpec = {
  specVersion: number
  key: string
  name: string
  description?: string
  department?: string
  managers: string[]
  starterGroups: string[]
  openToAll?: true
  nextFieldNo: number
  nextStepNo: number
  fields: Array<{ id: string; name: string; type: 'string' | 'long' | 'date' | 'enum' | 'file'; required: boolean; values?: Array<{ id: string; name: string }> }>
  lookups: Array<{ name: string; view: string; column: string; from: string; missingOk?: true }>
  rules: Array<{ when: NormalizedCondition[]; reason: string }>
  routing?: { cases: Array<{ when: NormalizedCondition[]; value: string; reason: string }>; default: string }
  approvals: Array<{
    id: string
    name: string
    group?: string[]
    groupFrom?: string
    decisions: Array<'duyet' | 'tu-choi' | 'bo-sung'>
    onlyIf?: { var: string; value: string | number | boolean | string[] }
    escalateIf?: { var: string; value: string | number | boolean | string[] }
  }>
  supplementName?: string
  ai?: { criteria: string[]; normal?: string[]; fields: string[]; context: string[]; attachment?: true }
  document?: { template: string; stepName?: string; ledger?: { amount: string; unit: string } }
}

export const SPEC_VERSION = 1
const MAX_KEY = 64
// camel(key) + "_dieuKien" must fit the validator's 64-character decision key.
const MAX_CAMEL = 55
const GENERATED_FIELD = /^muc(\d+)$/
const GENERATED_STEP = /^buoc(\d+)Review$/
// A lookup name becomes the left side of a JUEL comparison, so these words cannot be one.
const JUEL = new Set(['le', 'ne', 'eq', 'lt', 'gt', 'ge', 'div', 'mod', 'and', 'or', 'not', 'empty', 'null', 'true', 'false', 'instanceof'])
const MAX_DEPTH = 8
// The most of each list the schema accepts. Over one, ids are not generated and the schema refuses: a 256 KB upload holds
// tens of thousands of items, and the event loop must not spend seconds naming a spec that will be refused.
export const LIMITS = { fields: 100, values: 200, lookups: 20, rules: 200, when: 10, cases: 100, approvals: 30 }

// JSON can hold { "toString": 1 }, which String() and a regular expression throw on, so anything but a string reads as empty.
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : '')
export const camel = (key: unknown): string => text(key).split('-').map((p, i) => (i ? cap(p) : p)).join('')
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const slug = (value: unknown): string => text(value).normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export function keyFromName(name: unknown): string {
  let key = slug(name)
  if (!key) return ''
  // camel(key)_dieuKien must not start with nhap_ in any case, which the validator keeps for try-outs: "Nhà P" gives nhaP.
  if (!/^[a-z]/.test(key) || camel(key).toLowerCase() === 'nhap') key = `qt-${key}`
  while (key.length > MAX_KEY || camel(key).length > MAX_CAMEL) key = key.slice(0, -1)
  return key.replace(/-+$/, '')
}

// Flowable names a definition key:version:uuid and falls back to a bare UUID past 64 characters, which loses the key:
// 64 - 36 (uuid) - 2 (colons) - 4 (version up to 9999) = 22. validate.ts refuses a longer process key.
export const MAX_PROCESS_KEY = 22
// A key from a long name is cut on a word and gets a short hash of the whole name, so two long names do not share a key.
export function processKeyFromName(name: unknown): string {
  const key = keyFromName(name)
  if (key.length <= MAX_PROCESS_KEY) return key
  let h = 0
  for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0
  const cut = key.slice(0, MAX_PROCESS_KEY - 5)
  const head = key[cut.length] !== '-' && cut.includes('-') ? cut.slice(0, cut.lastIndexOf('-')) : cut
  return `${head}-${h.toString(36).padStart(4, '0').slice(-4)}`
}

// Spaces at the ends mean nothing and a person cannot see them; NFC so that a label typed on any keyboard compares equal.
// Deeper than any real spec is left as it is for the schema to refuse: the input is untrusted and recursion has a limit.
function cleanStrings(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.trim().normalize('NFC')
  if (depth > MAX_DEPTH) return value
  if (Array.isArray(value)) return value.map((v) => cleanStrings(v, depth + 1))
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanStrings(v, depth + 1)]))
  return value
}

// Sorted keys at every level, so that the same spec always gives the same bytes in the BPMN.
export function canonical<T>(value: T, depth = 0): T {
  if (depth > MAX_DEPTH) return value
  if (Array.isArray(value)) return value.map((v) => canonical(v, depth + 1)) as T
  if (!isObject(value)) return value
  return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k], depth + 1)])) as T
}

const within = (list: unknown, max: number): list is unknown[] => Array.isArray(list) && list.length <= max

// An id, name or key that is not a string is unset, and so generated like any other: the form never sends one.
function unset(item: unknown, property: string): void {
  if (isObject(item) && typeof item[property] !== 'string') delete item[property]
}

const nextNumber = (given: unknown, ids: unknown[], pattern: RegExp): number => {
  let next = Number.isSafeInteger(given) && (given as number) > 0 ? given as number : 1
  for (const id of ids) {
    const used = pattern.exec(text(id))?.[1]
    if (used) next = Math.max(next, Number(used) + 1)
  }
  return next
}

function fieldIds(fields: unknown[], start: number): number {
  let n = start
  const canTake = (f: Record<string, unknown>) => !f.id || GENERATED_FIELD.test(f.id as string)
  // A generated id may become title or attachment: the form previews on every step change, so an item often has its
  // muc<n> before the person ticks "required". Any other id set by hand or by a bundled spec stays.
  const files = fields.filter((f): f is Record<string, unknown> => isObject(f) && f.type === 'file')
  if (files.length === 1 && canTake(files[0]) && !fields.some((f) => (f as Record<string, unknown> | null | undefined)?.id === 'attachment')) files[0].id = 'attachment'
  if (!fields.some((f) => (f as Record<string, unknown> | null | undefined)?.id === 'title')) {
    const first = fields.find((f): f is Record<string, unknown> => isObject(f) && f.type === 'string' && f.required === true && canTake(f))
    if (first) first.id = 'title'
  }
  for (const f of fields) if (isObject(f) && !f.id) f.id = `muc${n++}`
  return n
}

function enumIds(field: Record<string, unknown>): void {
  if (!Array.isArray(field.values) || field.values.length > LIMITS.values) return
  for (const v of field.values) unset(v, 'id')
  const used = new Set<string>(field.values.map((v) => (v as Record<string, unknown> | null | undefined)?.id as string).filter(Boolean))
  // Where each name's numbering got to: used only grows, so what was taken before stays taken.
  const reached = new Map<string, number>()
  field.values.forEach((v, i) => {
    if (!isObject(v) || v.id) return
    const base = slug(v.name) || `gia-tri-${i + 1}`
    let id = base
    let k = reached.get(base) ?? 2
    while (used.has(id)) id = `${base}-${k++}`
    reached.set(base, k)
    used.add(id)
    v.id = id
  })
}

function lookupName(view: unknown, used: Set<string>, reached: Map<string, number>): string {
  const parts = text(view).split('_').map((p) => p.replace(/[^a-z]/g, '')).filter(Boolean)
  const base = parts.map((p) => p[0]).join('') || 'nguon'
  let name = base
  let i = reached.get(base) ?? 0
  while (used.has(name) || JUEL.has(name)) {
    name = `${base}${String.fromCharCode(97 + (i % 26)).repeat(Math.floor(i / 26) + 1)}`
    i++
  }
  reached.set(base, i)
  used.add(name)
  return name
}

// Fills in what the form does not ask for and leaves everything already set. Never throws, whatever it is given: the
// schema runs next and reports what is wrong. A key is only generated while none is set: the form drops it while
// creating (baseVersion null) if the name changes, and it is fixed after the first deploy.
export function normalizeSpec(input: unknown): NormalizedSpec {
  const spec: Record<string, unknown> = isObject(input) ? cleanStrings(input) as Record<string, unknown> : {}
  spec.specVersion ??= SPEC_VERSION
  for (const list of ['managers', 'starterGroups', 'fields', 'lookups', 'rules', 'approvals']) spec[list] ??= []
  if (spec.openToAll !== true) delete spec.openToAll
  unset(spec, 'key')
  if (!spec.key) spec.key = processKeyFromName(spec.name)

  if (within(spec.fields, LIMITS.fields)) {
    for (const f of spec.fields) unset(f, 'id')
    const first = nextNumber(spec.nextFieldNo, spec.fields.map((f) => (f as Record<string, unknown> | null | undefined)?.id), GENERATED_FIELD)
    for (const f of spec.fields) {
      if (!isObject(f)) continue
      f.required ??= false
      if (f.type === 'enum') enumIds(f)
    }
    spec.nextFieldNo = fieldIds(spec.fields, first)
  }
  if (within(spec.lookups, LIMITS.lookups)) {
    for (const l of spec.lookups) unset(l, 'name')
    const used = new Set<string>(spec.lookups.map((l) => (l as Record<string, unknown> | null | undefined)?.name as string).filter(Boolean))
    const reached = new Map<string, number>()
    for (const l of spec.lookups) {
      if (!isObject(l)) continue
      if (!l.name) l.name = lookupName(l.view, used, reached)
      if (l.missingOk !== true) delete l.missingOk
    }
  }
  if (within(spec.approvals, LIMITS.approvals)) {
    for (const a of spec.approvals) unset(a, 'id')
    let n = nextNumber(spec.nextStepNo, spec.approvals.map((a) => (a as Record<string, unknown> | null | undefined)?.id), GENERATED_STEP)
    for (const a of spec.approvals) if (isObject(a) && !a.id) a.id = `buoc${n++}Review`
    spec.nextStepNo = n
  }
  if (isObject(spec.ai)) {
    if (spec.ai.attachment !== true) delete spec.ai.attachment
    spec.ai.fields ??= []
    spec.ai.context ??= []
  }
  return canonical(spec) as unknown as NormalizedSpec
}
