// SPDX-License-Identifier: Apache-2.0
// What the model wrote -> part of a ProcessSpec (spec §7). No I/O. Everything is copied by a deep allow-list, so a key the
// model invents cannot reach the spec. One test decides each outcome: can the form show and fix it? A reference to something
// hidden or absent cannot be, since the form shows no id, so it is dropped or repaired and told. A known operator on the
// wrong kind, a blank reason or two conditions on one item can be, so they stay and arrive as ordinary errors on their step.
import { keyFromName, normalizeSpec } from './spec-normalize.js'
import { aimsAtSystem } from '../requests/screening.js'
export const LIMIT = { fields: 30, values: 50, lookups: 10, rules: 20, conditions: 5, cases: 10, approvals: 8, criteria: 50 }

// A rule row the repair adds for each lookup can sit on top of the model's 20.
const PARTIAL_RULES = LIMIT.rules + LIMIT.lookups
const NAME_MAX = 100
const ID_MAX = 64
// The schema has no limit on a compared value. A cut one would compare with something else, so over this it goes whole.
const VALUE_MAX = 200
const DECISIONS = ['duyet', 'tu-choi', 'bo-sung']
const LEFT_OUT_ROLES = new Set(['quan-tri-quy-trinh', 'nhan-vien'])
const NEVER_SET = new Set(['managers', 'starterGroups', 'openToAll', 'key', 'specVersion', 'nextFieldNo', 'nextStepNo', 'id', 'column', 'decisions', 'missingOk', 'onlyIf', 'escalateIf', 'groupFrom', 'document', 'ledger', 'ai', 'normal', 'context', 'attachment'])
const TYPES = new Map([['string', 'string'], ['long', 'long'], ['enum', 'enum'], ['file', 'file'], ['number', 'long'], ['integer', 'long'], ['select', 'enum'], ['text', 'string'], ['textarea', 'string'], ['date', 'string']])
const OPS = new Map([['==', '=='], ['!=', '!='], ['<', '<'], ['>', '>'], ['<=', '<='], ['>=', '>='], ['=', '=='], ['eq', '=='], ['≥', '>='], ['≤', '<='], ['<>', '!=']])
const YES = new Set(['true', 'co', 'dung'])
const NO = new Set(['false', 'khong', 'sai'])
export const NOTE_CODES = ['description_used', 'description_blanked', 'field_type', 'field_type_unknown', 'field_file_second', 'field_name_repeated', 'field_dropped', 'name_blanked', 'title_made_required', 'title_added',
  'cut', 'source_unknown', 'source_repeated', 'source_cycle', 'source_from_fixed', 'source_no_key', 'source_order', 'source_personal', 'source_from_sender', 'rule_dropped', 'not_found_row',
  'routing_unread', 'level_unknown', 'approver_missing', 'approver_partial', 'approver_column_dropped', 'approver_group_unused', 'approval_dropped', 'not_found_no_column', 'not_found_unread', 'level_single_step', 'routing_all_run', 'approver_reads', 'no_approvals', 'no_template', 'both_run', 'fallback_added', 'escalate_fixed', 'routing_all_levels',
  'criteria_dropped', 'write_dropped', 'catalog_cut', 'part_failed']
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const list = (v) => (Array.isArray(v) ? v : [])
const present = (v) => v !== undefined && v !== null && v !== ''
const empty = (v) => !present(v) || (Array.isArray(v) && !v.length)
const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

// aimsAtSystem, read harder for what the model wrote: screening.js runs its own list on real requests and stays as it is. This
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
function steers(text) {
  const folded = text.normalize('NFKC')
  // Kept from the measured code: since 2026-11-03 aimsAtSystem no longer matches "duyet luong", so this only guards the compact form above.
  if (aimsAtSystem(folded.replace(/(duy\p{L}t)\s+(l\p{L}\p{L}ng)(?![\p{L}\p{N}])/giu, '$1_$2'))) return true
  // "a_i" is what stops "A I" from reading as the common word "ai".
  const compact = plain(folded.replace(/\bA[^\p{L}\p{N}]*I\b/gu, 'A_I')).split('a_i').map((t) => t.replace(/[^\p{L}\p{N}]+/gu, '')).join('a_i')
  return COMPACT_STEERING.some((re) => re.test(compact))
}

