// SPDX-License-Identifier: Apache-2.0
// Pure state of the designer form. The state IS the ProcessSpec: every function takes a spec and returns a new one with only
// the touched part changed, so anything the form has no control for (escalateIf, document.ledger, labels, a key a later
// version adds) is kept unchanged on save. No Vue, no fetch, no t(): callers pass the words that need the dictionary.
const clone = (value) => JSON.parse(JSON.stringify(value))
const edit = (spec, change) => {
  const next = clone(spec)
  change(next)
  return next
}
const nfc = (value) => {
  if (typeof value === 'string') return value.normalize('NFC')
  if (Array.isArray(value)) return value.map(nfc)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nfc(v)]))
  return value
}
// 'rules.0.when' → the array inside the spec.
const at = (spec, path) => path.split('.').reduce((node, part) => node?.[part], spec)
const patcher = (path) => (spec, i, patch) => edit(spec, (s) => { Object.assign(at(s, path)[i], patch) })
const remover = (path) => (spec, i) => edit(spec, (s) => { at(s, path).splice(i, 1) })
const mover = (path) => (spec, i, delta) => edit(spec, (s) => {
  const list = at(s, path)
  const to = i + delta
  if (to >= 0 && to < list.length) list.splice(to, 0, list.splice(i, 1)[0])
})

// The guide is not served by the app (the image has no docs folder), so links go to the repository, from this one place.
export const GUIDE_URL = 'https://github.com/anhnguyen888/olp-2026-os/blob/main/docs/guides/dung-cho-to-chuc.md'
// vanBan comes from the caller's dictionary (no t() here).
export const stepNames = (vanBan = 'văn bản') => ['Thông tin chung', 'Mục cần điền', 'Nguồn dữ liệu', 'Luật', 'Cấp duyệt', `AI và ${vanBan}`]
export const sameWire = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export const emptySpec = () => ({ specVersion: 1, name: '', description: '', department: '', managers: [], starterGroups: [], fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } })
export const loadSpec = clone
// What goes on the wire. Text is NFC because the schema refuses anything else and text pasted from another program may be
// decomposed. While creating the key stays out: normalizeSpec keeps a key that is set, so a name refused as already used could
// otherwise never be corrected by renaming.
export function toWire(spec, { creating = false } = {}) {
  const wire = nfc(clone(spec))
  if (creating) delete wire.key
  return wire
}

export const setTop = (spec, patch) => ({ ...clone(spec), ...patch })
export const startersMode = (spec) => (spec.openToAll === true ? 'all' : spec.starterGroups?.length ? 'groups' : null)
export const setStarterGroups = (spec, groups) => edit(spec, (s) => {
  s.starterGroups = groups
  delete s.openToAll
})
export const setOpenToAll = (spec) => edit(spec, (s) => {
  s.starterGroups = []
  s.openToAll = true
})
const ADMIN = 'quan-tri-quy-trinh'
const SUPER_ADMIN = 'admin'
export const roleChoices = (catalogRoles) => catalogRoles.filter((r) => r.ma !== ADMIN && r.ma !== SUPER_ADMIN)
// §9.2 step 1. Only roles the catalog lists count, which leaves out Keycloak's built-in roles.
export function defaultManager(userRoles, catalogRoles) {
  const held = roleChoices(catalogRoles).filter((r) => userRoles.includes(r.ma))
  return (held.find((r) => String(r.phong_ban ?? '').trim()) ?? held.find((r) => r.ma !== 'nhan-vien'))?.ma ?? null
}

