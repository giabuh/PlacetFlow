// SPDX-License-Identifier: Apache-2.0
// Web cards for regulations, processes and plugins: the tool reads, checks and lays the call down; the person confirms it on the web.
import { idOf, refused, rows, typed } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import * as che from '../che.ts'
import type { AdminPluginRow, BaiHocReply, CanvasNhapDetailReply, DeadletterJob, McpTool, PluginCatalogPreviewReply, PluginCatalogReply, QuyCheDetailReply, QuyCheUngVienReply, ToolCtx, ToolResponse, ToolResult, WebCardLineInput, WebCardSpec } from '../types.ts'

const enc = encodeURIComponent
const sv = (v: unknown, key = 'text', label: unknown = key): string => che.value(key, label, v) as string ?? ''
const MODEL = 'do trợ lý soạn'
const SENT = 'Chưa làm gì cả. Thẻ hết hạn sau 30 phút.'
const str = (s: string, n = 200) => ({ type: 'string' as const, minLength: 1, maxLength: n, ...(s && { description: s }) })
const no = (text: string): ToolResult => ({ text })
const cannot = (r: ToolResponse, what: string): ToolResult => no(refused(r.status) ?? `Không đọc được ${what}.`)

// Lines keep full values (the page is the person's own screen); the chat text masks them.
function lay(c: ToolCtx, { kind, title, lines, calls }: WebCardSpec, cau: string): ToolResult {
  const { url } = c.webCard.put({ kind, title, lines, calls })
  const show = (l: WebCardLineInput, v: unknown): string => typed(sv(v, l.field, l.label), 120)
  const body = lines.map((l) => `- ${l.label}: ${l.before === undefined ? '' : `${show(l, l.before)} → `}${show(l, l.after)}`)
  return { text: [`Thẻ xác nhận: ${title}`, ...body, `Mở thẻ trên web để xác nhận: ${url}`, SENT].join('\n'), log: { cau, ket: 'thẻ' } }
}

const quyChe: McpTool<{ ma: string; ref: string; quyTrinh: string; loai: 'luat' | 'buoc'; dich: string; trangThai: 'dong-y' | 'tu-choi' }> = {
  name: 'chuan_bi_quy_che', title: 'Chuẩn bị nối quy chế với quy trình', kind: 'web-card', for: [AUD.QTQT],
  routes: [['GET', '/api/quy-che/:ma'], ['GET', '/api/quy-che/ung-vien']],
  input: { type: 'object', properties: { ma: str('Mã quy chế'), ref: str('Mã điều'), quyTrinh: str('Mã quy trình'), loai: { type: 'string', enum: ['luat', 'buoc'] },
    dich: str('Mã quy tắc hoặc bước đích (xem ứng viên của quy trình)'), trangThai: { type: 'string', enum: ['dong-y', 'tu-choi'], description: 'dong-y: nối điều với đích; tu-choi: bỏ nối' } },
    required: ['ma', 'ref', 'quyTrinh', 'loai', 'dich', 'trangThai'], additionalProperties: false },
  description: 'Chuẩn bị thẻ nối (hoặc bỏ nối) một điều quy chế với quy tắc hay bước của một quy trình bạn quản lý. Chỉ tạo thẻ trên web, chưa nối gì; bạn mở thẻ để xác nhận.',
  async run({ ma, ref, quyTrinh, loai, dich, trangThai }, c) {
    const p = await c.get<QuyCheDetailReply>(`/api/quy-che/${enc(ma)}`)
    if (p.status !== 200) return cannot(p, 'quy chế')
    const dieu = (p.body?.dieu ?? []).find((d) => d.ref === ref)
    if (!dieu) return no('Quy chế này không có điều đó.')
    const old = (dieu.lienKet ?? []).find((l) => l.loai === loai && l.quyTrinh === quyTrinh && l.dich === dich)
    const u = await c.get<QuyCheUngVienReply>(`/api/quy-che/ung-vien?quyTrinh=${enc(quyTrinh)}`)
    // The target may be gone (the route answers 404); a link can still be dismissed.
    const dismiss = u.status === 404 && old && trangThai === 'tu-choi'
    if (u.status !== 200 && !dismiss) return cannot(u, 'quy tắc và bước của quy trình')
    const cand = (dismiss ? [] : u.body?.items ?? []).find((x) => x.loai === loai && x.quyTrinh === quyTrinh && x.dich === dich)
    if (!cand && !(old && trangThai === 'tu-choi')) return no('Quy trình này không có quy tắc hay bước đó để nối.')
    if (old?.trangThai === trangThai) return no(`Điều này đã ở trạng thái ${trangThai === 'dong-y' ? 'đã nối' : 'đã bỏ nối'} với đích đó.`)
    return lay(c, { kind: 'quy-che', title: `${trangThai === 'dong-y' ? 'Nối' : 'Bỏ nối'} điều ${ref} của quy chế ${ma}`,
      lines: [
        { field: 'ref', label: 'Điều', after: `${ref} · ${dieu.tieuDe ?? ''}` },
        { field: 'loai', label: 'Loại đích', after: loai === 'luat' ? 'Quy tắc' : 'Bước' },
        { field: 'quyTrinh', label: 'Quy trình', after: quyTrinh },
        { field: 'dich', label: 'Đích', after: cand?.label ?? old?.nhan ?? dich },
        { field: 'trangThai', label: 'Trạng thái', before: old ? old.trangThai : 'chưa nối', after: trangThai }],
      calls: [{ method: 'POST', path: `/api/quy-che/${enc(ma)}/lien-ket`, body: { ref, loai, quyTrinh, dich, trangThai } }] }, `chuan_bi_quy_che ${idOf(ma)}`)
  },
}

