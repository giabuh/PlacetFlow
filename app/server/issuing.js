// SPDX-License-Identifier: Apache-2.0
// "issue-document" step: checks the rule again at issue time, renders the PDF, stores it and writes the
// ledger. It always answers with `issued`, so the BPMN gateway can hand a failed issue back to CTSV staff.
import { randomUUID } from 'node:crypto'
import { gw, bffToken, putFile } from './platform.js'
import { runRule, docTypeNames } from './screening.js'
import { renderCertificate, sha256Hex } from './documents.js'

const SYSTEM_ERROR = 'Lỗi hệ thống khi cấp giấy, vui lòng duyệt lại'
const QUOTA_ERROR = 'Sinh viên đã có một giấy loại này còn hiệu lực trong học kỳ (tối đa 1 giấy mỗi học kỳ). ' +
  'Hãy từ chối, hoặc ghi lý do duyệt ngoại lệ rồi duyệt lại.'

// Approving an ineligible request needs a written exception (spec 6.2).
export function ruleBlock(rule, exceptionNote) {
  if (rule.ok || exceptionNote) return null
  return `Không còn đủ điều kiện: ${rule.reasons.join('; ')}. Muốn cấp vẫn phải ghi lý do duyệt ngoại lệ.`
}

// issue_document raises 'quota: …'; gw keeps the PostgREST body in err.detail.
export const errorMessage = (err) => (String(err?.detail ?? '').includes('"message":"quota:') ? QUOTA_ERROR : SYSTEM_ERROR)

const issued = (id) => [{ name: 'issued', type: 'boolean', value: true }, { name: 'documentId', type: 'string', value: id }]
const notIssued = (message) => [
  { name: 'issued', type: 'boolean', value: false },
  { name: 'issueError', type: 'string', value: message },
]

async function issue(job, vars) {
  const svc = await bffToken()
  const exceptionNote = String(vars.exceptionNote ?? '').trim()
  const rule = await runRule(svc, vars)
  const blocked = ruleBlock(rule, exceptionNote)
  if (blocked) return notIssued(blocked)

  const issuedAt = new Date()
  const [[student], names, expiry] = await Promise.all([
    gw(svc, `/data/students?student_id=eq.${encodeURIComponent(String(vars.initiator ?? ''))}`),
    docTypeNames(svc, job.processDefinitionId),
    gw(svc, '/data/rpc/document_expiry', { method: 'POST', body: { issued: issuedAt.toISOString() } }),
  ])
  if (!student) throw new Error(`student ${vars.initiator} not found`)
  const generated = randomUUID()
  const pdf = await renderCertificate({
    id: generated, student, docTypeLabel: names[vars.docType] ?? vars.docType, purpose: String(vars.title ?? ''),
    issuedAt, expiresAt: new Date(expiry), approvedBy: String(vars.ctsvReview_by ?? ''),
  })
  // Stored before the ledger row so a listed document always has its file. On a retry the ledger returns the
  // first id and that PDF stays; this one is left unused under its own key.
  await putFile(`documents/${generated}.pdf`, pdf, 'application/pdf')
  const id = await gw(svc, '/data/rpc/issue_document', {
    method: 'POST',
    body: {
      p: {
        id: generated, process_instance_id: job.processInstanceId, student_id: student.student_id, doc_type: vars.docType,
        pdf_sha256: sha256Hex(pdf), approved_by: vars.ctsvReview_by, is_exception: !rule.ok, exception_note: rule.ok ? null : exceptionNote,
      },
    },
  })
  return issued(id)
}

// A retry after a committed issue must not re-run the rule: the request's own document would count as quota.
async function findIssued(job) {
  const [doc] = await gw(await bffToken(), `/data/documents?process_instance_id=eq.${encodeURIComponent(job.processInstanceId)}&select=id`)
  return doc?.id ?? null
}

export function issueHandler(log, steps = { findIssued, issue }) {
  return async (job, vars) => {
    try {
      const existing = await steps.findIssued(job)
      const result = existing ? issued(existing) : await steps.issue(job, vars)
      log.info({ job: job.id, issued: result[0].value }, 'issue done')
      return result
    } catch (e) {
      log.error({ err: e, detail: e.detail, job: job.id }, 'issue failed')
      return notIssued(errorMessage(e))
    }
  }
}