// A field holding one of these ids cannot change type (§6.4), so its control is disabled rather than refused later.
export const typeLocked = (field) => field.id === 'title' || field.id === 'attachment'
export const requiredLocked = (field) => field.id === 'title'
export const hasFileField = (spec, except = -1) => spec.fields.some((f, i) => i !== except && f.type === 'file')
const conditionsOf = (spec) => [...(spec.rules ?? []), ...(spec.routing?.cases ?? [])].flatMap((r) => r.when ?? [])
function renameVar(spec, from, to) {
  for (const c of conditionsOf(spec)) {
    if (c.var === from) c.var = to
    if (c.ref === from) c.ref = to
  }
  spec.lookups?.forEach((l) => { if (l.from === from) l.from = to })
  if (spec.ai?.fields) spec.ai.fields = spec.ai.fields.map((f) => (f === from ? to : f))
}
// normalizeSpec leaves ids that are set, so a process whose title went away would keep failing "exactly one title" with
// nothing in the form to fix it, since the form never shows an id. The next required text item takes the id over.
function ensureTitle(spec) {
  if (spec.fields.some((f) => f.id === 'title')) return
  const next = spec.fields.find((f) => f.type === 'string' && f.required && f.id !== 'note')
  if (!next?.id) return
  renameVar(spec, next.id, 'title')
  next.id = 'title'
}
// What read a deleted title must not read the item that inherits the id, so it moves to an id never given out again and is
// reported as dangling, as with any deleted item. The counter only goes up, so no later item takes that id.
function retireTitle(spec) {
  const read = conditionsOf(spec).some((c) => c.var === 'title' || c.ref === 'title') || spec.lookups?.some((l) => l.from === 'title')
  if (!read) return
  const used = spec.fields.map((f) => /^muc(\d+)$/.exec(f.id ?? '')?.[1]).filter(Boolean).map(Number)
  const given = Number.isSafeInteger(spec.nextFieldNo) && spec.nextFieldNo > 0 ? spec.nextFieldNo : 1
  const n = Math.max(given, ...used.map((u) => u + 1))
  renameVar(spec, 'title', `muc${n}`)
  spec.nextFieldNo = n + 1
}
// Conditions on an enum compare with a choice id, which nothing typed into a text item ever equals: the rule would stop firing
// with no error. Only a value naming a choice in `pairs` moves.
function swapChoiceValues(spec, id, pairs) {
  if (!id) return
  for (const c of conditionsOf(spec)) {
    const pair = c.var === id && pairs.find(([value]) => value === c.value)
    if (pair) c.value = pair[1]
  }
}
const dropFromAi = (spec, id) => { if (spec.ai?.fields) spec.ai.fields = spec.ai.fields.filter((f) => f !== id) }
export const addField = (spec) => edit(spec, (s) => { s.fields.push({ name: '', type: 'string', required: true }) })
export const patchField = (spec, i, patch) => edit(spec, (s) => {
  Object.assign(s.fields[i], patch)
  // The schema lets AI read only a required file, and step 6 hides that choice otherwise, so its error would have nothing to show on.
  if (patch.required === false && s.fields[i].type === 'file' && s.ai) delete s.ai.attachment
  ensureTitle(s)
})
export const moveField = mover('fields')
export const removeField = (spec, i) => edit(spec, (s) => {
  const [gone] = s.fields.splice(i, 1)
  dropFromAi(s, gone.id)
  if (gone.type === 'file' && s.ai) delete s.ai.attachment
  if (gone.id === 'title') retireTitle(s)
  ensureTitle(s)
})
// `remembered`: the item's `values` from before it left enum. The schema refuses `values` on any other type, so the caller
// holds them, as with setAiOn. Coming back with them restores the choices and the conditions on them.
export const setFieldType = (spec, i, type, remembered = null) => edit(spec, (s) => {
  const field = s.fields[i]
  if (typeLocked(field) || field.type === type) return
  if (field.type === 'enum') swapChoiceValues(s, field.id, (field.values ?? []).map((v) => [v.id, v.name]))
  if (field.type === 'file' && s.ai) delete s.ai.attachment
  // normalizeSpec names the file field only when no id is set; a generated id on a file is refused by the schema.
  if (type === 'file') {
    dropFromAi(s, field.id)
    delete field.id
  }
  field.type = type
  if (type === 'enum') {
    field.values = remembered ? clone(remembered) : field.values ?? []
    swapChoiceValues(s, field.id, field.values.map((v) => [v.name, v.id]))
  } else delete field.values
  ensureTitle(s)
})
// A choice id is what a rule compares with. It is never reused, so a rule on a deleted choice is reported as dangling instead
// of quietly binding to a new choice.
// getRandomValues, not randomUUID: plain http outside localhost has only the former, and deployments do run that way.
const newChoiceId = () => `chon-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')}`
export const addChoice = (spec, i, makeId = newChoiceId) => edit(spec, (s) => { s.fields[i].values.push({ id: makeId(), name: '' }) })
export const patchChoice = (spec, i, c, name) => edit(spec, (s) => { s.fields[i].values[c].name = name })
export const removeChoice = (spec, i, c) => edit(spec, (s) => { s.fields[i].values.splice(c, 1) })