const STATE = (h: unknown): string => (h ? 'ẩn' : 'hiện')
type QuyTrinhArgs = {
  hanhDong: string
  nhap?: string
  quyTrinh?: string
  jobId?: string
  ma?: string
  an?: boolean
  version?: number
  text?: string
  min?: number
}
const quyTrinh: McpTool<QuyTrinhArgs> = {
  name: 'chuan_bi_quy_trinh', title: 'Chuẩn bị việc về quy trình', kind: 'web-card', for: [AUD.QTQT],
  routes: [['GET', '/api/admin/canvas/nhap/:id'], ['GET', '/api/admin/processes/:key/deadletters'], ['GET', '/api/bai-hoc']],
  input: { type: 'object', properties: { hanhDong: { type: 'string', enum: ['trien-khai', 'thu-lai-viec-ket', 'an-bai-hoc', 'them-luat-bai-hoc'],
      description: 'trien-khai: chỉ trả đường dẫn mở bản nháp (bạn tự bấm Đưa vào sử dụng); thu-lai-viec-ket: chạy lại việc tự động bị kẹt; an-bai-hoc: ẩn hoặc hiện một lý do hay bị trả lại; them-luat-bai-hoc: ghi nhận quy tắc đã đưa vào sử dụng cho một lý do' },
    nhap: str('Mã bản nháp (trien-khai)', 100), quyTrinh: str('Mã quy trình'), jobId: str('Mã việc bị kẹt (thu-lai-viec-ket)', 100), ma: str('Mã của lý do'),
    an: { type: 'boolean', description: 'an-bai-hoc: true để ẩn, false để hiện lại; mặc định true' },
    version: { type: 'integer', minimum: 1, description: 'Phiên bản quy trình đã có quy tắc (them-luat-bai-hoc)' }, text: str('Câu quy tắc đã đưa vào bảng quy tắc (them-luat-bai-hoc)', 2000),
    min: { type: 'integer', minimum: 1, description: 'Số tiền từ đó quy tắc chặn (them-luat-bai-hoc)' } },
    required: ['hanhDong'], additionalProperties: false },
  description: 'Chuẩn bị việc về quy trình: mở bản nháp để bạn đưa vào sử dụng (trợ lý không tự làm việc này), thử lại việc tự động bị kẹt, ẩn một lý do hay bị trả lại hoặc ghi nhận quy tắc cho lý do đó. Chỉ tạo thẻ trên web, chưa làm gì.',
  async run(a, c) {
    const { hanhDong } = a
    if (hanhDong === 'trien-khai') {
      if (!a.nhap) return no('Hãy cho biết mã bản nháp (do soan_quy_trinh trả về).')
      const d = await c.get<CanvasNhapDetailReply>(`/api/admin/canvas/nhap/${enc(a.nhap)}`)
      if (d.status !== 200) return cannot(d, 'bản nháp')
      const name = d.body?.spec?.name ?? d.body?.spec?.ten
      return { text: `Bản nháp${name ? ` ${typed(sv(name, 'name'))}` : ''} chưa được đưa vào sử dụng. Trợ lý không tự làm việc này: mở bản nháp, kiểm tra rồi bấm Đưa vào sử dụng (làm trên web): ${c.link(`khung-ve?ban-nhap=${enc(a.nhap)}`)}`, log: { cau: `chuan_bi_quy_trinh trien-khai ${idOf(a.nhap)}` } }
    }
    if (!a.quyTrinh) return no('Hãy cho biết mã quy trình.')
    const cau = `chuan_bi_quy_trinh ${hanhDong} ${idOf(a.quyTrinh)}`
    if (hanhDong === 'thu-lai-viec-ket') {
      if (!a.jobId) return no('Hãy cho biết mã việc bị kẹt (xem quy_trinh_quan_tri, loai viec-ket).')
      const r = await c.get<DeadletterJob[]>(`/api/admin/processes/${enc(a.quyTrinh)}/deadletters`)
      if (r.status !== 200 || !Array.isArray(r.body)) return cannot(r, 'việc bị kẹt')
      const job = r.body.find((j) => j.id === a.jobId)
      if (!job) return no('Không thấy việc bị kẹt này (có thể đã chạy lại).')
      return lay(c, { kind: 'quy-trinh', title: `Thử chạy lại việc tự động bị kẹt của ${a.quyTrinh}`,
        lines: [{ field: 'quyTrinh', label: 'Quy trình', after: a.quyTrinh }, { field: 'buoc', label: 'Bước', after: job.elementName ?? job.elementId ?? 'không rõ' },
          { field: 'jobId', label: 'Mã việc', after: job.id }, ...(job.error ? [{ field: 'loi', label: 'Lỗi gần nhất', after: job.error }] : [])],
        calls: [{ method: 'POST', path: `/api/admin/deadletters/${enc(a.jobId)}/retry`, body: {} }] }, cau)
    }
    if (hanhDong !== 'an-bai-hoc' && hanhDong !== 'them-luat-bai-hoc') return no('Hành động cần chọn: trien-khai, thu-lai-viec-ket, an-bai-hoc hoặc them-luat-bai-hoc.')
    if (!a.ma) return no('Hãy cho biết mã của lý do (xem bai_hoc_quy_trinh).')
    const r = await c.get<BaiHocReply>(`/api/bai-hoc?quyTrinh=${enc(a.quyTrinh)}`)
    if (r.status !== 200) return cannot(r, 'lý do hay bị trả lại')
    if (r.body?.quyTrinh !== a.quyTrinh) return no('Không tìm thấy quy trình này.')
    if (!r.body.quanTri) return no('Bạn chỉ được xem lý do hay bị trả lại của quy trình này, chưa được xử lý.')
    const l = (r.body.items ?? []).find((x) => x.ma === a.ma)
    if (!l) return no('Không tìm thấy lý do này.')
    const lesson = { field: 'ma', label: 'Lý do', after: l.text ?? a.ma }
    if (hanhDong === 'an-bai-hoc') {
      const an = a.an !== false
      if (Boolean(l.hidden) === an) return no(`Lý do này đã ${an ? 'ẩn' : 'hiện'} rồi.`)
      return lay(c, { kind: 'quy-trinh', title: `${an ? 'Ẩn' : 'Hiện lại'} một lý do hay bị trả lại của ${a.quyTrinh}`,
        lines: [{ field: 'quyTrinh', label: 'Quy trình', after: a.quyTrinh }, lesson, { field: 'an', label: 'Trạng thái', before: STATE(l.hidden), after: STATE(an) }],
        calls: [{ method: 'POST', path: '/api/bai-hoc/an', body: { quyTrinh: a.quyTrinh, ma: a.ma, an } }] }, cau)
    }
    if (!r.body.reasonsTable) return no('Quy trình này chưa có bảng lý do để ghi quy tắc.')
    if (l.rule) return no('Lý do này đã có quy tắc chặn.')
    if (!l.proposal?.category?.id) return no('Lý do này chưa có quy tắc được đề xuất.')
    if (!a.version || !a.text || !a.min) return no('Hãy cho biết version, text (câu quy tắc đang dùng) và min (số tiền).')
    return lay(c, { kind: 'quy-trinh', title: `Ghi quy tắc cho một lý do hay bị trả lại của ${a.quyTrinh}`,
      lines: [{ field: 'quyTrinh', label: 'Quy trình', after: a.quyTrinh }, lesson, { field: 'category', label: 'Nhóm', after: l.proposal.category.label ?? l.proposal.category.id },
        { field: 'version', label: 'Phiên bản đã đưa vào sử dụng', after: String(a.version) }, { field: 'min', label: 'Từ số tiền', after: String(a.min) },
        { field: 'text', label: `Câu quy tắc (${MODEL})`, after: a.text }],
      calls: [{ method: 'POST', path: '/api/bai-hoc/luat', body: { quyTrinh: a.quyTrinh, ma: a.ma, version: a.version, text: a.text, category: l.proposal.category.id, min: a.min } }] }, cau)
  },
}

