// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// "lookup" step: reads department data through the registered api views a BPMN names. Every registered column is
// always set, with a typed default when there is no row: Flowable DMN fails on a variable it has never seen.
import { HttpError } from '../errors.ts'
import { parseLookups } from '../workflow/bpmn.ts'
import { gw, bffToken } from '../infra/platform.ts'

export const DEFAULTS = { text: '', number: 0, boolean: false }

export function typed(name, value, kind) {
  if (kind === 'boolean') return { name, type: 'boolean', value: value === true || value === 'true' }
  if (kind === 'number') {
    const n = Number(value)
    // NaN/Infinity have no DMN meaning: they become the number default, 0 (a long).
    if (!Number.isFinite(n)) return { name, type: 'long', value: 0 }
    return { name, type: Number.isSafeInteger(n) ? 'long' : 'double', value: n }
  }
  return { name, type: 'string', value: String(value) }
}

const MAX_KEY = 200

// A key that cannot match its column is "not found" without a query: PostgREST answers a non-numeric key on a
// number column with 400, a very long key overflows the gateway's URI limit (502), and encodeURIComponent throws on text
// that is not well-formed (a lone surrogate, which JSON can carry).
function canMatch(key, kind) {
  const s = String(key)
  if (s.length > MAX_KEY || !s.isWellFormed()) return false
  // Registered number columns are whole counts and VND amounts; Postgres rejects "1.5", "1e3" and " " for them.
  if (kind === 'number') return typeof key === 'number' ? Number.isSafeInteger(key) : /^-?\d{1,15}$/.test(s)
  if (kind === 'boolean') return s === 'true' || s === 'false'
  return true
}

export const loadSources = async (gw, svc) => Object.fromEntries((await gw(svc, '/data/nguon_du_lieu')).map((s) => [s.view, s]))

// One row of a registered source by key, or undefined. limit=2: a key column that is not unique must fail, not route on
// an arbitrary row. The /try route reads through this too, so it can never query what the lookup step would not.
// When mh_ncc_mst misses while an active external Mua hàng supplier source failed its refresh, a stale snapshot cannot
// prove the tax code is unregistered: report the source error instead of setting ncc_found = false.
export async function readLookupRow(gw, svc, l, source, key) {
  const skip = key === undefined || key === null || key === '' || !canMatch(key, source.cot[l.column].kieu)
  const rows = skip ? [] : await gw(svc, `/data/${l.view}?${l.column}=eq.${encodeURIComponent(String(key))}&limit=2`)
  if (rows.length > 1) throw new Error(`lookup ${l.name}: ${l.view}.${l.column} matched more than one row`)
  if (!skip && rows.length === 0 && l.view === 'mh_ncc_mst') {
    const bad = await gw(svc, '/data/rpc/mh_ncc_mst_loi', { method: 'POST', body: {} })
    if (bad?.loi) {
      throw new HttpError(503, `Nguồn "${bad.nhan}" làm mới thất bại (${bad.loi}); chưa thể kết luận mã số thuế chưa đăng ký`)
    }
  }
  return rows[0]
}

export async function runLookups(gw, svc, vars, sources) {
  const values = { ...vars }
  const out = []
  for (const l of parseLookups(vars)) {
    // Own properties only: a view or column named "constructor" must not resolve through the prototype.
    const source = Object.hasOwn(sources, l.view) ? sources[l.view] : undefined
    if (!source?.cot || !Object.hasOwn(source.cot, l.column)) throw new Error(`lookup ${l.name}: ${l.view}.${l.column} is not a registered source`)
    for (const [col, { kieu }] of Object.entries(source.cot)) {
      if (!Object.hasOwn(DEFAULTS, kieu)) throw new Error(`lookup ${l.name}: ${l.view}.${col} has unknown kind ${kieu}`)
    }
    const row = await readLookupRow(gw, svc, l, source, values[l.from])
    const found = { name: `${l.name}_found`, type: 'boolean', value: Boolean(row) }
    const columns = Object.entries(source.cot).map(([col, { kieu }]) => {
      const value = row && Object.hasOwn(row, col) ? row[col] : undefined
      return typed(`${l.name}_${col}`, value ?? DEFAULTS[kieu], kieu)
    })
    for (const v of [found, ...columns]) { out.push(v); values[v.name] = v.value }
  }
  return out
}

export function lookupHandler(log, deps = { gw, bffToken }) {
  return async (job, vars) => {
    const svc = await deps.bffToken()
    const out = await runLookups(deps.gw, svc, vars, await loadSources(deps.gw, svc))
    log.info({ job: job.id, variables: out.length }, 'lookup done')
    return out
  }
}
