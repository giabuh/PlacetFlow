// SPDX-License-Identifier: Apache-2.0
// Issued documents: the list, the PDF, revocation, and the public verification page the QR code opens.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { DocumentListRow, DocumentPermissionResponse, DocumentsListResponse, ReissueDocumentResponse, ReissueFieldsResponse, RevokeDocumentResponse, VerifyDocumentResponse, VerifyDocumentRow } from './types.ts'
import { HttpError } from '../errors.ts'
import { templateLabel, templateNumber } from '../workflow/templates.ts'
import { loadConfig, ORG_NAME } from '../org/config.ts'
import { T } from '../org/terms.ts'
import { stampRevoked } from './documents.ts'
import { parseAnchor } from './anchors.ts'
import { UUID, labelOf } from './labels.ts'
import { staffNames } from '../requests/people.ts'
import { varsOf } from '../requests/instances.ts'
import type { Reader } from './issuing.ts'

export function documentRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, getFile, w, W, docLabels, shown } = ctx

// What each paper was asked for, as far as this reader may read the case (the read rules of its steps); twenty papers of one kind are
// told apart by it. shortcut: the newest 500 papers; an older one shows its kind.
const TITLED = 500, CHUNK = 100
async function titlesOf(svc: string, user: AuthUser, ids: string[]): Promise<Map<string, string>> {
  const newest = ids.slice(0, TITLED)
  const found = await Promise.all(Array.from({ length: Math.ceil(newest.length / CHUNK) }, async (_, i): Promise<[string, string][]> => {
    const papers = await gw<{ id: string; process_instance_id: string }[]>(svc, `/data/documents?select=id,process_instance_id&id=in.(${newest.slice(i * CHUNK, (i + 1) * CHUNK).join(',')})`)
    const pids = [...new Set(papers.map((p) => p.process_instance_id))]
    if (!pids.length) return []
    const { data } = await gw<{ data: { id: string; processDefinitionId: string; variables?: { name: string; value: unknown }[] }[] }>(svc, '/workflow/query/historic-process-instances',
      { method: 'POST', body: { processInstanceIds: pids, includeProcessVariables: true, size: pids.length } })
    const titles = new Map(await Promise.all(data.map(async (h): Promise<[string, string]> => {
      const vars = varsOf(h.variables), title = typeof vars.title === 'string' ? vars.title.trim() : ''
      const may = title && (await shown.forPerson(h.processDefinitionId, { username: user.username, roles: user.roles, vars })).canRead('title')
      return [h.id, may ? title : '']
    })))
    return papers.flatMap((p): [string, string][] => { const title = titles.get(p.process_instance_id); return title ? [[p.id, title]] : [] })
  }))
  return new Map(found.flat())
}

app.get('/api/documents', async (req): Promise<DocumentsListResponse> => {
  const svc = await bffToken()
  const rows = await gw(req.user.token, '/data/document_list?order=issued_at.desc') as DocumentListRow[]
  const [labels, names, titles] = await Promise.all([docLabels(svc, rows.map((r) => r.process_key)), staffNames(gw, svc, rows.map((r) => r.revoked_by)),
    titlesOf(svc, req.user, rows.map((r) => r.id)).catch((err: unknown) => { req.log.warn({ err }, 'titles of the papers unavailable'); return new Map<string, string>() })])
  return rows.map((r) => {
    const issuer = req.user.roles.includes(r.issuer_group)
    return { ...r, title: titles.get(r.id) ?? null, doc_type_label: labelOf(labels, r), ...(r.revoked_by && { revoked_by_name: names.get(r.revoked_by) ?? null }), can_revoke: r.status !== 'da-thu-hoi' && issuer,
      can_reissue: r.status === 'da-thu-hoi' && !r.replaced_by && issuer }
  })
})

