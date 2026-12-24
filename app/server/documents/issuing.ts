// SPDX-License-Identifier: Apache-2.0
// "issue-document" step: the BPMN has just re-run its lookups and DMN rule. Renders the template the BPMN names,
// stores the PDF and writes the ledger. Returns `issued=false` ONLY for business refusals (rule block without exception
// note, quota, or budget exhaustion); technical/infrastructure errors are re-thrown so the worker retries via Flowable.
import { randomUUID } from 'node:crypto'
import { gw, bffToken, putFile, getFile } from '../infra/platform.ts'
import { docTypeNames } from '../requests/screening.ts'
import { reasonsOf } from '../workflow/rules.ts'
import { describe, processName, toVariables } from '../workflow/forms.ts'
import { HttpError } from '../errors.ts'
import type { Shown } from '../workspaces/shown.ts'
import { NS, byTag, dataObjects, parseXml, dateFieldsOf, deviceFieldsOf } from '../workflow/bpmn.ts'
import { registrations, supplierNames } from '../sources/suppliers.ts'
import { flowGraph } from '../workflow/progress.ts'
import { GRAPH_MEANINGS, parseMeanings } from '../workflow/meanings.ts'
import { fieldAccess, taskFieldsOf } from '../workflow/task-fields.ts'
import { deployedTables } from '../canvas/deployed.ts'
import { renderDocument, sha256Hex } from './documents.ts'
import { EMPTY_ANCHOR } from './anchors.ts'
import { readConfig, loadConfig } from '../org/config.ts'
import { DEFAULT_TERMS, t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import type { FlowableProcessDefinition, FormProperty, TypedFlowableVariable, RoleRow, UnitRow, WorkflowLog } from '../workflow/types.ts'
import type { DocumentTrailRow, IssueRuleCheck, LedgerAnchor, ReissueFieldsResponse, RenderDocumentFn, RenderedPaper, StudentRecord } from './types.ts'

const systemError = (terms: Partial<Terms>): string => `Lỗi hệ thống khi cấp ${t(terms, 'vanBan')}, vui lòng duyệt lại`
const QUOTA_ERROR = 'Sinh viên đã có một giấy loại này còn hiệu lực trong học kỳ (tối đa 1 giấy mỗi học kỳ). ' +
  'Hãy từ chối, hoặc ghi lý do duyệt ngoại lệ rồi duyệt lại.'
const budgetError = (terms: Partial<Terms>): string => `Định mức còn lại của ${t(terms, 'donVi')} không còn đủ (vừa có ${t(terms, 'deNghi')} khác được duyệt). ` +
  `${T(terms, 'hoSo')} tự động chuyển lên cấp duyệt cao hơn để phê duyệt vượt khung.`
const enc = encodeURIComponent

// Device values (photo, signature, location, scan) never go onto an issued document (device spec 5.1). A definition that
// cannot be read throws: the issue then fails to people instead of printing what it could not check.
const printable = async (svc: string, definitionId: string, props: FormProperty[]): Promise<{ doc: Document; device: Set<string>; props: FormProperty[] }> => {
  const doc = parseXml(await gw(svc, `/workflow/repository/process-definitions/${enc(definitionId)}/resourcedata`, { raw: true }))
  const device = new Set(Object.keys(deviceFieldsOf(doc))), dates = dateFieldsOf(doc)
  return { doc, device, props: props.filter((p) => !device.has(p.id)).map((p) => (dates.includes(p.id) ? { ...p, type: 'date' } : p)) }
}

// Approving an ineligible request needs a written exception.
export function ruleBlock(rule: IssueRuleCheck, exceptionNote: string): string | null {
  if (rule.ok || exceptionNote) return null
  return `Không còn đủ điều kiện: ${rule.reasons.join('; ')}. Muốn cấp vẫn phải ghi lý do duyệt ngoại lệ.`
}

// issue_document raises 'quota: …' or 'dinh-muc: …'; gw keeps the PostgREST body in err.detail.
export function isBusinessError(err: unknown): boolean {
  const detail = String((err as { detail?: unknown } | null | undefined)?.detail ?? '')
  return detail.includes('"message":"quota:') || detail.includes('"message":"dinh-muc:')
}

export function errorMessage(err: unknown, terms: Partial<Terms> = DEFAULT_TERMS): string {
  const detail = String((err as { detail?: unknown } | null | undefined)?.detail ?? '')
  if (detail.includes('"message":"quota:')) return QUOTA_ERROR
  if (detail.includes('"message":"dinh-muc:')) return budgetError(terms)
  return systemError(terms)
}

const issued = (id: string): TypedFlowableVariable[] => [{ name: 'issued', type: 'boolean', value: true }, { name: 'documentId', type: 'string', value: id }]
const notIssued = (message: string): TypedFlowableVariable[] => [
  { name: 'issued', type: 'boolean', value: false },
  { name: 'issueError', type: 'string', value: message },
]
const trailOf = (vars: Record<string, unknown>): DocumentTrailRow[] => { try { return JSON.parse(vars.approvalTrail as string || '[]') as DocumentTrailRow[] } catch { return [] } }
const quote = (v: string): string => `"${v.replace(/[\\"]/g, '\\$&')}"` // PostgREST in.(…) quoting

type StaffRow = { ma_cb: string; ho_ten: string; don_vi?: string | null; chuc_vu?: string | null }
type Staff = { name: string; unit: string; title: string }

// Staff names, their positions and their units' names: a paper may leave the company, where an account id means nothing. A student or an
// unknown account has no row and keeps its id; a failed read only costs the names, never the paper.
async function staffNames(svc: string, ids: readonly unknown[]): Promise<Map<string, Staff>> {
  const want = [...new Set(ids.filter(Boolean).map(String))]
  if (!want.length) return new Map()
  try {
    const [people, units] = await Promise.all([
      gw<StaffRow[]>(svc, `/data/can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu&ma_cb=in.(${enc(want.map(quote).join(','))})`),
      gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten'),
    ])
    const unitName = new Map(units.map((u) => [u.ma_dv, u.ten]))
    return new Map(people.map((p) => [p.ma_cb, { name: p.ho_ten, unit: unitName.get(p.don_vi!) ?? p.don_vi ?? '', title: p.chuc_vu ?? '' }]))
  } catch {
    return new Map()
  }
}

// Who decided each step, as the paper names them. Without a staff record: the name they signed in with and the name of the group they acted for.
async function signed(svc: string, trail: DocumentTrailRow[], staff: Map<string, Staff>): Promise<DocumentTrailRow[]> {
  const roles = trail.every((x) => staff.has(x.by)) ? [] : await gw<RoleRow[]>(svc, '/data/vai_tro?select=ma,ten').catch(() => [])
  const roleName = new Map(roles.map((r) => [r.ma, r.ten]))
  return trail.map((x) => {
    const s = staff.get(x.by)
    return s ? { ...x, byName: s.name, byTitle: [s.title, s.unit].filter(Boolean).join(', ') } : { ...x, byTitle: roleName.get(x.group ?? '') ?? x.group }
  })
}

// What the officer who re-issues may read of the case, by the version it ran on.
export type Reader = (definitionId: string, vars: Record<string, unknown>) => Promise<Pick<Shown, 'canRead'>>
export type IssueJob = { id?: string; processInstanceId: string; processDefinitionId?: string }

export async function issue(job: IssueJob, vars: Record<string, unknown>, { render = renderDocument }: { render?: RenderDocumentFn } = {}): Promise<TypedFlowableVariable[]> {
  const reasons = reasonsOf(vars[vars.screeningRule as string])
  const exceptionNote = String(vars.exceptionNote ?? '').trim()
  const blocked = ruleBlock({ ok: !reasons.length, reasons }, exceptionNote)
  if (blocked) return notIssued(blocked)

  const svc = await bffToken()
  const paper = await renderPaper(svc, job as { processDefinitionId: string }, vars, render, reasons.length ? exceptionNote : null)
  const id = await gw<string>(svc, '/data/rpc/issue_document', {
    method: 'POST',
    body: {
      p: {
        ...paper, process_instance_id: job.processInstanceId, holder_id: String(vars.initiator ?? ''),
        approved_by: String(vars.lastApprover ?? ''), issuer_group: vars.lastApproverGroup || null,
        is_exception: reasons.length > 0, exception_note: reasons.length ? exceptionNote : null,
      },
    },
  })
  return issued(id)
}

// The form fields a paper prints as the requester typed them: not the file, nor the unit the budget is charged to.
export const editable = (props: readonly FormProperty[], vars: Record<string, unknown>): FormProperty[] => props.filter((p) => p.writable && p.id !== 'attachment' && p.id !== vars.ledgerUnit
  && ['string', 'long', 'date', 'enum'].includes(p.type))

const words = (text: string): string[] => text.match(/[A-Za-z_]\w*/g) ?? []
// The variables that decide something: read by a rule table, a condition, a look-up, a write to another register or a plugin, or named as the
// approving group.
async function ruled(svc: string, doc: Document): Promise<Set<string>> {
  const objects = dataObjects(doc)
  const tables = await deployedTables(gw, svc, doc, { warn() {} })
  if (tables.missing.length) throw new Error(`decision tables unreadable: ${tables.missing.join(', ')}`)
  return new Set([
    ...tables.dmns.flatMap((t) => byTag(parseXml(t.xml), NS.dmn, 'inputExpression').flatMap((e) => words(e.textContent ?? ''))),
    ...byTag(doc, NS.bpmn, 'conditionExpression').flatMap((e) => words(e.textContent ?? '')),
    ...byTag(doc, NS.bpmn, 'userTask').flatMap((e) => words(e.getAttributeNS(NS.flowable, 'candidateGroups') ?? '')),
    ...Object.entries(objects).filter(([id]) => /^(lookup_|ghi_|plugin_|ledger)/.test(id)).flatMap(([, value]) => words(value)),
  ])
}

// What an officer may correct when issuing again without a new approval: nothing a rule reads, not who is paid, how much, for what or from
// which unit, and nothing an approver saw, unless the process calls the field wording. A process that does not say so keeps everything
// its approvers saw.
async function correctable(svc: string, doc: Document, fields: readonly FormProperty[]): Promise<FormProperty[]> {
  const meanings = parseMeanings(dataObjects(doc).fieldMeanings), policy = taskFieldsOf(doc)
  const reviews = [...flowGraph(doc).nodes.values()].filter((n) => n.review).map((n) => fieldAccess(policy, n.id))
  const open = fields.filter((p) => meanings[p.id] === 'wording'
    || (!GRAPH_MEANINGS.includes(meanings[p.id]!) && meanings[p.id] !== 'vendorName' && !reviews.some((step) => step.canRead(p.id))))
  if (!open.length) return []
  const used = await ruled(svc, doc)
  return open.filter((p) => !used.has(p.id))
}

// A revoked document issued again from its request's data, with the officer's corrections (spec cấp lại). doc: the row
// of api.document_list; edits: { field id: value }; note: why. Returns the new id; a ledger refusal is a 409.
export async function reissue(doc: { id: string }, edits: Record<string, unknown> | null | undefined, { actor, note, reader }: { actor: string; note: string; reader: Reader }, { render = renderDocument }: { render?: RenderDocumentFn } = {}): Promise<string> {
  const svc = await bffToken()
  const { hist, vars, printed, fields, device, definition, exception } = await requestOf(svc, doc.id)
  if (Object.keys(edits ?? {}).some((k) => device.has(k))) throw new HttpError(400, 'Không sửa được mục thiết bị khi cấp lại văn bản')
  // Before the values are compared below: that answer would tell what a hidden one is.
  const { canRead } = await reader(hist.processDefinitionId, vars)
  if (Object.keys(edits ?? {}).some((k) => !canRead(k))) throw new HttpError(400, 'Không sửa được mục mà bước của bạn không được xem')
  const typed = Object.fromEntries(toVariables(fields, { ...Object.fromEntries(fields.map((p) => [p.id, printed[p.id]])), ...pick(edits, fields) })
    .map((v) => [v.name, v.value]))
  const changes = fields.filter((p) => Object.hasOwn(edits ?? {}, p.id) && String(typed[p.id] ?? '') !== String(printed[p.id] ?? '').trim())
  const open = changes.length ? await correctable(svc, definition, fields) : []
  const kept = changes.filter((p) => !open.includes(p))
  if (kept.length) throw new HttpError(400, `Không sửa được ${kept.map((p) => `"${p.name}"`).join(', ')} khi cấp lại: ${APPROVED}`, { code: 'needs-approval' })
  const changed = changes.map((p) => p.name)
  const paper = await renderPaper(svc, { processDefinitionId: hist.processDefinitionId }, { ...vars, ...typed }, render, exception)
  paper.metadata = { ...paper.metadata, values: typed }
  try {
    return await gw<string>(svc, '/data/rpc/reissue_document', {
      method: 'POST',
      body: { p: { ...paper, replaces: doc.id, actor, note: changed.length ? `${note} · Sửa: ${changed.join(', ')}` : note } },
    })
  } catch (e) {
    const m = String((e as { detail?: unknown }).detail ?? '').match(/"message":"(?:cap-lai|dinh-muc|quota): ([^"]*)"/)
    if (m) throw new HttpError(409, /dinh-muc/.test((e as { detail: string }).detail) ? 'Định mức còn lại không đủ để cấp lại' : `Không cấp lại được: ${m[1]}`)
    throw e
  }
}
const APPROVED = 'đây là nội dung đã được duyệt. Muốn đổi, hãy gửi đề nghị mới để được duyệt lại.'
const pick = (edits: Record<string, unknown> | null | undefined, fields: readonly FormProperty[]): Record<string, unknown> => Object.fromEntries(fields.filter((p) => Object.hasOwn(edits ?? {}, p.id)).map((p) => [p.id, edits![p.id]]))

