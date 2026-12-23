// SPDX-License-Identifier: Apache-2.0
// Source rows -> the graph the organization has now: nodes, edges and scope grants (spec B2-B4, B11). Pure and sorted, so the
// same sources give the same payload and api.ekg_sync writes nothing. An edge whose end is not a node (a budget for a unit HR
// does not have, a step whose group is no role) is dropped: the graph states only what both ends confirm.
import { KEY, CONTACT, BUDGET_READERS, processScope, unitScope, normalize } from './concepts.ts'
import { recordsOf, resolveVendors, resolveCategories, personIndex } from './resolve.ts'
import { expenseConfig, requestFacts } from './expense.ts'
import { candidatesOf, linkState } from './quy-che.ts'
import { vnDate } from './dates.ts'
import { day } from './format.ts'
import { outcomeOf, reviewed } from '../workflow/progress.ts'
import { keyOf } from '../workflow/system.ts'
import { parseTrail, varsOf } from '../requests/instances.ts'
import type {
  FlowableHistoricInstance,
  GraphEdge,
  GraphNode,
  IssuedDocumentRow,
  LinkCandidate,
  ProjectedGraph,
  RequestFacts,
  SourcesData,
} from './types.ts'

const IMPORTED: Record<string, string> = { duyet: 'approved', 'tu-choi': 'rejected', 'bo-sung': 'returned' }
const DECISION_LABEL: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const PIN = /__[0-9a-f]{32}$/
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

// Approved means the money is committed: an issued, unrevoked document when the process issues one, else an approved end.
function statusOf(h: FlowableHistoricInstance, vars: Record<string, unknown>, doc: IssuedDocumentRow | undefined, revoked: Set<string>): string {
  if (!h.endTime) return 'pending'
  const outcome = outcomeOf(h.endActivityId)
  if (outcome === 'rejected') return 'rejected'
  if (vars.documentTemplate) return doc && !revoked.has(doc.id) ? 'approved' : 'other'
  return outcome === 'approved' ? 'approved' : 'other'
}