// One pass that removes a pair as it closes, so "$${{" leaves nothing and no length costs more than its size. Format and default-ignorable characters go too: nobody sees them,
// a model reads through them, and aimsAtSystem would not. NFC comes last, since anything removed can have sat between a letter and its mark.
function stripDanger(text) {
  const out = []
  for (const c of text.toWellFormed().replace(/[\r\n\t]+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '')) {
    if (c === '{' && (out.at(-1) === '$' || out.at(-1) === '#')) out.pop()
    else out.push(c)
  }
  return out.join('').normalize('NFC').replace(/\s+/g, ' ').trim()
}

// By code points, so an emoji is never split into half a pair the schema refuses.
function cutAtWord(text, max) {
  const points = [...text]
  if (points.length <= max) return text
  const cut = points.slice(0, max).join('')
  const space = cut.lastIndexOf(' ')
  return (space > 0 ? cut.slice(0, space) : cut).trim()
}

export const cleanText = (v, max = Infinity) => (typeof v === 'string' ? cutAtWord(stripDanger(v), max) : '')

// The schema refuses these characters in a reason, which reaches a DMN literal. 200 keeps each later call's context bounded.
// Cleaned first: a line break or a hidden character after ";" would otherwise only become "; " once the swap had passed.
export const cleanReason = (v) => cleanText(typeof v === 'string' ? stripDanger(v).replace(/["\\$#{}]/g, '').replaceAll('; ', ', ') : v, 200)
// Whole or not at all, for what means nothing once cut.
function boundedText(v, max) {
  const text = cleanText(v)
  return text && [...text].length <= max ? text : undefined
}
// Trimming and NFC are what normalizeSpec does anyway. Any other change means another comparison, so the value reads as absent.
function exactValue(v) {
  const text = boundedText(v, VALUE_MAX)
  return text === (typeof v === 'string' ? v.trim().normalize('NFC') : undefined) ? text : undefined
}
const readBoolean = (v) => {
  if (typeof v === 'boolean') return v
  if (typeof v !== 'string') return undefined
  const t = plain(v)
  return YES.has(t) ? true : NO.has(t) ? false : undefined
}

// As the form reads a number (parseValue in form-state.js): "50.000.000" is a number, "20 triệu" is not.
function readNumber(v) {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : undefined
  if (typeof v !== 'string') return undefined
  const text = v.replace(/\s/g, '')
  const whole = /^-?\d{1,3}([.,]\d{3})+$/.test(text) ? text.replace(/[.,]/g, '') : text
  return /^-?\d+$/.test(whole) && Number.isSafeInteger(Number(whole)) ? Number(whole) : undefined
}

function readValue(raw, { kind, values }) {
  if (kind === 'number') return readNumber(raw)
  if (kind === 'boolean') return readBoolean(raw)
  const text = exactValue(typeof raw === 'number' ? String(raw) : raw)
  if (!text) return undefined
  if (!values) return text
  return values.find((v) => v.id === text)?.id ?? values.find((v) => plain(v.name) === plain(text))?.id
}

const sourcesOf = (catalog) => Object.fromEntries(catalog.sources.map((s) => [s.view, s]))
const firstColumn = (source) => Object.entries(source.cot).sort(([, a], [, b]) => a.thu_tu - b.thu_tu)[0][0]
const giaTri = (c) => (c.gia_tri ? Object.entries(c.gia_tri).map(([id, name]) => ({ id, name })) : undefined)

// What a condition may read, as validateSpec's own table, plus the codes of a column.
function variablesOf(spec, sources) {
  const vars = new Map([['initiator', { kind: 'text' }]])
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
function resolver(spec, vars) {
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

function readConditions(when, vars, resolve) {
  if (!Array.isArray(when) || !when.length || when.length > LIMIT.conditions) return null
  const out = []
  for (const c of when) {
    if (!isObject(c)) return null
    const left = resolve(c.var)
    const op = OPS.get(c.op)
    if (!left || !op || present(c.ref) === present(c.value)) return null
    if (present(c.ref)) {
      const right = resolve(c.ref)
      if (!right) return null
      out.push({ var: left, op, ref: right })
    } else {
      const value = readValue(c.value, vars.get(left))
      if (value === undefined) return null
      out.push({ var: left, op, value })
    }
  }
  return out
}

function capped(items, max, what, step, notes) {
  if (items.length > max) notes.push({ step, kind: 'dropped', code: 'cut', params: { what, max } })
  return items.slice(0, max)
}

// --- Part 1 ---
function readValues(raw) {
  const names = list(raw).map((v) => cleanText(isObject(v) ? v.name : v, NAME_MAX)).filter(Boolean)
  return [...new Set(names)].map((name) => ({ name }))
}

function readFields(raw, notes) {
  const seen = new Set()
  let hasFile = false
  const fields = []
  for (const item of capped(raw, LIMIT.fields, 'fields', 2, notes)) {
    const f = typeof item === 'string' && cleanText(item) ? { name: item } : item
    if (!isObject(f)) { notes.push({ step: 2, kind: 'dropped', code: 'field_dropped', params: {} }); continue }
    const name = cleanText(f.name, NAME_MAX)
    const params = { name }
    const asked = !present(f.type) ? 'string' : typeof f.type === 'string' ? f.type.trim().toLowerCase() : null
    let type = TYPES.get(asked)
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
        const { name } = fields.pop()
        notes.push({ step: 2, kind: 'dropped', code: 'cut', params: { what: 'fields', max: LIMIT.fields, name } })
      }
      fields.unshift({ name: 'Nội dung', type: 'string', required: true })
      notes.push({ step: 2, kind: 'repaired', code: 'title_added', params: { name: 'Nội dung' } })
    }
  }
  return fields
}

function repairPart1(args, notes) {
  if (!Array.isArray(args.fields)) return null
  let description = cleanText(args.description, 300)
  if (steers(description)) {
    description = ''
    notes.push({ step: 1, kind: 'check', code: 'description_blanked', params: {} })
  } else if (description) notes.push({ step: 1, kind: 'check', code: 'description_used', params: {} })
  let name = cleanText(args.name, NAME_MAX)
  // agent.js puts the name in the system text of request drafting once deployed.
  if (steers(name)) {
    name = ''
    notes.push({ step: 1, kind: 'fill', code: 'name_blanked', params: {} })
  }
  return { name, description, department: cleanText(args.department, 80), fields: readFields(args.fields, notes) }
}

// --- Part 2 ---
// Where a lookup's `from` points, before the lookups have their final names.
function readFrom(text, entries, requiredIds) {
  if (typeof text !== 'string' || text === 'initiator') return text === 'initiator' ? { kind: 'initiator' } : { kind: 'unknown' }
  if (requiredIds.has(text)) return { kind: 'field', id: text }
  const dot = text.indexOf('.')
  if (dot > 0) return { kind: 'column', view: text.slice(0, dot), column: text.slice(dot + 1) }
  const named = entries.find((e) => text.startsWith(`${e.draftName}_`))
  return named ? { kind: 'column', view: named.view, column: text.slice(named.draftName.length + 1) } : { kind: 'unknown' }
}

// Infer a shared source's lookup key when exactly one required field or other picked lookup column fits unambiguously.
function inferSharedFrom(e, entries, requiredFields) {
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
  const keyPlain = plain(keyInfo.nhan)
  const keySlug = keyFromName(keyCol)
  const candidates = [
    ...requiredFields
      .filter((f) => (f.type === 'long' ? 'number' : 'text') === keyInfo.kieu && (plain(f.name) === keyPlain || (keySlug && keyFromName(f.name) === keySlug)))
      .map((f) => ({ kind: 'field', id: f.id })),
    ...entries.flatMap((x) => x === e ? [] : Object.entries(x.source.cot)
      .filter(([c, info]) => info.kieu === keyInfo.kieu && (c === keyCol || plain(info.nhan) === keyPlain))
      .map(([column]) => ({ kind: 'column', view: x.view, column }))),
  ]
  return candidates.length === 1 ? candidates[0] : null
}

function readLookups(raw, spec, sources, notes) {
  const seen = new Set()
  const picked = []
  for (const l of capped(raw, LIMIT.lookups, 'lookups', 3, notes)) {
    const view = isObject(l) ? l.view : undefined
    if (typeof view !== 'string' || !Object.hasOwn(sources, view)) {
      notes.push({ step: 3, kind: 'dropped', code: 'source_unknown', params: { view: cleanText(view, NAME_MAX) } })
    } else if (seen.has(view)) notes.push({ step: 3, kind: 'dropped', code: 'source_repeated', params: { label: sources[view].nhan } })
    else {
      seen.add(view)
      picked.push({ view, raw: l.from })
    }
  }
  // Names only to read a "cb_don_vi" the model copied; the final names follow the final order.
  normalizeSpec({ lookups: picked.map(({ view }) => ({ view })) }).lookups.forEach((l, i) => { picked[i].draftName = l.name })
  const requiredFields = spec.fields.filter((f) => f.required && f.type !== 'file')
  const requiredIds = new Set(requiredFields.map((f) => f.id))
  let entries = picked.map((e) => ({ ...e, from: readFrom(e.raw, picked, requiredIds), source: sources[e.view] }))
  const given = entries.map((e) => e.view)
  const label = (e) => e.source.nhan
  const remove = (e, code, kind = 'dropped') => {
    entries = entries.filter((x) => x !== e)
    notes.push({ step: 3, kind, code, params: { label: label(e) } })
  }
  const toInitiator = (e) => {
    e.from = { kind: 'initiator' }
    notes.push({ step: 3, kind: 'repaired', code: 'source_from_fixed', params: { label: label(e) } })
  }
  const pointsAt = (e) => (e.from.kind === 'column' ? entries.find((x) => x.view === e.from.view) : undefined)
  const known = (e) => e.from.kind === 'initiator' || e.from.kind === 'field' || (e.from.kind === 'column' && pointsAt(e) && Object.hasOwn(pointsAt(e).source.cot, e.from.column))
  let ordered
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
    const path = []
    let at = waiting[0]
    while (!path.includes(at)) { path.push(at); at = pointsAt(at) }
    for (const e of path.slice(path.indexOf(at))) remove(e, 'source_cycle')
  }
  if (ordered.map((e) => e.view).join() !== given.filter((v) => ordered.some((e) => e.view === v)).join()) notes.push({ step: 3, kind: 'repaired', code: 'source_order', params: {} })
  // A column of a lookup keyed by a typed item is still chosen by whoever typed it, so it cannot key a personal source.
  const fromSender = new Set()
  for (const e of ordered) {
    if (e.source.ca_nhan !== false && e.from.kind === 'column' && !fromSender.has(e.from.view)) toInitiator(e)
    if (e.from.kind === 'initiator' || (e.from.kind === 'column' && fromSender.has(e.from.view))) fromSender.add(e.view)
  }
  const names = normalizeSpec({ lookups: ordered.map(({ view }) => ({ view })) }).lookups.map((l) => l.name)
  const nameOf = (view) => names[ordered.findIndex((e) => e.view === view)]
  for (const e of ordered) {
    if (e.source.ca_nhan !== false) notes.push({ step: 3, kind: 'check', code: 'source_personal', params: { label: label(e) } })
    // Valid to the schema, but a shared row is rarely keyed by a login name: every request would read "not found".
    else if (e.from.kind === 'initiator') notes.push({ step: 3, kind: 'check', code: 'source_from_sender', params: { label: label(e) } })
  }
  return ordered.map((e, i) => ({ name: names[i], view: e.view, column: firstColumn(e.source),
    from: e.from.kind === 'initiator' ? 'initiator' : e.from.kind === 'field' ? e.from.id : `${nameOf(e.from.view)}_${e.from.column}` }))
}

function readRules(raw, spec, sources, notes) {
  const vars = variablesOf(spec, sources)
  const resolve = resolver(spec, vars)
  const rules = []
  for (const r of capped(raw, LIMIT.rules, 'rules', 4, notes)) {
    const reason = cleanReason(isObject(r) ? r.reason : '')
    const when = isObject(r) ? readConditions(r.when, vars, resolve) : null
    if (when) rules.push({ when, reason })
    else notes.push({ step: 4, kind: 'dropped', code: 'rule_dropped', params: { reason } })
  }
  const covered = (name) => rules.some((r) => r.when.some((c) => c.var === `${name}_found` && c.op === '==' && c.value === false))
  const reads = new Set(rules.flatMap((r) => r.when.flatMap((c) => [c.var, c.ref]))
    .map((v) => v && vars.get(v)).filter((v) => v?.lookup && !v.found).map((v) => v.lookup))
  for (const l of spec.lookups) {
    if (!reads.has(l.name) || covered(l.name)) continue
    const label = sources[l.view].nhan
    rules.push({ when: [{ var: `${l.name}_found`, op: '==', value: false }], reason: cleanReason(`Không tìm thấy dữ liệu trong ${label}`) })
    notes.push({ step: 4, kind: 'repaired', code: 'not_found_row', params: { label } })
  }
  return rules
}

function repairPart2(args, spec, sources, notes) {
  if ((present(args.lookups) && !Array.isArray(args.lookups)) || (present(args.rules) && !Array.isArray(args.rules))) return null
  const lookups = readLookups(list(args.lookups), spec, sources, notes)
  const withLookups = { ...spec, lookups }
  return { lookups, rules: readRules(list(args.rules), withLookups, sources, notes) }
}

// --- Part 3 ---
const levelOf = (v) => keyFromName(typeof v === 'string' ? v : '')

function readRouting(raw, spec, sources, notes) {
  if (empty(raw) || (isObject(raw) && empty(raw.cases) && empty(raw.default))) return null
  if (!isObject(raw) || !list(raw.cases).length) {
    notes.push({ step: 5, kind: 'fill', code: 'routing_unread', params: { reason: '' } })
    return null
  }
  const vars = variablesOf(spec, sources)
  const resolve = resolver(spec, vars)
  // Cutting would send those requests to the default, as an unread case would, so it ends the same way.
  if (raw.cases.length > LIMIT.cases) {
    const first = raw.cases[LIMIT.cases]
    notes.push({ step: 5, kind: 'fill', code: 'routing_unread', params: { reason: cleanReason(isObject(first) ? first.reason : '') } })
    return null
  }
  const cases = []
  for (const c of raw.cases) {
    const reason = cleanReason(isObject(c) ? c.reason : '')
    const when = isObject(c) ? readConditions(c.when, vars, resolve) : null
    // Dropping one case would send those requests to the default, usually the lowest approver.
    if (!when) {
      notes.push({ step: 5, kind: 'fill', code: 'routing_unread', params: { reason } })
      return null
    }
    cases.push({ when, value: levelOf(c.value), reason })
  }
  return { cases, default: levelOf(raw.default) }
}

function roleReader(catalog) {
  const usable = catalog.roles.filter((r) => !LEFT_OUT_ROLES.has(r.ma))
  return (written) => {
    if (typeof written !== 'string') return null
    const exact = usable.find((r) => r.ma === written)
    if (exact) return exact.ma
    const slug = keyFromName(written)
    const byName = usable.find((r) => plain(r.ten) === plain(written) || (slug && (r.ma === slug || keyFromName(r.ten) === slug)))
    if (byName) return byName.ma
    const byDept = slug ? usable.filter((r) => r.phong_ban && keyFromName(r.phong_ban) === slug) : []
    return byDept.length === 1 ? byDept[0].ma : null
  }
}

// A valid approver column belongs to a declared lookup and is marked in the catalog. No lookup is added on its own: that
// would widen what reviewers see.
function readColumn(written, spec, sources) {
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

const columnConcepts = (col, nhan) => [col.replaceAll('_', ' '), nhan ?? '']
  .map((t) => plain(t).split(' ').filter((w) => w && !['nhom', 'duyet', 'cua'].includes(w)).join(' '))
  .filter(Boolean)

function readSteps(raw, spec, sources, catalog, levels, notes) {
  const roleOf = roleReader(catalog)
  const items = capped(raw, LIMIT.approvals, 'approvals', 5, notes)
  const markedCols = spec.lookups.flatMap((l) => (sources[l.view]?.cot_nhom_duyet ?? []).map((c) => ({
    groupFrom: `${l.name}_${c}`,
    lookup: l.name,
    codes: new Set(Object.keys(sources[l.view]?.cot?.[c]?.gia_tri ?? {})),
    concepts: columnConcepts(c, sources[l.view]?.cot?.[c]?.nhan),
  })))
  return items.flatMap((item, idx) => {
    const a = typeof item === 'string' && cleanText(item) ? { name: item } : item
    if (!isObject(a)) {
      notes.push({ step: 5, kind: 'dropped', code: 'approval_dropped', params: {} })
      return []
    }
    const name = cleanText(a.name, NAME_MAX)
    const unmatched = cleanText(a.unmatched, 80)
    let column = readColumn(a.from_column, spec, sources)
    const askedGroups = Array.isArray(a.group) ? a.group : present(a.group) ? [a.group] : []
    let groups = [...new Set(askedGroups.map(roleOf).filter(Boolean))]
    // Recover from_column when a small model copies an approver column's role codes into group instead of setting from_column.
    if (!column && !present(a.from_column) && groups.length >= 2 && markedCols.length === 1 && markedCols[0].codes.size >= 2
      && groups.filter((g) => markedCols[0].codes.has(g)).length >= Math.max(2, Math.ceil(groups.length * 0.8))) {
      column = { groupFrom: markedCols[0].groupFrom, lookup: markedCols[0].lookup }
    }
    if (isObject(item) && !column && !groups.length) {
      const namedRole = !askedGroups.some((g) => LEFT_OUT_ROLES.has(g)) ? roleOf(name) : null
      if (namedRole) groups = [namedRole]
      else if (idx < items.length - 1 && readBoolean(a.only_if_not_found) !== true) {
        const laterNotFound = items.slice(idx + 1).some((x) => isObject(x) && readBoolean(x.only_if_not_found) === true)
        const namePlain = plain(name)
        const matched = markedCols.filter((m) => m.concepts.some((p) => namePlain.includes(p)))
        const chosen = matched.length === 1 ? matched[0] : laterNotFound && markedCols.length === 1 ? markedCols[0] : null
        if (chosen) column = { groupFrom: chosen.groupFrom, lookup: chosen.lookup }
      }
    }
    const out = { name, ...(column ? { groupFrom: column.groupFrom, lookup: column.lookup } : { group: groups }) }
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

const otherLevels = (routing, level) => [...new Set([...routing.cases.map((c) => c.value), routing.default])].filter((l) => l && l !== level)

// §7.3: only what the form's own controls write; the interface task compares it with form-state.js.
function writeFlow(steps, routing, notes) {
  steps.forEach((s, i) => {
    if (s.notFound && !steps.slice(0, i).some((x) => x.groupFrom)) notes.push({ step: 5, kind: 'check', code: 'not_found_no_column', params: { name: s.name } })
  })
  if (steps.at(-1)?.groupFrom) {
    steps.push({ name: 'Khi không tìm thấy', group: [], notFound: true })
    notes.push({ step: 5, kind: 'fill', code: 'fallback_added', params: {} })
  }
  const final = steps.at(-1)
  const lastLevel = routing && final?.level
  // That escalateIf ends the chain at another level once the first step running there is approved, so two there would skip the second.
  const earlier = steps.slice(0, -1)
  const skipsNobody = lastLevel && otherLevels(routing, lastLevel).every((level) => earlier.filter((s) => !s.level || s.level === level).length <= 1)
  if (skipsNobody && steps.length > 1) notes.push({ step: 5, kind: 'check', code: 'escalate_fixed', params: { level: lastLevel } })
  if (lastLevel && !skipsNobody) notes.push({ step: 5, kind: 'fill', code: 'routing_all_run', params: { level: lastLevel } })
  if (lastLevel && steps.length === 1) notes.push({ step: 5, kind: 'check', code: 'level_single_step', params: { name: final.name, level: lastLevel } })
  if (routing && !lastLevel) notes.push({ step: 5, kind: 'check', code: 'routing_all_levels', params: {} })
  return steps.map((s, i) => {
    const step = { name: s.name, ...(s.groupFrom ? { groupFrom: s.groupFrom } : { group: s.group }), decisions: [...DECISIONS] }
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

function readCriteria(raw, notes) {
  const lines = []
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

// A proposed write survives only when its source, columns and form fields exist; it rides beside the spec (spec.js cannot hold it).
function readWrites(raw, spec, sources, notes) {
  const fields = new Set(spec.fields.map((f) => f.id))
  const isField = (f) => typeof f === 'string' && fields.has(f)
  const ok = (w) => {
    const cot = isObject(w) ? sources[w.view]?.cot : null
    const col = (c) => typeof c === 'string' && Object.hasOwn(cot ?? {}, c)
    const columns = Array.isArray(w?.fields) ? [w.key?.column, ...w.fields.map((f) => f?.column)] : []
    return Boolean(cot) && Object.hasOwn(sources, w.view) && ['them', 'sua'].includes(w.op) && isObject(w.key) && col(w.key.column) && isField(w.key.from)
      && w.fields.length > 0 && w.fields.every((f) => isObject(f) && col(f.column) && (isField(f.from) || (typeof f.value === 'string' && f.value.length <= 200 && !steers(f.value) && !/[$#]\{/.test(f.value))))
      && new Set(columns).size === columns.length
  }
  const all = list(raw)
  const good = all.filter(ok)
  if (good.length < all.length) notes.push({ step: 6, kind: 'dropped', code: 'write_dropped', params: {} })
  return capped(good, 3, 'writes', 6, notes).map((w) => ({ view: w.view, op: w.op, key: { column: w.key.column, from: w.key.from },
    fields: w.fields.map((f) => (isField(f.from) ? { column: f.column, from: f.from, value: null } : { column: f.column, from: null, value: cleanText(f.value, 200) })) }))
}

function repairPart3(args, spec, sources, catalog, notes) {
  if (present(args.approvals) && !Array.isArray(args.approvals)) return null
  const routing = readRouting(args.routing, spec, sources, notes)
  const levels = new Set(routing ? [...routing.cases.map((c) => c.value), routing.default].filter(Boolean) : [])
  const steps = readSteps(list(args.approvals), spec, sources, catalog, levels, notes)
  if (!steps.length) notes.push({ step: 5, kind: 'fill', code: 'no_approvals', params: {} })
  const approvals = writeFlow(steps, routing, notes)
  const written = cleanText(args.template)
  const template = catalog.templates.find((t) => t.code === written)?.code ?? (written && catalog.templates.find((t) => plain(t.label) === plain(written))?.code) ?? ''
  if (!template) notes.push({ step: 6, kind: 'fill', code: 'no_template', params: {} })
  const stepName = cleanText(args.step_name, NAME_MAX)
  if (spec.lookups.length) {
    const groups = new Set(approvals.flatMap((a) => a.group ?? []))
    const labels = spec.lookups.map((l) => sources[l.view]?.nhan).filter(Boolean)
    for (const ma of groups) for (const label of labels) notes.push({ step: 5, kind: 'check', code: 'approver_reads', params: { group: catalog.roles.find((r) => r.ma === ma)?.ten ?? ma, label } })
  }
  return {
    part: { ...(routing && { routing }), approvals, document: { template, ...(stepName && { stepName }) } },
    aiCriteria: readCriteria(args.ai_criteria, notes),
    ghi: readWrites(args.writes, spec, sources, notes),
  }
}

// --- The whole part ---
// normalizeSpec adds neither document nor the three texts, and step 6 reads spec.document. Set before it, so the keys stay sorted.
export const finishSpec = (spec) => normalizeSpec({ document: { template: '' }, name: '', description: '', department: '', ...spec })
const PARTIAL_CONDITION = (c) => {
  if (!isObject(c)) return {}
  const value = typeof c.value === 'string' ? exactValue(c.value) : ['number', 'boolean'].includes(typeof c.value) ? c.value : undefined
  const left = boundedText(c.var, NAME_MAX)
  const op = OPS.get(c.op)
  const right = boundedText(c.ref, NAME_MAX)
  return { ...(left && { var: left }), ...(op && { op }), ...(value !== undefined && { value }), ...(right && { ref: right }) }
}

// A rule only adds a reason to refuse, so one narrowed or left out would pass more than it was written to. What cannot stay
// ends as a condition with nothing in it, which the schema refuses, and the person sees the row.
const REFUSED_RULE = { when: [{}], reason: '' }
const partialRule = (r) => {
  if (!isObject(r)) return structuredClone(REFUSED_RULE)
  const when = list(r.when)
  return { when: when.length > LIMIT.conditions ? [{}] : when.map(PARTIAL_CONDITION), reason: cleanReason(r.reason) }
}

// Untrusted: the same allow-list and caps as an answer, deep. A forged one gains nothing /preview would not take from the same
// person, and the size of what reaches <da_co> is bounded whatever the 512 KB body holds. A rule is never narrowed: it stays and
// is refused. What the server itself produced comes through unchanged. lookups.name and lookups.column are left for the schema.
export function sanitizePartial(partial, part) {
  const p = isObject(partial) ? partial : {}
  const out = {}
  if (part < 2) return out
  out.name = cleanText(p.name, NAME_MAX)
  if (steers(out.name)) out.name = ''
  out.description = cleanText(p.description, 300)
  if (steers(out.description)) out.description = ''
  out.department = cleanText(p.department, 80)
  out.fields = list(p.fields).slice(0, LIMIT.fields).filter(isObject).map((f) => ({
    ...(typeof f.id === 'string' && { id: cleanText(f.id, ID_MAX) }), name: cleanText(f.name, NAME_MAX), type: TYPES.get(f.type) ?? 'string', required: f.required === true,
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
export function neverSetKeys(args) {
  const found = new Set()
  const walk = (v, depth, inWrites = false) => {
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
export function repairPart(part, given, { catalog, base }) {
  const args = isObject(given) ? given : {}
  const sources = sourcesOf(catalog)
  const notes = []
  const start = finishSpec(base)
  let spec
  let aiCriteria, ghi
  if (part === 1) {
    const own = repairPart1(args, notes)
    if (!own) return null
    spec = finishSpec(own)
  } else if (part === 2) {
    const own = repairPart2(args, start, sources, notes)
    if (!own) return null
    spec = finishSpec({ ...base, ...own })
  } else {
    const own = repairPart3(args, start, sources, catalog, notes)
    if (!own) return null
    aiCriteria = own.aiCriteria
    ghi = own.ghi
    spec = finishSpec({ ...base, ...own.part })
  }
  return { spec, notes, ...(aiCriteria?.length && { aiCriteria }), ...(ghi?.length && { ghi }), triedNeverSet: neverSetKeys(args) }
}