// The request behind a document: its history, its original variables, what was printed on this document, and the fields an officer may correct.
async function requestOf(svc: string, id: string): Promise<{ hist: { processDefinitionId: string }; vars: Record<string, unknown>; printed: Record<string, unknown>; fields: FormProperty[]; device: Set<string>; definition: Document; exception: string | null }> {
  const [row] = await gw<Array<{ process_instance_id: string; metadata?: Record<string, unknown> | null; exception_note?: string | null }>>(svc, `/data/documents?id=eq.${enc(id)}&select=process_instance_id,metadata,exception_note`)
  const pid = enc(row.process_instance_id)
  const [hist, list] = await Promise.all([
    gw<{ processDefinitionId: string }>(svc, `/workflow/history/historic-process-instances/${pid}`),
    gw<{ data: Array<{ variable: { name: string; value: unknown } }> }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
  ])
  const vars = Object.fromEntries(list.data.map((x) => [x.variable.name, x.variable.value]))
  const form = await gw<{ formProperties: FormProperty[] }>(svc, `/workflow/form/form-data?processDefinitionId=${enc(hist.processDefinitionId)}`)
  const { doc: definition, device, props } = await printable(svc, hist.processDefinitionId, form.formProperties)
  const fields = editable(props, vars)
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {}
  const saved = meta.values && typeof meta.values === 'object' ? pick(meta.values as Record<string, unknown>, fields)
    : vars.ledgerAmount && meta.so_tien != null ? pick({ [vars.ledgerAmount as string]: Number(meta.so_tien) }, fields) : {}
  return { hist, vars, printed: { ...vars, ...saved }, fields, device, definition, exception: row.exception_note ?? null }
}

