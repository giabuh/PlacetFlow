// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Import-time unresolved references added to a loaded canvas graph, and the remap that resolves them (spec §5.9).
import { GROUP, VIEW_OR_COLUMN, CONTROL } from '../builder/spec.ts'
import { ADMIN_ROLE } from '../workflow/ownership.ts'
import { HttpError } from '../errors.ts'

const BAD_ENTRY = 'Mục cần thay không có trong gói đã nạp'
const BAD_VALUE = 'Giá trị thay không hợp lệ'
const GRAMMAR = { group: GROUP, managers: GROUP, source: VIEW_OR_COLUMN, column: VIEW_OR_COLUMN, template: /^[a-z0-9-]+$/ }
const HUMAN_GROUPS = new Set(['approval', 'approvalTask', 'staff'])
const KIND = (kieu) => (kieu === 'number' || kieu === 'boolean' ? kieu : 'string')

export function importUnresolved(graph, { roles, callerRoles, keyStatus, sources }) {
  const g = structuredClone(graph)
  if (g.viewOnly != null) return g
  const list = g.imports?.unresolved ?? []
  let next = Math.max(0, ...list.map((u) => Number(/^u(\d+)$/.exec(u.id)?.[1] ?? 0))) + 1
  const add = (kind, value, lookup, use) => {
    let u = list.find((x) => x.kind === kind && x.value === value && x.lookup === lookup)
    if (!u) list.push(u = { id: `u${next++}`, kind, value, lookup, uses: [], mappedTo: null })
    if (!u.uses.some((x) => x.node === use.node && x.path === use.path)) u.uses.push(use)
  }
  const { process: p } = g

  if (roles !== null) {
    const known = new Set(roles)
    const scan = (codes, node, path) => { for (const c of codes ?? []) if (!known.has(c)) add('group', c, null, { node, path }) }
    scan(p.starters, null, 'process.starters')
    scan(p.managers, null, 'process.managers')
    for (const n of g.nodes) if (HUMAN_GROUPS.has(n.kind)) scan(n.props.groups, n.id, 'props.groups')
    for (const t of g.tables) t.outputs.forEach((o, i) => scan((o.values ?? []).filter((v) => v.from === 'group').map((v) => v.code), null, `tables[${t.key}].outputs[${i}].values`))
  }

  for (const t of g.tables) {
    for (const input of t.inputs) {
      for (const l of g.lookups) {
        const c = input.var.startsWith(`${l.name}_`) ? input.var.slice(l.name.length + 1) : null
        const cots = sources?.[l.view]?.cot
        const col = c && cots && Object.hasOwn(cots, c) && cots[c]
        if (!col) continue
        if (KIND(col.kieu) !== input.type) add('column', c, l.name, { node: null, path: `tables[${t.key}].inputs` })
        break
      }
    }
  }

  if (keyStatus === 'other') add('key', p.key, null, { node: null, path: 'process.key' })

  const m = p.managers
  if (m.length === 0 || m.includes(ADMIN_ROLE) || (keyStatus === 'new' && !m.some((c) => callerRoles.includes(c)))) {
    add('managers', m.join(', '), null, { node: null, path: 'process.managers' })
  }

  if (list.length) g.imports = { unresolved: list }
  return g
}

const plain = (o) => o !== null && typeof o === 'object' && !Array.isArray(o) && [Object.prototype, null].includes(Object.getPrototypeOf(o))

function checkMapping(graph, mapping) {
  const list = graph.imports?.unresolved ?? []
  const keys = plain(mapping) ? Object.keys(mapping) : null
  if (!keys || !list.length || keys.length > 100 || keys.some((k) => !list.some((u) => u.id === k))) throw new HttpError(400, BAD_ENTRY)
  const slot = /^lookups\[(\d+)\]\.(view|column)$/
  for (const k of keys) {
    const { kind, uses } = list.find((u) => u.id === k)
    const to = mapping[k]
    // A use path is browser input: refuse a lookup index the graph does not have.
    if (uses.some((use) => { const i = slot.exec(use.path)?.[1]; return i !== undefined && !graph.lookups[i] })) throw new HttpError(400, BAD_ENTRY)
    const ok = typeof to === 'string' && to.length >= 1 && to.length <= 200 && to === to.normalize('NFC') && to.isWellFormed()
      && !CONTROL.test(to) && !to.includes('${') && !to.includes('#{') && (GRAMMAR[kind]?.test(to) ?? true)
    if (!ok) throw new HttpError(400, BAD_VALUE)
  }
  // Only duplicates the remap itself creates are refused.
  const rename = renamesOf(list, mapping)
  for (const t of graph.tables) {
    const final = t.inputs.map((i) => rename.get(i.var) ?? i.var)
    if (t.inputs.some((i, k) => rename.has(i.var) && final[k] !== i.var && final.filter((v) => v === final[k]).length > 1)) throw new HttpError(400, BAD_VALUE)
  }
}