const columnsIn = (source) => Object.entries(source?.cot ?? {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.thu_tu - b.thu_tu)
const sourceOf = (catalog, view) => catalog.sources.find((s) => s.view === view)
export const columnLabels = (source) => columnsIn(source).map((c) => c.nhan)
export const addLookup = (spec, view, catalog) => edit(spec, (s) => { s.lookups.push({ view, column: columnsIn(sourceOf(catalog, view))[0].id, from: 'initiator' }) })
// A new view takes that source's first column (`thu_tu` 1). A column of the old view may exist there too and still validate, read
// by another key, so without `sources` (the catalog's list) it goes, and the schema names it.
export const patchLookup = (spec, i, patch, sources = []) => edit(spec, (s) => {
  const l = s.lookups[i]
  const moved = 'view' in patch && patch.view !== l.view && !('column' in patch)
  Object.assign(l, patch)
  if (!moved) return
  const first = columnsIn(sources.find((x) => x.view === l.view))[0]
  if (first) l.column = first.id
  else delete l.column
})
export const setLookupView = (spec, i, view, sources) => patchLookup(spec, i, { view }, sources)
const foundFalse = (name) => (c) => c.var === `${name}_found` && c.op === '==' && c.value === false
const isNotFoundRow = (name) => (rule) => rule.when.length === 1 && foundFalse(name)(rule.when[0])
export const removeLookup = (spec, i) => edit(spec, (s) => {
  const [gone] = s.lookups.splice(i, 1)
  if (!gone.name) return
  s.rules = s.rules.filter((r) => !isNotFoundRow(gone.name)(r))
  if (s.ai?.context) s.ai.context = s.ai.context.filter((n) => n !== gone.name)
})
// §6.5: 'skip' for missingOk, 'reason' when a rule row covers a person not found, null while not chosen.
export function notFoundChoice(spec, i) {
  const { name, missingOk } = spec.lookups[i]
  if (missingOk) return 'skip'
  return name && spec.rules.some((r) => r.when.some(foundFalse(name))) ? 'reason' : null
}
export const notFoundRow = (spec, i) => spec.rules.findIndex(isNotFoundRow(spec.lookups[i].name))
// "Bỏ qua" removes only the row the form wrote: a row that also says more is the author's. A row reads `<name>_found`, and a
// source has its name only after a preview, so until then "báo lý do" changes nothing and the step disables it. The name is not
// made here: a second copy of what normalizeSpec does could disagree with it about an id a rule names.
export const setNotFound = (spec, i, choice, reason = '') => edit(spec, (s) => {
  const l = s.lookups[i]
  if (choice === 'skip') {
    s.rules = s.rules.filter((r) => !isNotFoundRow(l.name)(r))
    l.missingOk = true
    return
  }
  if (!l.name) return
  delete l.missingOk
  if (!s.rules.some((r) => r.when.some(foundFalse(l.name)))) s.rules.push({ when: [{ var: `${l.name}_found`, op: '==', value: false }], reason })
})
// §9.2 "Tra theo". A personal source offers no form item, so nobody reads a colleague's row by typing a key; of the earlier
// columns it offers only what traces back to the sender, since a column of a source keyed by a typed item is still chosen by
// whoever typed it. As in validateSpec, a source counts as personal unless it says otherwise.
export function fromOptions(spec, i, catalog) {
  const personal = sourceOf(catalog, spec.lookups[i].view)?.ca_nhan !== false
  const options = [{ value: 'initiator', kind: 'initiator', label: '' }]
  if (!personal) {
    for (const f of spec.fields) if (f.required && f.id && f.type !== 'file') options.push({ value: f.id, kind: 'field', label: f.name })
  }
  const fromSender = new Set(['initiator'])
  for (const l of spec.lookups.slice(0, i)) {
    const source = sourceOf(catalog, l.view)
    if (!l.name) continue
    const traced = fromSender.has(l.from)
    for (const c of columnsIn(source)) {
      const value = `${l.name}_${c.id}`
      if (traced) fromSender.add(value)
      if (traced || !personal) options.push({ value, kind: 'column', label: `${source.nhan}: ${c.nhan}` })
    }
  }
  return options
}

const KIND = { string: 'text', long: 'number', enum: 'enum' }
// What a condition may read (§6.4): required items, the sender and the columns of the chosen sources. An item appears once
// it has an id, which the preview on changing step brings.
export function variablesOf(spec, catalog, { initiator = '', found = '' } = {}) {
  const out = spec.fields.filter((f) => f.required && f.id && f.type !== 'file').map((f) => ({ id: f.id, label: f.name, kind: KIND[f.type], values: f.values }))
  out.push({ id: 'initiator', label: initiator, kind: 'text' })
  for (const l of spec.lookups) {
    const source = sourceOf(catalog, l.view)
    if (!l.name || !source) continue
    out.push({ id: `${l.name}_found`, label: `${source.nhan}: ${found}`, kind: 'boolean', lookup: l.name })
    for (const c of columnsIn(source)) {
      const values = c.gia_tri && Object.entries(c.gia_tri).map(([id, name]) => ({ id, name }))
      out.push({ id: `${l.name}_${c.id}`, label: `${source.nhan}: ${c.nhan}`, kind: c.kieu, values: values || undefined, lookup: l.name })
    }
  }
  return out
}
export const OP_LABEL = { '==': 'bằng', '!=': 'khác', '<': 'nhỏ hơn', '>': 'lớn hơn', '<=': 'nhỏ hơn hoặc bằng', '>=': 'lớn hơn hoặc bằng' }
// The schema's operators. One missing here would show blank on a spec that uses it, and choosing another item would turn it into "bằng".
export const opsFor = (kind) => (kind === 'number' ? ['==', '!=', '<', '>', '<=', '>='] : ['==', '!='])
// "50.000.000" is how a person here writes a number. What is not a whole number, or is too large to hold exactly, stays as
// typed: the schema then names the problem on this condition, instead of the form dropping what was typed.
export function parseValue(kind, raw) {
  if (kind !== 'number' || typeof raw !== 'string') return raw
  const text = raw.replace(/\s/g, '')
  const plain = /^-?\d{1,3}([.,]\d{3})+$/.test(text) ? text.replace(/[.,]/g, '') : text
  return /^-?\d+$/.test(plain) && Number.isSafeInteger(Number(plain)) ? Number(plain) : raw
}
const GONE = '(không còn dùng được)'
// A removed choice has no name to show, and its id must not show. A source's value labels are not a closed list: a value without
// a label is still the value.
function valueText(left, value) {
  const hit = left.values?.find((v) => v.id === value)
  if (hit) return hit.name
  return left.values && !left.lookup && value !== '' ? GONE : String(value)
}
// A condition as words, for read-only summaries. No id ever shows.
export function conditionText(cond, variables) {
  const left = variables.find((v) => v.id === cond.var)
  if (!left) return GONE
  const right = 'ref' in cond ? variables.find((v) => v.id === cond.ref)?.label ?? GONE
    : typeof cond.value === 'boolean' ? (cond.value ? 'có' : 'không')
    : valueText(left, cond.value)
  return `${left.label} ${OP_LABEL[cond.op] ?? cond.op} ${right}`
}
const emptyCondition = () => ({ var: '', op: '==', value: '' })
export const conditionOnVar = (cond, v) => ({ var: v.id, op: opsFor(v.kind).includes(cond.op) ? cond.op : '==', value: v.kind === 'boolean' ? true : '' })
export const conditionWithValue = ({ var: v, op }, value) => ({ var: v, op, value })
export const conditionWithRef = ({ var: v, op }, ref) => ({ var: v, op, ref })
export const addCondition = (spec, path) => edit(spec, (s) => { at(s, path).push(emptyCondition()) })
export const setCondition = (spec, path, j, cond) => edit(spec, (s) => { at(s, path)[j] = cond })
export const removeCondition = (spec, path, j) => edit(spec, (s) => { at(s, path).splice(j, 1) })
// One condition per variable per row; a variable no longer on offer stays listed, so showing a row does not change it.
export function varChoices(variables, when, j) {
  const taken = new Set(when.filter((_, k) => k !== j).map((c) => c.var))
  const list = variables.filter((v) => !taken.has(v.id))
  const current = when[j].var
  return !current || list.some((v) => v.id === current) ? list : [...list, { id: current, label: GONE, kind: 'text', gone: true }]
}
export const addRule = (spec) => edit(spec, (s) => { s.rules.push({ when: [emptyCondition()], reason: '' }) })
export const patchRule = patcher('rules')
export const removeRule = remover('rules')

// `remembered`: the routing from before it was turned off, as with setAiOn. What the spec holds now wins.
export const setRoutingOn = (spec, on, remembered = null) => edit(spec, (s) => {
  if (!on) delete s.routing
  else s.routing ??= remembered ? clone(remembered) : { cases: [], default: '' }
})
export const addCase = (spec) => edit(spec, (s) => { s.routing.cases.push({ when: [emptyCondition()], value: '', reason: '' }) })
export const patchCase = patcher('routing.cases')
export const moveCase = mover('routing.cases')
export const removeCase = remover('routing.cases')
export const setRoutingDefault = (spec, value) => edit(spec, (s) => { s.routing.default = value })
// A branch is typed as words and stored as a code matching the schema's pattern.
export const toBranchValue = (raw) => String(raw).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const branchValues = (spec) => [...new Set([...spec.routing.cases.map((c) => c.value), spec.routing.default].filter(Boolean))]

export const addApproval = (spec) => edit(spec, (s) => { s.approvals.push({ name: '', group: [], decisions: ['duyet', 'tu-choi', 'bo-sung'] }) })
export const patchApproval = patcher('approvals')
export const moveApproval = mover('approvals')
export const removeApproval = remover('approvals')
export const setOffersSupplement = (spec, i, on) => edit(spec, (s) => {
  const a = s.approvals[i]
  a.decisions = on ? [...a.decisions.filter((d) => d !== 'bo-sung'), 'bo-sung'] : a.decisions.filter((d) => d !== 'bo-sung')
})
export const setOnlyIf = (spec, i, cond) => edit(spec, (s) => {
  if (cond) s.approvals[i].onlyIf = cond
  else delete s.approvals[i].onlyIf
})
// Column variables are `<lookup>_<column>` and a lookup name has letters only, so the first underscore splits them.
const lookupOfVar = (name) => name.slice(0, name.indexOf('_'))
const isFound = (cond, lookup, value) => cond?.var === `${lookup}_found` && cond.value === value
// The pattern of §9.2 step 5 as the form writes it: { lookup, done } when this step has it, else null. A step with any other
// onlyIf or escalateIf (a hand-written `capDuyet` step, say) is not the pattern: its conditions show read-only.
export function markedPattern(approval) {
  if (!approval.groupFrom) return null
  const lookup = lookupOfVar(approval.groupFrom)
  if (!isFound(approval.onlyIf, lookup, true)) return null
  if (approval.escalateIf && !isFound(approval.escalateIf, lookup, false)) return null
  return { lookup, done: !!approval.escalateIf }
}
// The fixed step after a marked step with "Duyệt xong là đủ" runs only for a person not found.
export const isFallbackStep = (spec, i) => i > 0 && !!markedPattern(spec.approvals[i - 1])?.done
export function markedColumns(spec, catalog) {
  return spec.lookups.flatMap((l) => {
    const source = sourceOf(catalog, l.view)
    if (!l.name || !source) return []
    return columnsIn(source).filter((c) => source.cot_nhom_duyet?.includes(c.id)).map((c) => ({ id: `${l.name}_${c.id}`, label: `${source.nhan}: ${c.nhan}`, lookup: l.name }))
  })
}
// One line for a level's card: who approves. A column no longer offered reads as the Step 5 select shows it.
export function approverSummary(approval, spec, catalog) {
  if (approval.groupFrom) return `Người duyệt: theo cột ${markedColumns(spec, catalog).find((c) => c.id === approval.groupFrom)?.label ?? GONE}`
  if (!approval.group?.length) return 'Chưa chọn người duyệt'
  return `Người duyệt: ${approval.group.map((g) => catalog.roles.find((r) => r.ma === g)?.ten ?? GONE).join(', ')}`
}
// What a step's card holds on to across going to fixed groups and back, kept by the caller, which passes it to setMarkedColumn and
// setFixedGroups and updates it before each switch: { groupFrom, done } from its marked side, { onlyIf, escalateIf } from its fixed
// side. The two kinds of guard look the same in the spec, so only this can tell a hand-chosen onlyIf from one the pattern wrote.
export function rememberStep(approval, previous = null) {
  const memory = { ...previous }
  if (approval.groupFrom) {
    const pattern = markedPattern(approval)
    return { ...memory, groupFrom: approval.groupFrom, ...(pattern && { done: pattern.done }) }
  }
  for (const key of ['onlyIf', 'escalateIf']) {
    if (approval[key]) memory[key] = clone(approval[key])
    else delete memory[key]
  }
  return memory
}
// Choosing a column writes the found guard. A step already marked keeps what it holds, so nothing goes silently. Otherwise "approved
// here is enough" is written only right before the last step, by `remembered.done`, then on: elsewhere the next step would have to
// be last, an error the person did not ask for, so all the steps after it simply run. A step with conditions of its own keeps them: only the column changes. What is not a
// column of a source is refused, since it would write `_found`.
export const setMarkedColumn = (spec, i, column, remembered = null) => edit(spec, (s) => {
  if (!(String(column).indexOf('_') > 0)) return
  const a = s.approvals[i]
  const lookup = lookupOfVar(column)
  const pattern = markedPattern(a)
  const custom = (a.onlyIf || a.escalateIf) && !pattern
  delete a.group
  a.groupFrom = column
  if (custom) return
  a.onlyIf = { var: `${lookup}_found`, value: true }
  const done = pattern ? pattern.done : i === s.approvals.length - 2 && (remembered?.done ?? true)
  if (done) a.escalateIf = { var: `${lookup}_found`, value: false }
  else delete a.escalateIf
})
export const setDoneIsEnough = (spec, i, on) => edit(spec, (s) => {
  const pattern = markedPattern(s.approvals[i])
  if (!pattern) return
  if (on) s.approvals[i].escalateIf = { var: `${pattern.lookup}_found`, value: false }
  else delete s.approvals[i].escalateIf
})
// Going back to fixed groups removes what the pattern wrote, and only that: conditions the step had while fixed come back from
// `remembered`.
export const setFixedGroups = (spec, i, groups, remembered = null) => edit(spec, (s) => {
  const a = s.approvals[i]
  if (markedPattern(a)) {
    delete a.onlyIf
    delete a.escalateIf
    for (const key of ['onlyIf', 'escalateIf']) if (remembered?.[key]) a[key] = clone(remembered[key])
  }
  delete a.groupFrom
  a.group = groups
})
// What a step may run on: never a form field (§6.4).
export function onlyIfChoices(spec, catalog, labels) {
  const branch = spec.routing ? [{ id: 'capDuyet', label: labels.branch, kind: 'branch', values: branchValues(spec).map((v) => ({ id: v, name: v })) }] : []
  return [...branch, ...variablesOf(spec, catalog, labels).filter((v) => v.lookup)]
}
// The radio "Ai duyệt", which arrow keys pass over, so a choice alone never takes groups away. Marked restores the step's own
// column only when it has no groups to lose (a slip's way back); otherwise the person chooses, and the first column on offer is never
// written, since it would change who approves. Fixed while still choosing has written nothing, so nothing changes.
// `columns` is markedColumns. Answers the spec, the card's memory and whether a column is still to be chosen.
export function chooseWho(spec, i, who, memory, columns) {
  const a = spec.approvals[i]
  const remembered = rememberStep(a, memory)
  const answer = (next, choosing = false) => ({ spec: next, memory: remembered, choosing })
  if (who === 'fixed') return answer(a.groupFrom ? setFixedGroups(spec, i, [], remembered) : spec)
  if (a.groupFrom) return answer(spec)
  const back = !a.group?.length && columns.some((c) => c.id === remembered.groupFrom)
  return back ? answer(setMarkedColumn(spec, i, remembered.groupFrom, remembered)) : answer(spec, true)
}
// markedPattern goes by shape, so elsewhere an escalateIf of that shape may not be the form's: there a click must not remove it.
export const doneIsWritable = (spec, i) => i === spec.approvals.length - 2
// The way out of a hand-written escalateIf the schema refuses. Only then does the step offer it.
export const removeEscalateIf = (spec, i) => edit(spec, (s) => { delete s.approvals[i].escalateIf })
// What only the form knows about the pattern (the schema accepts these shapes); they count as errors like any other.
export function formErrors(spec) {
  return spec.approvals.flatMap((a, i) => {
    const pattern = markedPattern(a)
    if (!pattern) return []
    if (!spec.approvals[i + 1]?.group) return [{ step: 5, field: `approvals.${i}.groupFrom`, message: 'Cần một cấp duyệt cố định ngay sau cấp này: khi không tìm thấy, cấp này không có ai để giao việc' }]
    return pattern.done && i + 2 < spec.approvals.length ? [{ step: 5, field: `approvals.${i + 1}.name`, message: 'Cấp "Khi không tìm thấy" phải là cấp cuối cùng' }] : []
  })
}

export const setAiOn = (spec, on, remembered = null) => edit(spec, (s) => {
  if (on) s.ai ??= remembered ? clone(remembered) : { criteria: [], fields: [], context: [] }
  else delete s.ai
})
export const patchAi = (spec, patch) => edit(spec, (s) => { Object.assign(s.ai, patch) })
export const patchDocument = (spec, patch) => edit(spec, (s) => { Object.assign(s.document, patch) })
export const listToLines = (list) => (list ?? []).join('\n')
export const linesToList = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean)
export const aiFieldChoices = (spec) => spec.fields.filter((f) => f.id && f.type !== 'file')
export const hasRequiredFile = (spec) => spec.fields.some((f) => f.type === 'file' && f.required)
export const toggled = (list, id, on) => (on ? [...(list ?? []).filter((x) => x !== id), id] : (list ?? []).filter((x) => x !== id))

