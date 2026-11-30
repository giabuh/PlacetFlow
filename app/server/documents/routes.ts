// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Issued documents: the list, the PDF, revocation, and the public verification page the QR code opens.
import { HttpError } from '../errors.ts'
import { templateLabel } from '../workflow/templates.ts'
import { loadConfig, ORG_NAME } from '../org/config.ts'
import { T } from '../org/terms.ts'
import { parseAnchor } from './anchors.ts'
import { UUID, labelOf } from './labels.ts'

export function documentRoutes(app, ctx) {
const { gw, bffToken, getFile, w, W, docLabels } = ctx

app.get('/api/documents', async (req) => {
  const svc = await bffToken()
  const rows = await gw(req.user.token, '/data/document_list?order=issued_at.desc')
  const labels = await docLabels(svc, rows.map((r) => r.process_key))
  return rows.map((r) => {
    const issuer = req.user.roles.includes(r.issuer_group)
    return { ...r, doc_type_label: labelOf(labels, r), can_revoke: r.status !== 'da-thu-hoi' && issuer,
      can_reissue: r.status === 'da-thu-hoi' && !r.replaced_by && issuer }
  })
})

// Whether the user gets the Văn bản page: Ban Giám đốc always sees organization-wide issued papers, and any group that
// issued papers sees its own (a holder opens a paper from its request). The view already counts papers with no
// issuer_group as ctsv's and hides other groups' papers from non-board users.
app.get('/api/documents/quyen', async (req) => {
  if (req.user.roles.includes('ban-giam-doc')) return { capPhat: true }
  const roles = req.user.roles.filter((r) => /^[a-z0-9-]+$/.test(r))
  if (!roles.length) return { capPhat: false }
  const rows = await gw(req.user.token, `/data/document_list?select=issuer_group&issuer_group=in.(${roles.join(',')})&limit=1`)
  return { capPhat: rows.length > 0 }
})

// Public: no login. verify_document returns only the abbreviated name and the last 4 digits of the student id.
app.get('/public/verify/:id', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
  reply.header('Cache-Control', 'no-store')
  if (!UUID.test(req.params.id)) return { status: 'khong-ton-tai' }
  // Anchors are optional. A malformed paper anchor (even an empty or repeated one) is a mismatch without asking
  // the ledger; a malformed browser anchor is ignored. Absent anchors are omitted: SQL treats a JSON null as malformed.
  const query = req.query ?? {}
  const moc = parseAnchor(query.moc)
  if (Object.hasOwn(query, 'moc') && !moc) return { status: 'khong-xac-minh', khong_khop: ['moc'] }
  const nho = parseAnchor(query.nho)
  const svc = await bffToken()
  const doc = await gw(svc, '/data/rpc/verify_document', { method: 'POST', body: { p: { id: req.params.id, ...(moc && { moc }), ...(nho && { nho }) } } })
  if (doc.status === 'khong-ton-tai') return { status: doc.status, ...(doc.dau_so && { dau_so: doc.dau_so }) }
  if (doc.status === 'khong-xac-minh') return { status: doc.status, khong_khop: doc.khong_khop }
  const labels = await docLabels(svc, [doc.process_key]).catch(() => ({}))
  return { ...doc, doc_type_label: labelOf(labels, doc), template_label: templateLabel(doc.template), org_name: doc.org_name ?? ORG_NAME }
})

app.get('/v/:id', (_req, reply) => reply.sendFile('verify.html'))

async function visibleDocument(user, id) {
  const [doc] = UUID.test(id) ? await gw(user.token, `/data/document_list?id=eq.${id}`) : []
  if (!doc) throw new HttpError(404, `Không tìm thấy ${await w('vanBan')}`)
  return doc
}

app.get('/api/documents/:id/pdf', async (req, reply) => {
  const doc = await visibleDocument(req.user, req.params.id)
  // Seeded sample certificates have a ledger row but no file.
  const { terms } = await loadConfig(gw, await bffToken(), req.log)
  const res = await getFile(`documents/${doc.id}.pdf`).catch((e) => {
    throw e.status === 404 ? new HttpError(404, `${T(terms, 'vanBan')} này không có file PDF`) : e
  })
  reply.header('Content-Type', 'application/pdf')
  return reply.send(Buffer.from(await res.arrayBuffer()))
})

app.post('/api/documents/:id/revoke', async (req) => {
  const doc = await visibleDocument(req.user, req.params.id)
  if (!req.user.roles.includes(doc.issuer_group)) throw new HttpError(403, `Chỉ ${await w('donVi')} đã cấp ${await w('vanBan')} được thu hồi`)
  if (doc.status === 'da-thu-hoi') throw new HttpError(409, `${await W('vanBan')} này đã bị thu hồi`)
  const loai = req.body?.loai
  const ghiChu = typeof req.body?.ghiChu === 'string' ? req.body.ghiChu.trim() : ''
  if (!LOAI_THU_HOI.includes(loai)) throw new HttpError(400, 'Hãy chọn loại lý do thu hồi')
  if (!ghiChu || ghiChu.length > 400) throw new HttpError(400, 'Hãy ghi chú lý do thu hồi (tối đa 400 ký tự)')
  // "<kind>: <note>": the public page shows the kind only (api.revoke_kind).
  const reason = `${loai}: ${ghiChu}`
  try {
    await gw(await bffToken(), '/data/rpc/revoke_document', { method: 'POST', body: { p: { id: doc.id, reason, actor: req.user.username } } })
  } catch (e) {
    // Another officer revoked it between the check above and the call.
    if (String(e.detail ?? '').includes('đã bị thu hồi')) throw new HttpError(409, `${await W('vanBan')} này đã bị thu hồi`)
    throw e
  }
  return { ok: true }
})

// Re-issuing a revoked document: the group that issued it, once, from the request's data with corrections.
async function reissuable(req) {
  const doc = await visibleDocument(req.user, req.params.id)
  if (!req.user.roles.includes(doc.issuer_group)) throw new HttpError(403, `Chỉ ${await w('donVi')} đã cấp ${await w('vanBan')} được cấp lại`)
  if (doc.status !== 'da-thu-hoi') throw new HttpError(409, `Chỉ cấp lại ${await w('vanBan')} đã thu hồi`)
  if (doc.replaced_by) throw new HttpError(409, `${await W('vanBan')} này đã được cấp lại`)
  return doc
}

app.get('/api/documents/:id/cap-lai', async (req) => {
  await reissuable(req)
  return { fields: await ctx.reissueFields(req.params.id) }
})

app.post('/api/documents/:id/cap-lai', async (req) => {
  const ghiChu = typeof req.body?.ghiChu === 'string' ? req.body.ghiChu.trim() : ''
  if (!ghiChu || ghiChu.length > 300) throw new HttpError(400, 'Hãy ghi lý do cấp lại (tối đa 300 ký tự)')
  const values = req.body?.values ?? {}
  if (typeof values !== 'object' || Array.isArray(values)) throw new HttpError(400, 'Biểu mẫu không hợp lệ')
  const doc = await reissuable(req)
  return { id: await ctx.reissue(doc, values, { actor: req.user.username, note: ghiChu }) }
})
}

// The kinds of a revocation's reason; api.revoke_kind (app/sql/003_ledger.sql) lists the same words.
export const LOAI_THU_HOI = ['Cấp nhầm', 'Thông tin trên văn bản sai', 'Hết nhu cầu sử dụng', 'Lý do khác']