// Variable renames of the mapped column entries, all applied at once from the original names.
const renamesOf = (list, mapping) => new Map(list.filter((u) => u.kind === 'column' && Object.hasOwn(mapping, u.id)).map((u) => [`${u.lookup}_${u.value}`, `${u.lookup}_${mapping[u.id]}`]))

const swap = (arr, from, to) => [...new Set(arr.map((c) => (c === from ? to : c)))]

export function remapGraph(graph, mapping) {
  checkMapping(graph, mapping)
  const g = structuredClone(graph)
  const done = new Set(Object.keys(mapping))
  for (const u of g.imports.unresolved) {
    if (!done.has(u.id)) continue
    const from = u.value, to = mapping[u.id]
    if (u.kind === 'group') {
      for (const use of u.uses) {
        const tv = /^tables\[(.+)\]\.outputs\[(\d+)\]\.values$/.exec(use.path)
        if (tv) { remapValueGroup(g, g.tables.find((t) => t.key === tv[1]), Number(tv[2]), from, to); continue }
        const holder = use.node === null ? g.process : g.nodes.find((n) => n.id === use.node)?.props
        const field = use.path.split('.').pop()
        if (Array.isArray(holder?.[field])) holder[field] = swap(holder[field], from, to)
      }
    } else if (u.kind === 'source') {
      for (const use of u.uses) { const i = /^lookups\[(\d+)\]\.view$/.exec(use.path)?.[1]; if (i !== undefined) g.lookups[i].view = to }
      // A write block naming the source (Liên thông, luồng ghi) follows it too.
      for (const use of u.uses) {
        const n = use.path === 'props.view' ? g.nodes.find((x) => x.id === use.node && x.kind === 'write') : null
        if (n?.props.view === from) n.props.view = to
      }
    } else if (u.kind === 'column') {
      for (const use of u.uses) {
        const i = /^lookups\[(\d+)\]\.column$/.exec(use.path)?.[1]
        if (i !== undefined && g.lookups[i].column === from) g.lookups[i].column = to
      }
    } else if (u.kind === 'template') {
      if (g.document) g.document.template = to
    } else if (u.kind === 'key') {
      g.process.name = to
      g.process.keySource = 'name'
    } else if (u.kind === 'managers') {
      g.process.managers = [to]
    }
  }
  renameVars(g, renamesOf(g.imports.unresolved, mapping))
  const left = g.imports.unresolved.filter((u) => !done.has(u.id))
  g.imports = left.length ? { unresolved: left } : null
  return g
}

// A value-group code swapped for another: its cells follow, and a code the list already has (any kind of value) is not listed twice;
// then branch conditions and other tables' input cells that tested the old code test the kept one.
function remapValueGroup(g, t, i, from, to) {
  const o = t?.outputs[i]
  if (!Array.isArray(o?.values)) return
  const has = o.values.some((v) => v.from !== 'data' && v.code === to)
  o.values = o.values.flatMap((v) => (v.from === 'group' && v.code === from ? (has ? [] : [{ ...v, code: to }]) : [v]))
  for (const r of t.rows) if (r.out[i] === `"${from}"`) r.out[i] = `"${to}"`
  for (const n of g.nodes) {
    if (n.kind !== 'branch') continue
    for (const row of n.props.rows) for (const c of row.when) if (c.var === o.name && (c.op === '==' || c.op === '!=') && c.value === from) c.value = to
  }
  for (const x of g.tables) {
    if (x.role === 'branch') continue
    x.inputs.forEach((inp, col) => {
      if (inp.var !== o.name) return
      for (const r of x.rows) for (const op of ['==', '!=']) if (r.cells[col] === `${op} "${from}"`) r.cells[col] = `${op} "${to}"`
    })
  }
}

function renameVars(g, rename) {
  const re = (v) => rename.get(v) ?? v
  for (const l of g.lookups) l.from = re(l.from)
  for (const t of g.tables) for (const i of t.inputs) i.var = re(i.var)
  for (const n of g.nodes) {
    if (n.props.groupFrom != null) n.props.groupFrom = re(n.props.groupFrom)
    for (const r of n.kind === 'branch' ? n.props.rows : []) for (const c of r.when) { c.var = re(c.var); if ('ref' in c) c.ref = re(c.ref) }
  }
  if (g.screening) { g.screening.fields = g.screening.fields.map(re); g.screening.context = g.screening.context.map(re) }
  const led = g.document?.ledger
  if (led) { led.amount = re(led.amount); led.unit = re(led.unit) }
}