// The controls each step renders. An answer naming anything else shows in the alert at the top of its step, so an error is
// never counted on the stepper with nothing to read.
const PLACED = {
  1: /^(name|description|department|managers|starterGroups)$/,
  2: /^fields(\.\d+(\.(name|type|required|values)(\.\d+)?)?)?$/,
  3: /^lookups(\.\d+(\.(view|from|missingOk|column))?)?$/,
  4: /^rules(\.\d+(\.(reason|when)(\.\d+(\.\w+)?)?)?)?$/,
  5: /^(approvals(\.\d+(\.(name|group|groupFrom|decisions|onlyIf|escalateIf)(\.\w+)?)?)?|routing(\.default|\.cases(\.\d+(\.(value|reason|when)(\.\d+(\.\w+)?)?)?)?)?)$/,
  6: /^(ai(\.(criteria|normal|fields|context|attachment))?|document(\.(template|stepName))?)$/,
}
const pathOf = (e) => String(e.field ?? '').replace(/\[(\d+)\]/g, '.$1')
export const errorsOfStep = (errors, step) => errors.filter((e) => (PLACED[e.step] ? e.step : 1) === step)
export const countErrors = (errors, step) => errorsOfStep(errors, step).length
export const errorAt = (errors, path) => errors.filter((e) => pathOf(e) === path).map((e) => e.message).join('; ')
export const errorsUnder = (errors, prefix) => errors.filter((e) => pathOf(e).startsWith(`${prefix}.`)).map((e) => e.message)
export const unplacedErrors = (errors, step) => errorsOfStep(errors, step).filter((e) => !PLACED[step].test(pathOf(e)))
// PLACED says a path has a home on the step, not that the card's current branch renders it. These go in the card's foot: on a step
// with a column, the group it has no control for and the conditions it shows read-only; on a fixed step, a column it has no
// control for and an escalateIf it shows read-only; on a source, the not-found and column errors, which name no control of their own. `list` is 'approvals' or 'lookups'.
const FOOT_OF_STEP = { column: /^(\.group(\.\w+)?|\.onlyIf(\.\w+)?|\.escalateIf(\.\w+)?)?$/, fixed: /^(\.groupFrom(\.\w+)?|\.escalateIf(\.\w+)?)?$/ }
const FOOT_OF_SOURCE = /^(\.missingOk|\.column)?$/
export function cardFootErrors(errors, spec, list, i) {
  const foot = list === 'lookups' ? FOOT_OF_SOURCE : spec.approvals[i].groupFrom ? FOOT_OF_STEP.column : FOOT_OF_STEP.fixed
  const prefix = `${list}.${i}`
  return errors.filter((e) => {
    const path = pathOf(e)
    return (path === prefix || path.startsWith(`${prefix}.`)) && foot.test(path.slice(prefix.length))
  }).map((e) => e.message)
}
export function mergeErrors(...lists) {
  const seen = new Set()
  return lists.flat().filter((e) => {
    const id = `${e.step}|${e.field}|${e.message}`
    return !seen.has(id) && seen.add(id)
  })
}
// §6.2: yours or other is an error only while creating; an opened process is "yours" by definition.
export const keyStatusErrors = ({ creating, keyStatus, message }) => (creating && ['yours', 'other'].includes(keyStatus) ? [{ step: 1, field: 'name', message }] : [])
