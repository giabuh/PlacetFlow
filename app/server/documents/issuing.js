// SPDX-License-Identifier: Apache-2.0
// "issue-document" step: the BPMN has just re-run its lookups and DMN rule. Renders the template the BPMN names,
// stores the PDF and writes the ledger. Always answers with `issued`, so the BPMN can route a failure to people.
import { randomUUID } from 'node:crypto'
import { gw, bffToken, putFile, getFile } from '../infra/platform.js'
import { docTypeNames } from '../requests/screening.js'
import { reasonsOf } from '../workflow/rules.js'
import { describe, processName } from '../workflow/forms.js'
import { renderDocument, sha256Hex } from './documents.js'
import { EMPTY_ANCHOR } from './anchors.js'
import { readConfig, loadConfig } from '../org/config.js'
import { DEFAULT_TERMS, t, T } from '../org/terms.js'

const systemError = (terms) => `Lỗi hệ thống khi cấp ${t(terms, 'vanBan')}, vui lòng duyệt lại`
const QUOTA_ERROR = 'Sinh viên đã có một giấy loại này còn hiệu lực trong học kỳ (tối đa 1 giấy mỗi học kỳ). ' +
  'Hãy từ chối, hoặc ghi lý do duyệt ngoại lệ rồi duyệt lại.'
const budgetError = (terms) => `Định mức còn lại của ${t(terms, 'donVi')} không còn đủ (vừa có ${t(terms, 'deNghi')} khác được duyệt). ` +
  `${T(terms, 'hoSo')} tự động chuyển lên cấp duyệt cao hơn để phê duyệt vượt khung.`
const enc = encodeURIComponent

// Approving an ineligible request needs a written exception.
export function ruleBlock(rule, exceptionNote) {
  if (rule.ok || exceptionNote) return null
  return `Không còn đủ điều kiện: ${rule.reasons.join('; ')}. Muốn cấp vẫn phải ghi lý do duyệt ngoại lệ.`
}

// issue_document raises 'quota: …' or 'dinh-muc: …'; gw keeps the PostgREST body in err.detail.
export function errorMessage(err, terms = DEFAULT_TERMS) {
  const detail = String(err?.detail ?? '')
  if (detail.includes('"message":"quota:')) return QUOTA_ERROR
  if (detail.includes('"message":"dinh-muc:')) return budgetError(terms)
  return systemError(terms)
}

const issued = (id) => [{ name: 'issued', type: 'boolean', value: true }, { name: 'documentId', type: 'string', value: id }]
const notIssued = (message) => [
  { name: 'issued', type: 'boolean', value: false },
  { name: 'issueError', type: 'string', value: message },
]
const trailOf = (vars) => { try { return JSON.parse(vars.approvalTrail || '[]') } catch { return [] } }

export async function issue(job, vars, { render = renderDocument } = {}) {
  const reasons = reasonsOf(vars[vars.screeningRule])
  const exceptionNote = String(vars.exceptionNote ?? '').trim()
  const blocked = ruleBlock({ ok: !reasons.length, reasons }, exceptionNote)
  if (blocked) return notIssued(blocked)

  const svc = await bffToken()
  const template = vars.documentTemplate || 'phieu-xac-nhan-chung'
  const issuedAt = new Date()
  // The ledger head is read just before rendering so the paper prints the newest line it can.
  const [def, form, expiry, [head], config] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions/${enc(job.processDefinitionId)}`),
    gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(job.processDefinitionId)}`),
    gw(svc, '/data/rpc/document_expiry', { method: 'POST', body: { issued: issuedAt.toISOString(), template } }),
    gw(svc, '/data/document_events?select=seq,hash&order=seq.desc&limit=1'),
    readConfig(gw, svc),
  ])
  const fields = describe(form.formProperties, Object.entries(vars).map(([name, value]) => ({ name, value })))
  const sourceSha256 = vars.attachment ? sha256Hex(Buffer.from(await (await getFile(vars.attachment)).arrayBuffer())) : null
  let student = null
  let docType = def.key
  let docLabel = processName(def)
  if (template === 'giay-xac-nhan') {
    const [rows, names] = await Promise.all([
      gw(svc, `/data/students?student_id=eq.${enc(String(vars.initiator ?? ''))}`),
      docTypeNames(svc, job.processDefinitionId),
    ])
    student = rows[0]
    if (!student) throw new Error(`student ${vars.initiator} not found`)
    docType = vars.docType
    docLabel = names[vars.docType] ?? vars.docType
  }
  // Sealed by the event hash: the paper and its verification page must name the same organization for good.
  const metadata = { ...(vars.ledgerAmount && { don_vi: String(vars[vars.ledgerUnit] ?? ''), so_tien: Number(vars[vars.ledgerAmount]) }), org_name: config.orgName }
  const generated = randomUUID()
  const pdf = await render(template, {
    id: generated, orgName: config.orgName, terms: config.terms, printNationalHeader: config.printNationalHeader, issuedAt, expiresAt: new Date(expiry), processName: processName(def), docLabel, fields, trail: trailOf(vars),
    anchor: head ? { seq: head.seq, hash: head.hash } : EMPTY_ANCHOR,
    sourceSha256, student, purpose: String(vars.title ?? ''), approvedBy: String(vars.lastApprover ?? ''), vars,
  })
  // Stored before the ledger row so a listed document always has its file. On a retry the ledger returns the
  // first id and that PDF stays; this one is left unused under its own key.
  await putFile(`documents/${generated}.pdf`, pdf, 'application/pdf')
  const id = await gw(svc, '/data/rpc/issue_document', {
    method: 'POST',
    body: {
      p: {
        id: generated, process_instance_id: job.processInstanceId, holder_id: String(vars.initiator ?? ''), doc_type: docType,
        pdf_sha256: sha256Hex(pdf), approved_by: String(vars.lastApprover ?? ''), issuer_group: vars.lastApproverGroup || null,
        process_key: def.key, template, metadata, source_sha256: sourceSha256,
        is_exception: reasons.length > 0, exception_note: reasons.length ? exceptionNote : null,
      },
    },
  })
  return issued(id)
}

// A retry after a committed issue must not re-run anything: the request's own document would count against it.
async function findIssued(job) {
  const [doc] = await gw(await bffToken(), `/data/documents?process_instance_id=eq.${enc(job.processInstanceId)}&select=id`)
  return doc?.id ?? null
}

// The words current when the worker runs; the message is stored as written. Cached, and it must not add a failure here.
async function currentTerms() {
  try { return (await loadConfig(gw, await bffToken())).terms } catch { return DEFAULT_TERMS }
}

export function issueHandler(log, steps = { findIssued, issue, terms: currentTerms }) {
  return async (job, vars) => {
    try {
      const existing = await steps.findIssued(job)
      const result = existing ? issued(existing) : await steps.issue(job, vars)
      log.info({ job: job.id, issued: result[0].value }, 'issue done')
      return result
    } catch (e) {
      log.error({ err: e, detail: e.detail, job: job.id }, 'issue failed')
      return notIssued(errorMessage(e, steps.terms ? await steps.terms() : DEFAULT_TERMS))
    }
  }
}
