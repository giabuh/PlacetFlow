// SPDX-License-Identifier: Apache-2.0
// Everything the graph is built from (spec B3), read as the service: department views through the gateway, accounts and
// roles from Keycloak, deployed processes and the requests of expense processes from Flowable, issued papers from the
// ledger, and the links department heads confirmed (spec 2). A source that cannot be read fails the whole read, so a sync never closes the part of the graph it could not see.
import { parseXml, dataObjects, parseLookups, byTag, NS } from '../workflow/bpmn.js'
import { fixedReviewGroups } from '../insights/watch.js'
import { expenseConfig } from './expense.js'
import { isSystemProcess } from '../workflow/system.js'

const enc = encodeURIComponent
// shortcut: one page of 1000 per Flowable and Keycloak list, warned when exceeded; page with start/first past that size.
const PAGE = 1000
const BUILT_IN = /^(default-roles-.*|offline_access|uma_authorization)$/
const VIEW = /^[a-z][a-z0-9_]*$/
const uniq = (xs) => [...new Set(xs)]

async function keycloak(idp, path) {
  const res = await idp(path)
  if (res.status !== 200) throw new Error(`Keycloak GET ${path} -> ${res.status}`)
  return res.body
}

// A deployed process as the graph sees it. A group taken from data (${...}) is not a step's fixed reviewer.
export function processOf(def, xml) {
  const doc = parseXml(xml)
  const objects = dataObjects(doc)
  const steps = byTag(doc, NS.bpmn, 'userTask').map((t) => ({
    id: t.getAttribute('id'),
    name: t.getAttribute('name') || t.getAttribute('id'),
    groups: (t.getAttributeNS(NS.flowable, 'candidateGroups') || '').split(',').map((g) => g.trim()).filter((g) => /^[a-z0-9-]+$/.test(g)),
    review: byTag(t, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'decision'),
  }))
  const rules = byTag(doc, NS.flowable, 'field').filter((f) => f.getAttribute('name') === 'decisionTableReferenceKey').map((f) => f.textContent.trim())
  let lookups = []
  // A malformed lookup declaration is the canvas check's to report; the graph just does not link that source.
  try { lookups = parseLookups(objects).map((l) => l.view) } catch { lookups = [] }
  return { id: def.id, key: def.key, name: def.name || def.key, version: def.version, objects, steps,
    rules: uniq(rules.filter(Boolean)), lookups: uniq(lookups), reviewGroups: uniq(fixedReviewGroups(doc)) }
}

export async function readSources({ gw, svc, idp, log }) {
  const data = (path) => gw(svc, `/data/${path}`)
  const [units, staff, budgets, history, registry, links, sources, labels, defs, accounts, realmRoles] = await Promise.all([
    data('ns_don_vi?select=ma_dv,ten,nhom_truong'),
    data('ns_can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu'),
    data('tc_dinh_muc?select=don_vi,nam,han_muc,nguong_truong_phong'),
    data('tc_so_chi_cu?select=*&order=ma'),
    // Only active sources: a pending registration waits for its head's approval (spec 2, C2).
    data('ekg_nguon?select=*&trang_thai=eq.hoat-dong&order=view'),
    data('ekg_lien_ket?select=view,record_id,vendor_key,trang_thai,nguoi&order=view,record_id,vendor_key'),
    data('nguon_du_lieu?select=view,nhan,phong_ban'),
    data('vai_tro?select=ma,ten'),
    gw(svc, `/workflow/repository/process-definitions?latest=true&size=${PAGE}`),
    keycloak(idp, `/users?first=0&max=${PAGE}&briefRepresentation=true`),
    keycloak(idp, '/roles'),
  ])
  const warnIfFull = (count, what) => { if (count >= PAGE) log?.warn({ count, what }, 'ekg: more than one page; the rest is not in the graph') }
  warnIfFull(accounts.length, 'accounts')
  warnIfFull(defs.total ?? defs.data.length, 'processes')

  // Roles hold the groups (BPMN candidate groups are realm role names): one call per role, not one per account.
  const roleNames = realmRoles.map((r) => r.name).filter((n) => !BUILT_IN.test(n)).sort()
  const holders = await Promise.all(roleNames.map((n) => keycloak(idp, `/roles/${enc(n)}/users?first=0&max=${PAGE}`)))
  const rolesOf = new Map()
  roleNames.forEach((n, i) => {
    warnIfFull(holders[i].length, `holders of ${n}`)
    for (const u of holders[i]) rolesOf.set(u.username, [...(rolesOf.get(u.username) ?? []), n])
  })
  const label = new Map(labels.map((r) => [r.ma, r.ten]))
  const users = accounts.filter((u) => !u.username.startsWith('service-account-')).map((u) => ({ username: u.username,
    firstName: u.firstName ?? '', lastName: u.lastName ?? '', email: u.email ?? '', roles: rolesOf.get(u.username) ?? [] }))

  for (const e of registry) if (!VIEW.test(e.view)) throw new Error(`ekg_nguon: "${e.view}" is not a view name`)
  const recordRows = await Promise.all(registry.map((e) => data(`${e.view}?select=*`)))
  const records = Object.fromEntries(registry.map((e, i) => [e.view, recordRows[i]]))

  const processes = (await Promise.all(defs.data.filter((d) => !isSystemProcess(d.key)).map(async (d) => {
    try {
      return processOf(d, await gw(svc, `/workflow/repository/process-definitions/${enc(d.id)}/resourcedata`, { raw: true }))
    } catch (e) {
      // As the catalog does: one unreadable BPMN is left out, the others are kept.
      log?.warn({ err: e, process: d.id }, 'ekg: process definition unreadable, left out of the graph')
      return null
    }
  }))).filter(Boolean)

  // Requests only of expense processes (spec decision 6): the newest page, with variables, and the step each one waits at.
  const expense = processes.filter((p) => expenseConfig(p.objects)).map((p) => p.key)
  const perProcess = await Promise.all(expense.map(async (key) => {
    const [hist, open] = await Promise.all([
      gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processDefinitionKey: key, includeProcessVariables: true, size: PAGE, sort: 'startTime', order: 'desc' } }),
      gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, size: PAGE } }),
    ])
    warnIfFull(Math.max(hist.total ?? 0, open.total ?? 0), `requests of ${key}`)
    return { instances: hist.data, openTasks: open.data.map((t) => ({ processInstanceId: t.processInstanceId, taskDefinitionKey: t.taskDefinitionKey })) }
  }))
  const [documents, events] = expense.length
    ? await Promise.all([
      data(`documents?select=id,process_instance_id,issued_at,template&process_key=in.(${expense.join(',')})`),
      data('document_events?select=document_id&kind=eq.thu-hoi'),
    ])
    : [[], []]

  return {
    units, staff, budgets, history, registry, links, records, sources,
    roles: roleNames.map((ma) => ({ ma, ten: label.get(ma) ?? ma })),
    users, processes,
    instances: perProcess.flatMap((x) => x.instances),
    openTasks: perProcess.flatMap((x) => x.openTasks),
    documents, revoked: events.map((e) => e.document_id),
  }
}