// The re-issue form: each correctable field with its value as printed on the document being replaced.
// Only those this officer may read in the case; the paper still prints what its template prints, as its first issue did.
// note: why the others are not there.
export async function reissueFields(id: string, reader: Reader): Promise<ReissueFieldsResponse> {
  const svc = await bffToken()
  const { hist, vars, printed, fields, definition } = await requestOf(svc, id)
  const { canRead } = await reader(hist.processDefinitionId, vars)
  const open = await correctable(svc, definition, fields)
  const kept = fields.filter((p) => !open.includes(p) && canRead(p.id))
  const note = kept.length ? `Không sửa được ở đây: ${kept.map((p) => p.name).join(', ')}, vì ${APPROVED}` : ''
  return { note, fields: open.filter((p) => canRead(p.id)).map(({ id: f, name, type, required, enumValues }) => ({ id: f, name, type, required, enumValues, value: printed[f] ?? null })) }
}

// Renders the template the process names and stores the PDF: the ledger fields of the paper, before its row is written.
async function renderPaper(svc: string, job: { processDefinitionId: string }, vars: Record<string, unknown>, render: RenderDocumentFn, exception: string | null): Promise<RenderedPaper> {
  const template = (vars.documentTemplate as string) || 'phieu-xac-nhan-chung'
  const issuedAt = new Date()
  // The ledger head is read just before rendering so the paper prints the newest line it can.
  const [def, form, expiry, [head], config] = await Promise.all([
    gw<FlowableProcessDefinition>(svc, `/workflow/repository/process-definitions/${enc(job.processDefinitionId)}`),
    gw<{ formProperties: FormProperty[] }>(svc, `/workflow/form/form-data?processDefinitionId=${enc(job.processDefinitionId)}`),
    gw<string>(svc, '/data/rpc/document_expiry', { method: 'POST', body: { issued: issuedAt.toISOString(), template } }),
    gw<LedgerAnchor[]>(svc, '/data/document_events?select=seq,hash&order=seq.desc&limit=1'),
    readConfig(gw, svc),
  ])
  const { doc, device, props } = await printable(svc, job.processDefinitionId, form.formProperties)
  // A number that nobody can say aloud gets its name; a list that cannot be read only costs the names.
  const suppliers = await supplierNames(dataObjects(doc), props, vars, () => registrations(gw, svc)).catch(() => new Map<string, string>())
  const fields = describe(props, Object.entries(vars).map(([name, value]) => ({ name, value }))).map((f) => ({ ...f, value: suppliers.get(f.id) ?? f.value }))
  const sourceSha256 = vars.attachment ? sha256Hex(Buffer.from(await (await getFile(vars.attachment as string)).arrayBuffer())) : null
  let student: StudentRecord | null = null
  let docType = def.key
  let docLabel = processName(def) as string
  if (template === 'giay-xac-nhan') {
    const [rows, names] = await Promise.all([
      gw<StudentRecord[]>(svc, `/data/students?student_id=eq.${enc(String(vars.initiator ?? ''))}`),
      docTypeNames(svc, job.processDefinitionId) as Promise<Record<string, string>>,
    ])
    student = rows[0]
    if (!student) throw new Error(`student ${vars.initiator} not found`)
    docType = vars.docType as string
    docLabel = names[vars.docType as string] ?? vars.docType as string
  }
  const decided = trailOf(vars)
  const staff = await staffNames(svc, [vars.initiator, vars.lastApprover, ...decided.map((x) => x.by)])
  const trail = await signed(svc, decided, staff)
  const approver = trail.findLast((x) => x.by === vars.lastApprover)
  const asker = staff.get(String(vars.initiator ?? ''))
  // Sealed by the event hash: the paper and its verification page must name the same organization for good.
  const metadata: Record<string, unknown> = { ...(vars.ledgerAmount as boolean && { don_vi: String(vars[vars.ledgerUnit as string] ?? ''), so_tien: Number(vars[vars.ledgerAmount as string]) }), org_name: config.orgName }
  const generated = randomUUID()
  const pdf = await render(template, {
    id: generated, orgName: config.orgName, terms: config.terms, printNationalHeader: config.printNationalHeader, issuedAt, expiresAt: new Date(expiry), processName: processName(def) as string, docLabel, fields,
    trail, exception,
    requester: asker && { id: String(vars.initiator), name: asker.name, unit: asker.unit },
    anchor: head ? { seq: head.seq, hash: head.hash } : EMPTY_ANCHOR,
    sourceSha256, student, purpose: String(vars.title ?? ''), approvedBy: approver?.byName || String(vars.lastApprover ?? ''), approverTitle: approver?.byTitle, vars: Object.fromEntries(Object.entries(vars).filter(([k]) => !device.has(k))),
  })
  // Stored before the ledger row so a listed document always has its file. On a retry the ledger returns the
  // first id and that PDF stays; this one is left unused under its own key.
  await putFile(`documents/${generated}.pdf`, pdf as BodyInit, 'application/pdf')
  return { id: generated, doc_type: docType, pdf_sha256: sha256Hex(pdf), process_key: def.key, template, metadata, source_sha256: sourceSha256 }
}

