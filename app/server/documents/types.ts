// SPDX-License-Identifier: Apache-2.0
import type { Terms } from '../org/types.ts'
import type { FormEnumValue } from '../workflow/types.ts'

export type LedgerAnchor = {
  seq: number
  hash: string
}

export type FooterText = {
  qrUrl: string
  url: string
  code: string
  short: string
  anchor: string | null
}

export type FontLike = {
  widthOfTextAtSize: (text: string, size: number) => number
}

export type StudentRecord = {
  student_id: string
  full_name: string
  birth_date?: string | Date | null
  class_name?: string | null
  faculty?: string | null
}

export type DocumentRequester = {
  id: string
  name: string
  unit?: string
}

export type DocumentTrailRow = {
  step: string
  by: string
  byName?: string
  byTitle?: string // position and unit; the group's name for somebody without a staff record
  group?: string
  at: string | Date
  decision: string
  comment?: string
}

export type DocumentFieldRow = {
  id: string
  name?: string
  value: unknown
}

export type CertificateInput = {
  id: string
  orgName?: string
  terms?: Partial<Terms>
  student: StudentRecord
  docTypeLabel: string
  purpose: string
  issuedAt: string | Date
  expiresAt: string | Date
  approvedBy: string
  approverTitle?: string
  anchor?: LedgerAnchor | null
}

export type RecordInput = {
  id: string
  orgName?: string
  printNationalHeader?: boolean
  terms?: Partial<Terms>
  title: string
  processName: string
  fields: DocumentFieldRow[]
  trail: DocumentTrailRow[]
  exception?: string | null // why it was approved although a rule failed (D70)
  sourceSha256?: string | null
  issuedAt: string | Date
  expiresAt: string | Date
  requester?: DocumentRequester | null
  anchor?: LedgerAnchor | null
}

export type RenderDocumentCtx = Omit<RecordInput, 'title'> & {
  docLabel?: string
  purpose?: string
  approvedBy?: string
  approverTitle?: string
  student?: StudentRecord | null
  vars?: Record<string, unknown>
}

export type RenderDocumentFn = (template: string, ctx: RenderDocumentCtx) => Promise<Uint8Array>

export type DocLabelEntry = {
  name: string | null
  types: Record<string, string>
}

export type DocLabelsMap = Record<string, DocLabelEntry>

export type DocumentListRow = {
  id: string
  process_key: string
  doc_type: string
  issuer_group: string
  status: string
  replaced_by?: string | null
  issued_at?: string
  revoked_by?: string | null // the account; the list adds the name of a member of staff
  [key: string]: unknown
}

export type DocumentListItem = DocumentListRow & {
  title: string | null // of the request; null: this reader may not read it, or it has none
  doc_type_label: string
  revoked_by_name?: string | null
  can_revoke: boolean
  can_reissue: boolean
}

export type DocumentsListResponse = DocumentListItem[]

export type DocumentPermissionResponse = {
  capPhat: boolean
}

export type VerifyDocumentRow = {
  status: string
  process_key?: string
  doc_type?: string
  template?: string
  org_name?: string | null
  dau_so?: unknown
  khong_khop?: string[]
  [key: string]: unknown
}

export type VerifyDocumentResponse =
  | { status: 'khong-ton-tai'; dau_so?: unknown }
  | { status: 'khong-xac-minh'; khong_khop: string[] }
  | (VerifyDocumentRow & {
    doc_type_label: string
    template_label: string | null
    number_label: string | null // how the paper names the number of its holder
    org_name: string
  })

export type RevokeDocumentResponse = {
  ok: true
}

export type ReissueField = {
  id: string
  name?: string
  type: string
  required?: boolean
  enumValues?: FormEnumValue[]
  value: unknown
}

export type ReissueFieldsResponse = {
  fields: ReissueField[]
  note: string // why the other fields are not offered ('' when all are)
}

export type ReissueDocumentResponse = {
  id: string
}

export type IssueRuleCheck = {
  ok: boolean
  reasons: string[]
}

export type RenderedPaper = {
  id: string
  doc_type: string
  pdf_sha256: string
  process_key: string
  template: string
  metadata: Record<string, unknown>
  source_sha256: string | null
}