// Whether the user gets the Văn bản page: Ban Giám đốc always sees organization-wide issued papers, and any group that
// issued papers sees its own (a holder opens a paper from its request). The view already counts papers with no
// issuer_group as ctsv's and hides other groups' papers from non-board users.
app.get('/api/documents/quyen', async (req): Promise<DocumentPermissionResponse> => {
  if (req.user.roles.includes('ban-giam-doc')) return { capPhat: true }
  const roles = req.user.roles.filter((r) => /^[a-z0-9-]+$/.test(r))
  if (!roles.length) return { capPhat: false }
  const rows = await gw(req.user.token, `/data/document_list?select=issuer_group&issuer_group=in.(${roles.join(',')})&limit=1`) as Array<{ issuer_group: string }>
  return { capPhat: rows.length > 0 }
})

// Public: no login. verify_document returns only the abbreviated name and the last 4 digits of the student id.
app.get('/public/verify/:id', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply): Promise<VerifyDocumentResponse> => {
  reply.header('Cache-Control', 'no-store')
  if (!UUID.test((req.params as { id: string }).id)) return { status: 'khong-ton-tai' }
  // Anchors are optional. A malformed paper anchor (even an empty or repeated one) is a mismatch without asking
  // the ledger; a malformed browser anchor is ignored. Absent anchors are omitted: SQL treats a JSON null as malformed.
  const query = req.query as Record<string, unknown> ?? {}
  const moc = parseAnchor(query.moc)
  if (Object.hasOwn(query, 'moc') && !moc) return { status: 'khong-xac-minh', khong_khop: ['moc'] }
  const nho = parseAnchor(query.nho)
  const svc = await bffToken()
  const doc = await gw(svc, '/data/rpc/verify_document', { method: 'POST', body: { p: { id: (req.params as { id: string }).id, ...(moc && { moc }), ...(nho && { nho }) } } }) as VerifyDocumentRow
  if (doc.status === 'khong-ton-tai') return { status: doc.status, ...(doc.dau_so as boolean && { dau_so: doc.dau_so }) }
  if (doc.status === 'khong-xac-minh') return { status: doc.status, khong_khop: doc.khong_khop! }
  const labels = await docLabels(svc, [doc.process_key!]).catch(() => ({}))
  return { ...doc, doc_type_label: labelOf(labels, doc as { process_key: string; doc_type: string }), template_label: templateLabel(doc.template), number_label: templateNumber(doc.template), org_name: doc.org_name ?? ORG_NAME }
})

app.get('/v/:id', (_req, reply) => reply.sendFile('verify.html'))

async function visibleDocument(user: AuthUser, id: string): Promise<DocumentListRow> {
  const [doc] = UUID.test(id) ? await gw(user.token, `/data/document_list?id=eq.${id}`) as DocumentListRow[] : []
  if (!doc) throw new HttpError(404, `Không tìm thấy ${await w('vanBan')}`)
  return doc
}

app.get('/api/documents/:id/pdf', async (req, reply) => {
  const doc = await visibleDocument(req.user, (req.params as { id: string }).id)
  // Seeded sample certificates have a ledger row but no file.
  const { terms } = await loadConfig(gw, await bffToken(), req.log as unknown as Parameters<typeof loadConfig>[2])
  const res = await getFile(`documents/${doc.id}.pdf`).catch((e: unknown) => {
    throw (e as { status?: number }).status === 404 ? new HttpError(404, `${T(terms, 'vanBan')} này không có file PDF`) : e
  })
  reply.header('Content-Type', 'application/pdf')
  const bytes = await res.arrayBuffer()
  if (doc.status !== 'da-thu-hoi') return reply.send(Buffer.from(bytes))
  const reason = String(doc.revoke_reason ?? ''), kind = LOAI_THU_HOI.find((k) => reason === k || reason.startsWith(`${k}: `))
  return reply.send(Buffer.from(await stampRevoked(bytes, { at: String(doc.revoked_at), kind, replacedBy: doc.replaced_by, terms })))
})