// A retry after a committed issue must not re-run anything: the request's own document would count against it.
async function findIssued(job: { processInstanceId: string }): Promise<string | null> {
  const [doc] = await gw<Array<{ id: string }>>(await bffToken(), `/data/documents?process_instance_id=eq.${enc(job.processInstanceId)}&select=id`)
  return doc?.id ?? null
}

// The words current when the worker runs; the message is stored as written. Cached, and it must not add a failure here.
async function currentTerms(): Promise<Terms> {
  try { return (await loadConfig(gw, await bffToken())).terms } catch { return DEFAULT_TERMS }
}

export type IssueSteps = {
  findIssued: (job: IssueJob) => Promise<string | null>
  issue: (job: IssueJob, vars: Record<string, unknown>) => Promise<TypedFlowableVariable[]>
  terms?: () => Promise<Partial<Terms>>
}

export function issueHandler(log: WorkflowLog, steps: IssueSteps = { findIssued, issue, terms: currentTerms }): (job: IssueJob, vars: Record<string, unknown>) => Promise<TypedFlowableVariable[]> {
  return async (job, vars) => {
    try {
      const existing = await steps.findIssued(job)
      const result = existing ? issued(existing) : await steps.issue(job, vars)
      log.info({ job: job.id, issued: result[0].value }, 'issue done')
      return result
    } catch (e) {
      if (isBusinessError(e)) {
        const msg = errorMessage(e, steps.terms ? await steps.terms() : DEFAULT_TERMS)
        log.warn?.({ err: e, detail: (e as { detail?: unknown }).detail, job: job.id }, 'issue refused by business rule')
        return notIssued(msg)
      }
      log.error({ err: e, detail: (e as { detail?: unknown }).detail, job: job.id }, 'issue failed')
      throw e
    }
  }
}