export function project(rows: SourcesData & { orgName: string }): ProjectedGraph {
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, GraphEdge>()
  const grants = new Set<string>()
  const node = (key: string, kind: string, label: unknown, scope: string, props: Record<string, unknown>, source: { kind: string; ref?: string }, validFrom: string | null | undefined = null): string => {
    if (!nodes.has(key)) nodes.set(key, { key, kind, label: String(label ?? ''), scope, props, source, ...(validFrom && { valid_from: validFrom }) })
    return key
  }
  const edge = (src: string | null | undefined, dst: string | null | undefined, kind: string, props: Record<string, unknown> = {}, source: { kind: string; ref?: string } = { kind: 'derived' }): void => {
    const k = `${src}\n${dst}\n${kind}`
    if (src && dst && !edges.has(k)) edges.set(k, { src, dst, kind, props, source })
  }
  const grant = (scope: string, role: string | null | undefined): void => { if (scope !== 'restricted' && /^[a-z0-9-]+$/.test(role ?? '')) grants.add(`${scope}\n${role}`) }
  const view = (ref: string): { kind: string; ref: string } => ({ kind: 'view', ref })

  // The organization, its units, roles and people.
  const org = node(KEY.org(), 'Organization', rows.orgName, 'org', {}, { kind: 'derived' })
  const units = new Map(rows.units.map((u) => [u.ma_dv, u]))
  for (const u of rows.units) {
    node(KEY.unit(u.ma_dv), 'Unit', u.ten, 'org', { code: u.ma_dv, head: u.nhom_truong ?? null }, view('ns_don_vi'))
    edge(KEY.unit(u.ma_dv), org, 'subOrganizationOf')
  }
  for (const r of rows.roles) node(KEY.role(r.ma), 'Role', r.ten, 'org', { code: r.ma }, { kind: 'keycloak', ref: r.ma })
  const people = personIndex(rows.staff, rows.users)
  for (const p of people.persons) {
    node(p.key, 'Person', p.name, 'org', { id: p.id, username: p.username, unit: p.unit, position: p.position },
      p.id ? view('ns_can_bo') : { kind: 'keycloak', ref: p.username! })
    if (p.unit) edge(p.key, KEY.unit(p.unit), 'memberOf', { position: p.position })
  }
  for (const u of rows.users) for (const role of u.roles) edge(people.who(u.username), KEY.role(role), 'hasRole', {}, { kind: 'keycloak', ref: u.username })

  // Department sources and their records, resolved into entities by exact keys.
  const sources = new Map<string, { label: string; department: string; unit: string }>()
  for (const s of rows.sources) sources.set(s.view, { label: s.nhan, department: s.phong_ban, unit: '' })
  for (const e of rows.registry) sources.set(e.view, { label: e.nhan, department: e.phong_ban, unit: e.don_vi ?? '' })
  for (const [v, s] of [...sources].sort(([a], [b]) => cmp(a, b))) {
    node(KEY.source(v), 'DataSource', s.label, 'org', { view: v, department: s.department }, view('nguon_du_lieu'))
    if (s.unit) edge(KEY.source(v), KEY.unit(s.unit), 'ownedBy')
  }
  const records = rows.registry.flatMap((e) => recordsOf(e, rows.records[e.view] ?? []))
  const vendors = resolveVendors(records)
  const categories = resolveCategories(records)
  for (const x of [...vendors.entities, ...categories.entities]) node(x.key, x.kind, x.label, x.personal ? 'restricted' : 'org', x.props, { kind: 'derived' })
  for (const r of records) {
    // An asset keeps the facts the impact panel reads; the vendor name typed by hand stays out (a confirmed link is the edge).
    const props: Record<string, unknown> = r.kind === 'Asset'
      ? { view: r.view, id: r.id, name: r.values.name ?? null, purchasedAt: r.values.purchasedAt ?? null, expiresAt: r.values.expiresAt ?? null }
      : { view: r.view, id: r.id }
    node(r.key, 'Record', r.label, r.personal ? 'restricted' : 'org', props, view(r.view))
    edge(r.key, KEY.source(r.view), 'fromSource')
    const target = r.kind === 'Vendor' ? vendors.entityOf.get(r.key) : r.kind === 'Category' ? categories.entityOf.get(r.key)
      : r.kind === 'Person' ? people.match(r.values) : null
    if (target) edge(r.key, target.entity, 'sameAs', { via: target.via, confidence: 1 })
  }
  // Links a department head confirmed (spec 2, C4). A vendor that no longer exists leaves the link inert: its edge is dropped below.
  const recordOf = new Map(records.map((r) => [r.key, r]))
  for (const l of rows.links ?? []) {
    const r = l.trang_thai === 'dong-y' ? recordOf.get(KEY.record(l.view, l.record_id)) : null
    if (r?.kind === 'Asset') edge(r.key, l.vendor_key, 'suppliedBy', { confirmedBy: l.nguoi })
    else if (r?.kind === 'Vendor' && !vendors.entityOf.has(r.key)) edge(r.key, l.vendor_key, 'sameAs', { via: 'name', confirmedBy: l.nguoi })
  }
  // A vendor and a person's contact record with the same phone, email or bank account: two entities and a signal.
  const personRecords = records.filter((r) => r.kind === 'Person')
  for (const v of vendors.entities) {
    const mine = records.filter((r) => vendors.entityOf.get(r.key)?.entity === v.key)
    for (const p of personRecords) {
      const via = CONTACT.find((c) => p.values[c] && mine.some((r) => r.values[c] === p.values[c]))
      if (via) edge(v.key, p.key, 'sharesContact', { via, tail: p.values[via].slice(-3) })
    }
  }
  const vendorByTax = new Map(vendors.entities.flatMap((v) => v.props.taxCodes.map((t) => [t, v.key] as const)))
  const vendorOf = (taxCode: string | null | undefined): string | null => (taxCode ? vendorByTax.get(taxCode) ?? KEY.vendorTax(taxCode) : null)
  const categoryLabel = (code: string | null | undefined): string | null | undefined => categories.entities.find((c) => c.props.code === code)?.label ?? code

  // Budgets: the unit's head and the budget readers may read them.
  for (const b of rows.budgets) {
    const scope = unitScope(b.don_vi)
    const key = node(KEY.budget(b.don_vi, b.nam), 'Budget', `Ngân sách ${units.get(b.don_vi)?.ten ?? b.don_vi} ${b.nam}`, scope,
      { unit: b.don_vi, year: Number(b.nam), limit: Number(b.han_muc), headThreshold: Number(b.nguong_truong_phong) }, view('tc_dinh_muc'), `${b.nam}-01-01T00:00:00+07:00`)
    edge(key, KEY.unit(b.don_vi), 'ofUnit')
    grant(scope, units.get(b.don_vi)?.nhom_truong)
    for (const role of BUDGET_READERS) grant(scope, role)
  }

  // Processes: steps, review groups, rules and the sources they read; an expense process's requests are read by its fixed
  // review groups (a group named by a variable, such as the unit head, is resolved per request in spec 9).
  const expense = new Set<string>()
  for (const p of rows.processes) {
    const cfg = expenseConfig(p.objects)
    if (cfg) expense.add(p.key)
    const pk = node(KEY.process(p.key), 'Process', p.name, 'org', { key: p.key, version: p.version, expense: Boolean(cfg) }, { kind: 'flowable', ref: p.id })
    for (const s of p.steps) {
      const sk = node(KEY.step(p.key, s.id), 'Step', s.name, 'org', { process: p.key, id: s.id, review: s.review }, { kind: 'flowable', ref: p.id })
      edge(pk, sk, 'hasStep')
      for (const g of s.groups) edge(sk, KEY.role(g), 'reviewedBy')
    }
    for (const r of p.rules) edge(pk, node(KEY.rule(r), 'Rule', r, 'org', { key: r }, { kind: 'flowable', ref: p.id }), 'usesRule')
    for (const v of p.lookups) edge(pk, KEY.source(v), 'readsSource')
    if (cfg) for (const g of p.reviewGroups) grant(processScope(p.key), g)
  }

  // Internal regulations (spec 4): the latest version's clauses; a confirmed link counts only while its target exists now.
  // A luat link names the decision without its deploy pin and a row id; it points at the Rule node of that key in its own
  // process, and only while the row is still in that table's current DMN (state not 'mat'). A buoc link, while the step exists.
  const latest = new Map((rows.quyChe ?? []).map((q) => [q.ma, q.phien_ban]))
  for (const q of rows.quyChe ?? []) node(KEY.policy(q.ma), 'Policy', q.ten, 'org', { ma: q.ma, version: q.phien_ban }, view('quy_che'))
  for (const d of rows.quyCheDieu ?? []) {
    if (d.phien_ban !== latest.get(d.ma!)) continue
    const ck = node(KEY.clause(d.ma!, d.ref), 'Clause', d.tieu_de ? `${d.ref}. ${d.tieu_de}` : d.ref, 'org', { policy: d.ma, ref: d.ref, title: d.tieu_de, version: d.phien_ban }, view('quy_che_dieu'))
    edge(KEY.policy(d.ma!), ck, 'hasClause')
  }
  const procOf = new Map(rows.processes.map((p) => [p.key, p]))
  const candsOf = new Map<string, Map<string, LinkCandidate>>()
  const cands = (key: string): Map<string, LinkCandidate> => {
    if (!candsOf.has(key)) {
      const p = procOf.get(key)
      candsOf.set(key, new Map(p ? candidatesOf([{ key, name: p.name, steps: p.steps, dmns: (rows.quyCheDmns?.[key] ?? []).map((xml) => ({ xml })) }]).map((c) => [c.id, c]) : []))
    }
    return candsOf.get(key)!
  }
  const ruleRows = new Map<string, string[]>() // `${clause key}\n${rule key}` -> row ids
  for (const l of rows.quyCheLienKet ?? []) {
    if (l.trang_thai !== 'dong-y') continue
    const clause = KEY.clause(l.ma, l.ref)
    if (l.loai === 'buoc') { edge(clause, KEY.step(l.quy_trinh, l.dich), 'enforcedBy', {}, view('quy_che_lien_ket')); continue }
    const at = l.dich.lastIndexOf('#')
    const rule = procOf.get(l.quy_trinh)?.rules.find((r) => r.replace(PIN, '') === l.dich.slice(0, at))
    if (!rule || linkState(l, null, cands(l.quy_trinh).get(`luat:${l.quy_trinh}:${l.dich}`)) === 'mat') continue
    const k = `${clause}\n${KEY.rule(rule)}`
    ruleRows.set(k, [...(ruleRows.get(k) ?? []), l.dich.slice(at + 1)])
  }
  for (const [k, ids] of ruleRows) { const [clause, rule] = k.split('\n'); edge(clause, rule, 'enforcedBy', { rows: ids.sort() }, view('quy_che_lien_ket')) }

  // The old spending ledger: each row is a request and its decision, valid from its date.
  for (const h of rows.history) {
    const key = KEY.imported(h.ma)
    const process = h.quy_trinh || null
    const scope = processScope(process ?? 'so-chi-cu')
    const raw = String(h.nha_cung_cap ?? '').trim()
    const taxCode = /^[\d\s.-]+$/.test(raw) ? normalize('taxCode', raw) : ''
    const vendor = vendorOf(taxCode)
    const since = `${h.ngay}T00:00:00+07:00`
    const source = { kind: 'import', ref: `tc_so_chi_cu:${h.ma}` }
    node(key, 'Request', `${categoryLabel(h.loai_chi) || 'Khoản chi'} · ${day(h.ngay)}`, scope, {
      amount: Number(h.so_tien), unit: h.don_vi, year: Number(h.ngay.slice(0, 4)), submitter: h.nguoi_gui, process, category: h.loai_chi || null,
      vendor, vendorName: vendor ? null : raw || null, submittedAt: h.ngay, status: IMPORTED[h.ket_qua] ?? 'other', ...(h.ket_qua === 'duyet' && { reviewed: true }), sentBack: h.ket_qua === 'bo-sung',
      decidedAt: h.ngay, reasons: h.ly_do ? [h.ly_do] : [], title: '',
    }, source, since)
    edge(key, people.who(h.nguoi_gui), 'submittedBy')
    edge(key, KEY.budget(h.don_vi, Number(h.ngay.slice(0, 4))), 'chargedTo')
    edge(key, vendor, 'pays')
    if (h.loai_chi) edge(key, KEY.category(h.loai_chi), 'inCategory')
    if (process) edge(key, KEY.process(process), 'ofProcess')
    const d = node(KEY.decisionImported(h.ma), 'Decision', DECISION_LABEL[h.ket_qua] ?? h.ket_qua, scope,
      { decision: h.ket_qua, reason: h.ly_do || null, at: h.ngay }, source, since)
    edge(d, key, 'on')
    edge(d, people.who(h.nguoi_duyet), 'by')
  }

  // Live requests of expense processes, their decisions (the approval trail), open step and issued document.
  // A re-issued slip: the newest document of a process counts, not the revoked one it replaced.
  const docs = new Map([...rows.documents].sort((a, b) => String(a.issued_at).localeCompare(String(b.issued_at))).map((d) => [d.process_instance_id, d]))
  const revoked = new Set(rows.revoked)
  const openTask = new Map(rows.openTasks.map((t) => [t.processInstanceId, t]))
  for (const h of rows.instances) {
    const pk = h.processDefinitionKey ?? keyOf(h.processDefinitionId)
    if (!expense.has(pk!)) continue
    const vars = varsOf(h.variables) as Record<string, unknown>
    const facts = requestFacts({ pid: h.id, processKey: pk!, vars, startedAt: h.startTime }) as RequestFacts | null
    if (!facts) continue
    // Read rules: figures some step may not read stay for the budget sums only, and the title and the decisions stay out when
    // they may not be read. The title of the case is then its label.
    const cfg = expenseConfig(vars)!
    const hidden = [cfg.amount, cfg.unit, cfg.category, cfg.vendor].some((id) => id && !h.shown.canRead(id))
    const title = h.shown.canRead('title') ? facts.label : ''
    const trail = parseTrail(vars.approvalTrail) as Array<{ decision: string; comment?: string; at?: string; step?: string; by: string }>
    const doc = docs.get(h.id)
    const told = !hidden && h.shown.canRead('approvalTrail') ? trail : []
    const status = statusOf(h, vars, doc, revoked)
    const scope = hidden ? 'restricted' : processScope(pk!)
    const category = hidden ? null : facts.category, vendor = hidden ? null : vendorOf(facts.vendorTaxCode)
    const source = { kind: 'flowable', ref: h.id }
    node(facts.key, 'Request', h.shown.title(facts.label, h.id) || pk, scope, {
      amount: facts.amount, unit: facts.unit, year: facts.year, submitter: facts.submitter, process: pk, category, vendor, vendorName: null, submittedAt: facts.submittedAt, status, ...(status === 'approved' && { reviewed: reviewed(vars) }),
      sentBack: trail.some((d) => d.decision === 'bo-sung'),
      decidedAt: status === 'pending' ? null : (doc?.issued_at ?? trail.at(-1)?.at ?? h.endTime) ? vnDate(doc?.issued_at ?? trail.at(-1)?.at ?? h.endTime!) : null,
      reasons: told.filter((d) => d.decision !== 'duyet' && d.comment).map((d) => d.comment), title, ...(hidden && { hidden }),
    }, source, h.startTime)
    edge(facts.key, people.who(facts.submitter), 'submittedBy')
    edge(facts.key, KEY.budget(facts.unit, facts.year), 'chargedTo')
    edge(facts.key, vendor, 'pays')
    if (category) edge(facts.key, KEY.category(category), 'inCategory')
    edge(facts.key, KEY.process(pk!), 'ofProcess')
    told.forEach((d, i) => {
      const dk = node(KEY.decision(h.id, i), 'Decision', DECISION_LABEL[d.decision] ?? d.decision, scope,
        { decision: d.decision, reason: d.comment || null, at: d.at ? vnDate(d.at) : null, step: d.step ?? null }, source, d.at)
      edge(dk, facts.key, 'on')
      edge(dk, people.who(d.by), 'by')
    })
    const open = openTask.get(h.id)
    if (open) edge(facts.key, KEY.step(pk!, open.taskDefinitionKey), 'atStep')
    if (doc) {
      const dk = node(KEY.document(doc.id), 'Document', `Phiếu ${doc.id.slice(0, 8)}`, scope,
        { issuedAt: vnDate(doc.issued_at), revoked: revoked.has(doc.id), template: doc.template }, view('documents'), doc.issued_at)
      edge(dk, facts.key, 'issuedFor')
    }
  }

  return {
    nodes: [...nodes.values()].sort((a, b) => cmp(a.key, b.key)),
    edges: [...edges.values()].filter((e) => nodes.has(e.src) && nodes.has(e.dst))
      .sort((a, b) => cmp(a.src, b.src) || cmp(a.dst, b.dst) || cmp(a.kind, b.kind)),
    grants: [...grants].sort().map((g) => { const [scope, role] = g.split('\n'); return { scope, role } }),
  }
}