app.post('/api/documents/:id/revoke', async (req): Promise<RevokeDocumentResponse> => {
  const doc = await visibleDocument(req.user, (req.params as { id: string }).id)
  if (!req.user.roles.includes(doc.issuer_group)) throw new HttpError(403, `Chỉ ${await w('donVi')} đã cấp ${await w('vanBan')} được thu hồi`)
  if (doc.status === 'da-thu-hoi') throw new HttpError(409, `${await W('vanBan')} này đã bị thu hồi`)
  const loai = (req.body as { loai?: unknown } | undefined)?.loai
  const ghiChu = typeof (req.body as { ghiChu?: unknown } | undefined)?.ghiChu === 'string' ? (req.body as { ghiChu: string }).ghiChu.trim() : ''
  if (!LOAI_THU_HOI.includes(loai as string)) throw new HttpError(400, 'Hãy chọn loại lý do thu hồi')
  if (!ghiChu || ghiChu.length > 400) throw new HttpError(400, 'Hãy ghi chú lý do thu hồi (tối đa 400 ký tự)')
  // "<kind>: <note>": the public page shows the kind only (api.revoke_kind).
  const reason = `${loai}: ${ghiChu}`
  try {
    await gw(await bffToken(), '/data/rpc/revoke_document', { method: 'POST', body: { p: { id: doc.id, reason, actor: req.user.username } } })
  } catch (e) {
    // Another officer revoked it between the check above and the call.
    if (String((e as { detail?: unknown }).detail ?? '').includes('đã bị thu hồi')) throw new HttpError(409, `${await W('vanBan')} này đã bị thu hồi`)
    throw e
  }
  return { ok: true }
})

// Re-issuing a revoked document: the group that issued it, once, from the request's data with corrections.
async function reissuable(req: FastifyRequest): Promise<DocumentListRow> {
  const doc = await visibleDocument(req.user, (req.params as { id: string }).id)
  if (!req.user.roles.includes(doc.issuer_group)) throw new HttpError(403, `Chỉ ${await w('donVi')} đã cấp ${await w('vanBan')} được cấp lại`)
  if (doc.status !== 'da-thu-hoi') throw new HttpError(409, `Chỉ cấp lại ${await w('vanBan')} đã thu hồi`)
  if (doc.replaced_by) throw new HttpError(409, `${await W('vanBan')} này đã được cấp lại`)
  return doc
}

const readerOf = ({ username, roles }: AuthUser): Reader => (definitionId, vars) => ctx.shown.forPerson(definitionId, { username, roles, vars })

app.get('/api/documents/:id/cap-lai', async (req): Promise<ReissueFieldsResponse> => {
  await reissuable(req)
  return ctx.reissueFields((req.params as { id: string }).id, readerOf(req.user))
})

app.post('/api/documents/:id/cap-lai', async (req): Promise<ReissueDocumentResponse> => {
  const ghiChu = typeof (req.body as { ghiChu?: unknown } | undefined)?.ghiChu === 'string' ? (req.body as { ghiChu: string }).ghiChu.trim() : ''
  if (!ghiChu || ghiChu.length > 300) throw new HttpError(400, 'Hãy ghi lý do cấp lại (tối đa 300 ký tự)')
  const values = (req.body as { values?: unknown } | undefined)?.values ?? {}
  if (typeof values !== 'object' || Array.isArray(values)) throw new HttpError(400, 'Biểu mẫu không hợp lệ')
  const doc = await reissuable(req)
  return { id: await ctx.reissue(doc, values as Record<string, unknown>, { actor: req.user.username, note: ghiChu, reader: readerOf(req.user) }) }
})
}

// The kinds of a revocation's reason; api.revoke_kind (app/sql/003_ledger.sql) lists the same words.
export const LOAI_THU_HOI = ['Cấp nhầm', 'Thông tin trên văn bản sai', 'Hết nhu cầu sử dụng', 'Lý do khác']