// The catalogue only: never a URL or a pasted manifest, and a plugin id is a path segment, so it is encoded.
const plugin: McpTool<{ hanhDong: string; id: string; phienBan?: string }> = {
  name: 'chuan_bi_plugin', title: 'Chuẩn bị việc về tiện ích', kind: 'web-card', for: [AUD.QTHT],
  routes: [['GET', '/api/admin/plugins'], ['GET', '/api/admin/plugins/catalog'], ['POST', '/api/admin/plugins/catalog/preview']],
  input: { type: 'object', properties: { hanhDong: { type: 'string', enum: ['cai', 'bat', 'tat', 'go'], description: 'cai: cài từ danh mục; bat/tat: bật hoặc tắt; go: gỡ (phải tắt và không quy trình nào dùng)' },
    id: str('Mã tiện ích', 29), phienBan: str('Phiên bản trong danh mục (cai); bỏ trống để lấy bản đầu tiên còn dùng được', 50) },
    required: ['hanhDong', 'id'], additionalProperties: false },
  description: 'Chuẩn bị thẻ cài tiện ích từ danh mục, bật, tắt hoặc gỡ tiện ích. Chỉ cài từ danh mục, không cài từ địa chỉ hay bản kê khai dán vào. Chỉ tạo thẻ trên web, chưa làm gì.',
  async run({ hanhDong, id, phienBan }, c) {
    const cau = `chuan_bi_plugin ${hanhDong} ${idOf(id)}`
    if (hanhDong === 'cai') {
      const cat = await c.get<PluginCatalogReply>('/api/admin/plugins/catalog')
      if (cat.status !== 200) return cannot(cat, 'danh mục tiện ích')
      const hits = (cat.body?.entries ?? []).filter((e) => e.id === id && (!phienBan || e.version === phienBan))
      const e = hits.find((x) => x.state === 'chua-cai' || x.state === 'co-ban-moi') ?? hits.find((x) => x.state !== 'bi-thu-hoi')
      if (!e) return no(hits.length ? `Phiên bản này đã bị thu hồi${hits[0].reason ? `: ${typed(sv(hits[0].reason))}` : ''}.` : 'Danh mục không có tiện ích này.')
      if (e.state === 'da-cai' || e.state === 'cu-hon') return no(e.state === 'da-cai' ? 'Tiện ích này đã cài đúng phiên bản đó.' : 'Không cài bản cũ hơn bản đang dùng; gỡ cài đặt trước.')
      const body = { id: e.id, version: e.version, catalog: e.catalog?.url }
      const p = await c.post<PluginCatalogPreviewReply>('/api/admin/plugins/catalog/preview', body)
      if (p.status !== 200) return no(refused(p.status) ?? `Chưa xem trước được: ${typed(sv(p.body?.message ?? ''))}`)
      const bad = [...(p.body?.problems ?? []), ...(p.body?.warnings ?? [])]
      if (bad.length) return no(`Chưa cài được, danh mục báo:\n${rows(bad, (m) => `- ${typed(sv(m))}`)}`)
      const m = p.body?.manifest ?? {}
      const list = (xs: ReadonlyArray<string | { id?: string; host?: string }> | undefined): string => (xs ?? []).map((x) => (x as { id?: string; host?: string } | null)?.id ?? (x as { host?: string } | null)?.host ?? x).join(', ') || 'không'
      const out = lay(c, { kind: 'plugin', title: `Cài tiện ích ${e.id} ${e.version} từ danh mục`,
        lines: [{ field: 'id', label: 'Tiện ích', after: `${e.id} · ${m.title ?? e.title ?? ''}` }, { field: 'version', label: 'Phiên bản', before: p.body?.upgrade?.from, after: e.version },
          { field: 'catalog', label: 'Danh mục', after: e.catalog?.name ?? e.catalog?.url ?? '' },
          { field: 'quyen', label: 'Quyền khai báo', after: `đọc ${list(m.operations?.flatMap((op) => op.reads) ?? m.reads)}; ghi ${list(m.operations?.flatMap((op) => op.writes) ?? m.writes)}; ra ngoài ${list(m.egress)}` },
          { field: 'luuY', label: 'Mật khẩu của tiện ích', after: 'Không hiện ở đây; cấp một lần trên trang tiện ích sau khi cài' },
          ...(p.body?.upgrade?.major ? [{ field: 'lon', label: 'Lưu ý', after: 'Nâng lên phiên bản lớn mới' }] : [])],
        calls: [{ method: 'POST', path: '/api/admin/plugins/catalog/install', body }] }, cau)
      out.text += `\nMật khẩu của tiện ích chỉ hiện một lần và không hiện ở đây. Sau khi cài, hãy cấp mật khẩu trên trang Tiện ích mở rộng (${c.link('plugin')}) rồi đưa cho bên chạy tiện ích để dùng.`
      return out
    }
    if (!['bat', 'tat', 'go'].includes(hanhDong)) return no('Hành động cần chọn: cai, bat, tat hoặc go.')
    const r = await c.get<AdminPluginRow[]>('/api/admin/plugins')
    if (r.status !== 200 || !Array.isArray(r.body)) return cannot(r, 'danh sách tiện ích')
    const p = r.body.find((x) => x.id === id)
    if (!p) return no('Không tìm thấy tiện ích này.')
    const used = (p.usedBy ?? []).map((u) => (typeof u === 'string' ? u : u?.name ?? u?.key ?? '?'))
    if (hanhDong === 'bat' && p.enabled) return no('Tiện ích này đang bật rồi.')
    if (hanhDong === 'tat' && !p.enabled) return no('Tiện ích này đang tắt rồi.')
    if (hanhDong === 'go' && p.enabled) return no('Hãy tắt tiện ích trước khi gỡ.')
    if (hanhDong === 'go' && used.length) return no(`Còn quy trình đang dùng tiện ích này: ${used.map((u) => typed(sv(u))).join(', ')}.`)
    const verb = { bat: 'Bật', tat: 'Tắt', go: 'Gỡ' }[hanhDong as 'bat' | 'tat' | 'go']
    return lay(c, { kind: 'plugin', title: `${verb} tiện ích ${id}`,
      lines: [{ field: 'id', label: 'Tiện ích', after: `${p.id} ${p.version ?? ''}`.trim() },
        ...(hanhDong === 'go' ? [{ field: 'tinhTrang', label: 'Trạng thái', before: 'đã cài', after: 'gỡ' }] : [{ field: 'tinhTrang', label: 'Trạng thái', before: p.enabled ? 'đang bật' : 'đang tắt', after: hanhDong === 'bat' ? 'bật' : 'tắt' }]),
        ...(used.length ? [{ field: 'dung', label: 'Quy trình đang dùng', after: used.join(', ') }] : [])],
      calls: [hanhDong === 'go' ? { method: 'DELETE', path: `/api/admin/plugins/${enc(id)}` } : { method: 'POST', path: `/api/admin/plugins/${enc(id)}/${hanhDong === 'bat' ? 'enable' : 'disable'}` }] }, cau)
  },
}

export const theQuyTrinhTools: McpTool[] = [quyChe, quyTrinh, plugin]
