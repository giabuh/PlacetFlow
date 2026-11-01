// SPDX-License-Identifier: Apache-2.0
// "Chạy thử" (spec §7.6). The variables and the steps are pure. Nothing here reads a row: the route decides what may be
// read, because a rule such as sv_disciplined == true would otherwise reveal any person's record to any administrator.
import { randomBytes } from 'node:crypto'
import { NS, parseXml, serializeXml, byTag } from './definition.js'
import { onlyRoot, upload } from './deploy.js'
import { executeDecision } from './rules.js'
import { DEFAULTS, typed } from './lookup.js'
import { validateDraftDmn } from './validate.js'
import { HttpError } from './forms.js'

const enc = encodeURIComponent
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/
const DRAFT_FILE = /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet)\.dmn$/
const STALE_MS = 10 * 60 * 1000
const ROLE_OF = { 'dieu-kien': 'dieuKien', 'cap-duyet': 'capDuyet' }

function typedField(f, value, errors) {
  const at = `values.${f.id}`
  if (value === undefined || value === null || value === '') { errors.push({ field: at, message: `Hãy nhập ${f.name}` }); return null }
  if (f.type === 'long') {
    if (typeof value === 'object' || !NUMBER_TEXT.test(String(value))) { errors.push({ field: at, message: `${f.name} phải là số` }); return null }
    return typed(f.id, value, 'number')
  }
  if (typeof value === 'object') { errors.push({ field: at, message: `${f.name} không hợp lệ` }); return null }
  if (f.type === 'enum' && !f.values.some((v) => v.id === String(value))) { errors.push({ field: at, message: `${f.name} không có lựa chọn này` }); return null }
  return typed(f.id, value, 'text')
}

// Every input a table may read is sent, typed: a missing DMN variable gives no match rather than an error, which would
// read as a false pass. `looked` is flat by variable (cb_found, cb_ho_ten). `rows[name]` is a row the route read (null when
// it read and found none) and wins over `looked`. `defaults` lists the columns of a found row that took the kind's default.
export function tryVariables(spec, sources, { values, looked, username, rows = {} }) {
  const errors = []
  const variables = [{ name: 'initiator', type: 'string', value: username }]
  for (const f of spec.fields) {
    if (!f.required || f.type === 'file') continue
    const v = typedField(f, values?.[f.id], errors)
    if (v) variables.push(v)
  }
  const defaults = []
  for (const l of spec.lookups) {
    const read = Object.hasOwn(rows, l.name)
    const asked = looked?.[`${l.name}_found`]
    if (!read && typeof asked !== 'boolean') { errors.push({ field: `looked.${l.name}_found`, message: `Hãy chọn tìm thấy hay không tìm thấy ở nguồn ${l.name}` }); continue }
    const found = read ? Boolean(rows[l.name]) : asked
    variables.push({ name: `${l.name}_found`, type: 'boolean', value: found })
    for (const [col, { kieu }] of Object.entries(sources[l.view].cot)) {
      const raw = !found ? undefined : read ? rows[l.name][col] : looked?.[`${l.name}_${col}`]
      const usable = raw !== undefined && raw !== null && raw !== '' && (kieu !== 'number' || NUMBER_TEXT.test(String(raw))) && (kieu !== 'boolean' || raw === true || raw === false || raw === 'true' || raw === 'false')
      if (found && !usable) defaults.push(`${l.name}_${col}`)
      variables.push(typed(`${l.name}_${col}`, usable ? raw : DEFAULTS[kieu], kieu))
    }
  }
  return { variables, defaults, errors }
}

const stepOf = (a, vars) => ({ id: a.id, name: a.name, group: a.groupFrom ? String(vars[a.groupFrom] ?? '') : a.group.join(', ') })

// The approval steps a request would pass, by the same reading the generated gateways do. Not planSteps: that one walks
// the graph without evaluating gateways. It assumes the data does not change at a recheck, and the screen says so.
export function trySteps(spec, vars) {
  const matches = (c) => vars[c.var] === c.value
  const steps = []
  for (const a of spec.approvals) {
    if (a.onlyIf && !matches(a.onlyIf)) continue
    steps.push(stepOf(a, vars))
    if (a.escalateIf && !matches(a.escalateIf)) break
  }
  return [...steps, { id: 'issue', name: spec.document.stepName ?? 'Cấp văn bản', group: '' }]
}

// The draft table is deployed alone, under a random key, so two administrators never share one; it loses the comment
// before its root, which makes Flowable pick the wrong DMN schema (deploy.js).
function draftXml(xml, key) {
  const doc = onlyRoot(parseXml(xml))
  byTag(doc, NS.dmn, 'decision')[0].setAttribute('id', key)
  return serializeXml(doc)
}

// Deploys each table of `dmns`, executes it with every input and deletes it, always. Returns the result rows by role.
export async function runDrafts(gw, svc, dmns, context, variables, log) {
  const suffix = randomBytes(16).toString('hex')
  const deployed = []
  const results = {}
  try {
    for (const [part, xml] of Object.entries(dmns)) {
      const key = `nhap_${suffix}_${ROLE_OF[part]}`
      const draft = draftXml(xml, key)
      validateDraftDmn(draft, context)
      const dep = await gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(`${key}.dmn`, draft) })
      deployed.push(dep.id)
      results[ROLE_OF[part]] = await executeDecision(gw, svc, key, variables)
    }
    return results
  } catch (e) {
    // A deleted draft answers 400 from Flowable, which gw reports as a platform failure.
    if (/No decision found/.test(String(e.detail ?? ''))) throw new HttpError(409, 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
    throw e
  } finally {
    for (const id of deployed) {
      await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(id)}`, { method: 'DELETE' })
        .catch((err) => log.warn({ err, detail: err.detail, id }, 'draft table left behind, startup cleanup removes it'))
    }
  }
}

// A crash can leave a draft behind. "_" is a wildcard in nameLike, so the exact name is checked here again, and a young
// draft is left alone: it may belong to a try that is running right now.
export async function cleanupDrafts(gw, svc, log, now = Date.now()) {
  const found = await gw(svc, '/workflow-dmn/dmn-repository/deployments?nameLike=nhap%25&size=1000')
  for (const d of found.data ?? []) {
    if (!DRAFT_FILE.test(String(d.name)) || !(now - Date.parse(d.deploymentTime) > STALE_MS)) continue
    try {
      await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(d.id)}`, { method: 'DELETE' })
      log.info({ name: d.name }, 'stale draft table deleted')
    } catch (err) {
      // One that cannot be deleted must not keep the others; the next start tries it again.
      log.warn({ err, detail: err.detail, id: d.id }, 'stale draft table not deleted')
    }
  }
}
