// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Everything the graph is built from (spec B3), read as the service: department views through the gateway, accounts and
// roles from Keycloak, deployed processes and the requests of expense processes from Flowable, issued papers from the
// ledger, and the links department heads confirmed (spec 2). A source that cannot be read fails the whole read, so a sync never closes the part of the graph it could not see.
import { parseXml, dataObjects, parseLookups, byTag, NS } from '../workflow/bpmn.ts'
import { fixedReviewGroups } from '../insights/watch.ts'
import { expenseConfig } from './expense.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { dmnXml } from './dmn-cache.ts'

const enc = encodeURIComponent
// shortcut: one page of 1000 per Keycloak list and process-definition list, warned when exceeded; page with start/first past that size.
// The requests and open tasks of expense processes are read in full (budget usage counts every one).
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
  const [units, staff, budgets, history, registry, links, sources, labels, defs, accounts, realmRoles, quyChe, quyCheDieu, quyCheLienKet] = await Promise.all([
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
    // Internal regulations (spec 4): clause bodies stay out, the graph needs titles and refs.
    data('quy_che?select=ma,ten,phien_ban&order=ma'),
    data('quy_che_dieu?select=ma,phien_ban,ref,thu_tu,tieu_de&order=ma,phien_ban,thu_tu'),
    data('quy_che_lien_ket?select=ma,ref,loai,quy_trinh,dich,trang_thai&order=ma,ref,loai,quy_trinh,dich'),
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
  const recordRows = await Promise.all(registry.map((e) => data(`${e.view}?select=*`).catch((err) => {
    // All or nothing: skipping the view would close its nodes. The error names it for the map.
    throw Object.assign(new Error(`Không đọc được nguồn "${e.view}": ${err.detail ?? err.message}`), { cause: err })
  })))
  const records = Object.fromEntries(registry.map((e, i) => [e.view, recordRows[i]]))

  const processes = (await Promise.all(defs.data.filter((d) => !isSystemProcess(d.key)).map(async (d) => {
    // A fetch that fails fails the read; only a BPMN that cannot be read is skipped, else one broken definition blocks every sync.
    const xml = await gw(svc, `/workflow/repository/process-definitions/${enc(d.id)}/resourcedata`, { raw: true })
    try {
      return processOf(d, xml)
    } catch (e) {
      // As the catalog does: one unreadable BPMN is left out, the others are kept.
      log?.warn({ err: e, process: d.id }, 'ekg: process definition unreadable, left out of the graph')
      return null
    }
  }))).filter(Boolean)

  // The decision tables of processes that a confirmed regulation link points into, to know which rows still exist (spec 4, C4).
  // A pinned key names one deployment, so each is read once (dmn-cache); a failed read fails the whole read.
  const withRules = new Set(quyCheLienKet.filter((l) => l.trang_thai === 'dong-y' && l.loai === 'luat').map((l) => l.quy_trinh))
  const quyCheDmns = Object.fromEntries(await Promise.all(processes.filter((p) => withRules.has(p.key)).map(async (p) =>
    [p.key, (await Promise.all(p.rules.map((k) => dmnXml(gw, svc, k)))).filter(Boolean)])))

  // Every page of a Flowable query; a row that a new one pushed across a page boundary is kept once.
  // shortcut: an open task completed between two page reads pulls the next page up by one and can skip a task (only above 1000 open tasks of one process), page by a stable key (e.g. createTime asc) if that size is reached.
  const all = async (path, body) => {
    const rows = []
    for (let total = 1; rows.length < total;) {
      const page = await gw(svc, path, { method: 'POST', body: { ...body, start: rows.length, size: PAGE } })
      rows.push(...page.data)
      total = page.data.length ? page.total ?? 0 : 0
    }
    return [...new Map(rows.map((r) => [r.id, r])).values()]
  }

  // Requests only of expense processes (spec decision 6): all of them, with variables, and the step each one waits at.
  const expense = processes.filter((p) => expenseConfig(p.objects)).map((p) => p.key)
  const perProcess = await Promise.all(expense.map(async (key) => {
    const [instances, open] = await Promise.all([
      all('/workflow/query/historic-process-instances', { processDefinitionKey: key, includeProcessVariables: true, sort: 'startTime', order: 'desc' }),
      all('/workflow/query/tasks', { processDefinitionKey: key }),
    ])
    return { instances, openTasks: open.map((t) => ({ processInstanceId: t.processInstanceId, taskDefinitionKey: t.taskDefinitionKey })) }
  }))
  const [documents, events] = expense.length
    ? await Promise.all([
      data(`documents?select=id,process_instance_id,issued_at,template&process_key=in.(${expense.join(',')})`),
      data('document_events?select=document_id&kind=eq.thu-hoi'),
    ])
    : [[], []]

  return {
    units, staff, budgets, history, registry, links, records, sources, quyChe, quyCheDieu, quyCheLienKet, quyCheDmns,
    roles: roleNames.map((ma) => ({ ma, ten: label.get(ma) ?? ma })),
    users, processes,
    instances: perProcess.flatMap((x) => x.instances),
    openTasks: perProcess.flatMap((x) => x.openTasks),
    documents, revoked: events.map((e) => e.document_id),
  }
}
