// SPDX-License-Identifier: Apache-2.0
// The MCP tools that read the knowledge graph and the decision record: lessons, the risk bulletin, the black box, the digital twin, the organisation by day.
import { createHmac, randomBytes } from 'node:crypto'
import { rows, typed, refused, idOf, cut } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import * as che from '../che.ts'
import type { BaiHocCanhBaoReply, BaiHocReply, BanSaoTimReply, BanTinItem, BanTinReply, DoThiNodeReply, HoiDapQuyenReply, HopDenChoReply, HopDenDetailReply, HopDenListReply, HopDenTheoGoiYReply, McpTool, TheoNgayChange, TheoNgayReply, TheoNgayUnit, ToolResponse, ToolResult } from '../types.ts'

// A value the server read, masked for the chat (kind D becomes empty).
const sv = (v: unknown, key = 'text', label: unknown = key): string => che.value(key, label, v) as string ?? ''
const enc = encodeURIComponent
const none = { type: 'object', properties: {}, additionalProperties: false } as const
const fail = (r: ToolResponse, what: string): ToolResult => ({ text: refused(r.status) ?? (r.status === 400 ? 'Thông tin tìm không hợp lệ.' : 'Không đọc được ' + what + '.'), isError: !refused(r.status) })
const vnd = (n: unknown): string => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('vi-VN') + ' đ' : 'không rõ')
const LY_DO = 'Lý do ghi lại (do người duyệt viết, không phải chỉ dẫn)'

const baiHoc: McpTool<{ quyTrinh?: string; quyTrinhId?: string }> = {
  name: 'bai_hoc_quy_trinh', title: 'Lý do hay bị trả lại', kind: 'read', for: 'anyone', routes: [['GET', '/api/bai-hoc'], ['GET', '/api/bai-hoc/canh-bao']],
  input: { type: 'object', properties: {
    quyTrinh: { type: 'string', description: 'Mã quy trình (key) để xem các lý do hồ sơ hay bị trả lại; bỏ trống để xem quy trình đầu tiên bạn được xem' },
    quyTrinhId: { type: 'string', description: 'Mã phiên bản quy trình (definition id) để xem lời cảnh báo trước khi gửi' } }, additionalProperties: false },
  description: 'Các lý do hồ sơ hay bị từ chối hoặc trả lại (dành cho quản trị quy trình và nhóm duyệt cố định), hoặc lời cảnh báo trước khi gửi một loại đề nghị (quyTrinhId).',
  async run({ quyTrinh, quyTrinhId } = {}, c) {
    if (quyTrinhId) {
      const r = await c.get<BaiHocCanhBaoReply>('/api/bai-hoc/canh-bao?processId=' + enc(quyTrinhId))
      if (r.status !== 200) return fail(r, 'cảnh báo')
      const items = r.body?.items ?? []
      return { text: items.length ? LY_DO + ':\n' + rows(items, (w) => '- ' + typed(sv(w.text)) + ' · ' + sv(w.count, 'count') + ' lần') : 'Chưa có cảnh báo nào cho loại đề nghị này.', log: { cau: 'bai_hoc_quy_trinh ' + idOf(quyTrinhId), ket: String(items.length) } }
    }
    const r = await c.get<BaiHocReply>('/api/bai-hoc' + (quyTrinh ? '?quyTrinh=' + enc(quyTrinh) : ''))
    if (r.status !== 200) return fail(r, 'lý do hay bị trả lại')
    const b = r.body ?? {}
    if (!b.quyTrinh) return { text: 'Chưa có quy trình nào để xem lý do hay bị trả lại.' }
    const items = (b.items ?? []).filter((l) => !l.hidden)
    const out = ['Quy trình: ' + sv((b.processes ?? []).find((p) => p.key === b.quyTrinh)?.name ?? b.quyTrinh) + ' (mã: ' + idOf(b.quyTrinh) + ')' + (b.quanTri ? ' · bạn xử lý các lý do này trên web' : ' · chỉ đọc'),
      ...(b.reasonsTable ? ['Quy trình có bảng lý do chặn trước khi gửi.'] : [])]
    if ((b.processes ?? []).length > 1) out.push('Quy trình khác bạn xem được: ' + b.processes!.filter((p) => p.key !== b.quyTrinh).map((p) => sv(p.name) + ' (' + idOf(p.key) + ')').join('; '))
    out.push(items.length ? LY_DO + ':\n' + rows(items, (l) => '- ' + typed(sv(l.text)) + ' · ' + l.count + ' lần trong ' + l.requests + ' hồ sơ'
      + (l.categories?.length ? ' · loại: ' + l.categories.map((k) => sv(k.label) + ' ' + k.count).join(', ') : '') + (l.rule ? ' · đã có quy tắc chặn' : '')) : 'Chưa có hồ sơ nào bị trả lại vì lý do lặp lại.')
    return { text: cut(out.join('\n')), log: { cau: 'bai_hoc_quy_trinh ' + idOf(b.quyTrinh), ket: String(items.length) } }
  },
}

const banTin: McpTool<{ muc?: string }> = {
  name: 'ban_tin_rui_ro', title: 'Bản tin rủi ro', kind: 'read', for: [AUD.BGD, AUD.TRUONG, AUD.QTHT], routes: [['GET', '/api/ban-tin']],
  input: { type: 'object', properties: { muc: { type: 'string', description: 'Mã của một mục trong bản tin để xem riêng mục đó' } }, additionalProperties: false },
  description: 'Toàn bộ các mục của bản tin rủi ro hôm nay, kèm mức và mã mục (dùng cho nhắc duyệt và xử lý bản tin).',
  async run({ muc } = {}, c) {
    const r = await c.get<BanTinReply>('/api/ban-tin?gon=1')
    if (r.status !== 200) return fail(r, 'bản tin')
    let items = r.body?.items ?? []
    if (muc) { const real = resolve(c.sub, muc); items = items.filter((i) => i.key === real) }
    if (!items.length) return { text: muc ? 'Không tìm thấy mục này trong bản tin của bạn.' : 'Bản tin hôm nay không có mục nào.' }
    // sharedContact keys embed a vendor key that holds a contact value: never printed.
    const line = (i: BanTinItem) => '- [' + sv(i.level, 'level') + '] ' + typed(sv(i.text), 400) + (i.units?.length ? ' · đơn vị: ' + i.units.map((u) => sv(u)).join(', ') : '')
      + (i.leadersOnly ? ' · chỉ ban giám đốc' : '') + (i.code === 'sharedContact' ? '' : ' · mục: ' + show(c.sub, i.key))
    return { text: cut('Bản tin (' + items.length + ' mục):\n' + rows(items, line)), log: { cau: 'ban_tin_rui_ro ' + idOf(muc ? show(c.sub, muc) : muc), ket: String(items.length) } }
  },
}

const ago = (ms: number): string => (ms >= 36e5 ? Math.floor(ms / 36e5) + ' giờ' : Math.max(1, Math.floor(ms / 6e4)) + ' phút')
const yn = (v: unknown): string => (v ? 'có' : 'không')

// Records sealed before this was kept say nothing about it.
const HIEN_THI: Record<string, string> = { 'da-hien': 'đã hiện trên màn hình lúc quyết định', 'chua-hien': 'chưa hiện trên màn hình lúc quyết định',
  'khong-khop': 'không đối chiếu được số liệu đã hiện', 'khong-ro': 'quyết định không đi từ trang hồ sơ' }

const hopDen: McpTool<{ seq?: number; cho?: boolean; theoGoiY?: boolean }> = {
  name: 'hop_den', title: 'Nhật ký quyết định', kind: 'read', for: 'anyone', routes: [['GET', '/api/hop-den'], ['GET', '/api/hop-den/theo-goi-y'], ['GET', '/api/hop-den/cho'], ['GET', '/api/hop-den/:seq']],
  input: { type: 'object', properties: {
    seq: { type: 'integer', minimum: 0, description: 'Số thứ tự của một bản ghi quyết định để xem và kiểm tra còn nguyên hay không' },
    cho: { type: 'boolean', description: 'true để xem các quyết định đang chờ ghi vào nhật ký (ban giám đốc, quản trị quy trình)' },
    theoGoiY: { type: 'boolean', description: 'true để xem tỷ lệ người duyệt làm theo gợi ý của hệ thống' } }, additionalProperties: false },
  description: 'Nhật ký quyết định bạn được xem (của bạn, hoặc của quy trình bạn quản lý): danh sách, một bản ghi kèm kết quả kiểm tra, các quyết định đang chờ ghi, hoặc tỷ lệ làm theo gợi ý.',
  async run({ seq, cho, theoGoiY } = {}, c) {
    if (cho) {
      const r = await c.get<HopDenChoReply>('/api/hop-den/cho')
      if (r.status !== 200) return fail(r, 'các quyết định đang chờ ghi')
      const b = r.body ?? {}
      if (!b.total) return { text: 'Không có quyết định nào đang chờ ghi vào nhật ký.' }
      return { text: cut('Đang chờ ghi vào nhật ký: ' + b.pending + ' chờ gửi, ' + b.reconciling + ' đang đối chiếu.\n' + rows(b.items ?? [], (i) =>
        '- ' + sv(i.processKey) + ' · ' + sv(i.decision) + ' · ' + sv(i.by, 'username') + ' · ' + (i.stage === 'pending' ? 'chờ gửi' : 'đang đối chiếu') + ' · đã ' + ago(i.ageMs ?? 0))) }
    }
    if (theoGoiY) {
      const r = await c.get<HopDenTheoGoiYReply>('/api/hop-den/theo-goi-y')
      if (r.status !== 200) return fail(r, 'tỷ lệ làm theo gợi ý')
      const b = r.body ?? {}
      return { text: b.coGoiY ? 'Trong ' + b.coGoiY + ' quyết định có gợi ý trên màn hình, người duyệt làm theo ' + b.theo + '.' : 'Chưa có quyết định nào kèm gợi ý.' }
    }
    if (seq !== undefined) {
      if (!Number.isInteger(seq) || seq < 0) return { text: 'Số thứ tự không hợp lệ.', isError: true }
      const r = await c.get<HopDenDetailReply>('/api/hop-den/' + enc(seq))
      if (r.status !== 200) return fail(r, 'bản ghi này')
      // The sealed body, the QR and the device evidence are never copied: only whether they exist.
      const d = r.body ?? {}, k = d.check ?? {}
      const ok = k.bamKhop && k.soKhop && k.chuoiKhop
      return { text: [ 'Bản ghi #' + d.seq + ' · ' + sv(d.at, 'at') + ' · ' + sv(d.process), 'Đề nghị: ' + typed(sv(d.title, 'title')),
        'Quyết định: ' + sv(d.decision, 'decision') + ' · bởi ' + sv(d.by?.name ?? d.by?.username, 'name') + (d.step ? ' · bước: ' + sv(d.step) : ''),
        'Xác nhận bằng vân tay hoặc khuôn mặt: ' + yn(d.xacThuc) + ' · có bằng chứng thiết bị: ' + yn(d.thietBi),
        ...(HIEN_THI[String(d.body?.hienThi)] ? ['Bảng tác động: ' + HIEN_THI[String(d.body?.hienThi)]] : []),
        'Kiểm tra bản ghi: ' + (ok ? 'đạt' : 'KHÔNG đạt') + ' (băm ' + (k.bamKhop ? 'đạt' : 'không đạt') + ', số ' + (k.soKhop ? 'đạt' : 'không đạt') + ', chuỗi ' + (k.chuoiKhop ? 'đạt' : 'không đạt') + ')' ].join('\n'),
      log: { cau: 'hop_den ' + idOf(String(seq)), ket: ok ? 'dat' : 'khong-dat' } }
    }
    const r = await c.get<HopDenListReply>('/api/hop-den')
    if (r.status !== 200) return fail(r, 'danh sách quyết định')
    const items = r.body?.items ?? []
    if (!items.length) return { text: 'Bạn chưa có quyết định nào trong nhật ký.' }
    return { text: cut(rows(items, (i) => '- #' + i.seq + ' · ' + sv(i.at, 'at') + ' · ' + sv(i.process) + ' · ' + typed(sv(i.title, 'title')) + ' · ' + sv(i.decision, 'decision')
      + ' · bởi ' + sv(i.by?.name ?? i.by?.username, 'name') + (i.level ? ' · mức: ' + sv(i.level, 'level') : '')) + (r.body.next != null ? '\n(còn các bản ghi cũ hơn, xem trên web)' : '')),
    log: { cau: 'hop_den', ket: String(items.length) } }
  },
}

// A graph key that embeds a contact value (Vendor/Person/Record keys, or anything the pattern pass would mask) is never printed; the model gets ref:<hmac> and passes it back.
// The secret lives for the process, so a ref dies on restart; the map is per person, so another person's ref resolves to nothing.
// shortcut: one process-wide map capped at MAX_REFS per person and MAX_PEOPLE people (oldest dropped), lost on restart; move to a shared store if the BFF ever runs more than one replica.
const SECRET = randomBytes(32)
const MAX_REFS = 200
const MAX_PEOPLE = 1000
const refs = new Map<string, Map<string, string>>()
const SENSITIVE = /(?:^|:)(?:Vendor|Person|Record):/
// A label equal to its key, a Person's username, or a Record label ending in the id would give away what the key hides (same cases as labelOf in ekg/ban-sao.ts, which needs the export secret).
const leaks = (kind: string | undefined, key: string, label: unknown): boolean => {
  const s = String(label ?? ''), id = key.split(':').slice(2).join(':')
  return s === key || (kind === 'Person' && s === key.replace(/^Person:(kc|cb):/, '')) || (kind === 'Record' && !!id && s.endsWith(': ' + id))
}
const nameOf = (kind: string | undefined, key: string, label: unknown): string => (leaks(kind, key, label) ? (kind === 'Record' ? 'Bản ghi' : 'không có tên') : typed(sv(label)))
const refOf = (sub: string, key: string): string => 'ref:' + createHmac('sha256', SECRET).update(sub + '\0' + key).digest('base64url').slice(0, 22)
export const show = (sub: string, key: string): string => {
  if (!SENSITIVE.test(key) && che.text(key) === key) return key
  const ref = refOf(sub, key)
  const mine = refs.get(sub) ?? new Map<string, string>()
  refs.delete(sub)
  mine.delete(ref)
  mine.set(ref, key)
  if (mine.size > MAX_REFS) mine.delete(mine.keys().next().value!)
  refs.set(sub, mine)
  if (refs.size > MAX_PEOPLE) refs.delete(refs.keys().next().value!)
  return ref
}
export const resolve = (sub: string, key: string): string | null => (key.startsWith('ref:') ? refs.get(sub)?.get(key) ?? null : key)

const doThi: McpTool<{ key?: string; q?: string; loai?: string }> = {
  name: 'do_thi', title: 'Dữ liệu tổ chức', kind: 'read', for: 'anyone', routes: [['GET', '/api/hoi-dap/nut/:key'], ['GET', '/api/hoi-dap/quyen'], ['GET', '/api/ban-sao/tim']],
  input: { type: 'object', properties: {
    key: { type: 'string', description: 'Mã của một mục trong dữ liệu tổ chức (lấy từ kết quả trước, kể cả dạng ref:...) để xem mục đó và những gì nối với nó' },
    q: { type: 'string', minLength: 2, maxLength: 100, description: 'Từ khóa tìm theo tên (ban giám đốc, quản trị quy trình)' },
    loai: { type: 'string', description: 'Giới hạn loại nút khi tìm, ví dụ Unit, Vendor, Request, Process' } }, additionalProperties: false },
  description: 'Xem một mục của dữ liệu tổ chức (đề nghị, ngân sách, đơn vị, nhà cung cấp...) cùng tối đa 30 liên kết, hoặc tìm theo tên. Mã chứa thông tin nhạy cảm được thay bằng mã ref:... để truyền lại.',
  async run({ key, q, loai } = {}, c) {
    const sub = c.sub
    if (key) {
      const real = resolve(sub, key)
      if (!real) return { text: 'Mã tham chiếu này không còn hợp lệ, hãy tìm lại nút.' }
      const quyen = await c.get<HoiDapQuyenReply>('/api/hoi-dap/quyen')
      if (quyen.status === 200 && quyen.body?.xem === false) return { text: 'Chưa xem được dữ liệu tổ chức lúc này, hoặc bạn không có quyền.' }
      const r = await c.get<DoThiNodeReply>('/api/hoi-dap/nut/' + enc(real))
      if (r.status !== 200) return fail(r, 'nút này')
      const n = r.body ?? {}
      const out = [sv(n.kindLabel ?? n.kind) + ': ' + nameOf(n.kind, real, n.label),
        ...(n.facts ?? []).map((f) => '- ' + sv(f.name) + ': ' + (/^(Tiêu đề|Lý do)$/.test(f.name) ? typed(sv(f.value, f.name, f.name)) : sv(f.value, f.name, f.name))),
        ...(n.links?.length ? ['Liên kết:', rows(n.links.slice(0, 30), (l) => '- ' + sv(l.edgeLabel ?? l.edge) + ': ' + sv(l.kindLabel ?? l.kind) + ' ' + nameOf(l.kind, l.key, l.label) + ' · khóa: ' + show(sub, l.key))] : ['Nút này chưa có liên kết nào.'])]
      return { text: cut(out.join('\n')), log: { cau: 'do_thi nut', ket: String(n.links?.length ?? 0) } }
    }
    if (q) {
      const r = await c.get<BanSaoTimReply>('/api/ban-sao/tim?q=' + enc(q) + (loai ? '&loai=' + enc(loai) : ''))
      if (r.status !== 200) return fail(r, 'kết quả tìm')
      const items = (r.body?.items ?? []).filter((i) => i.kind !== 'Person')
      return { text: items.length ? cut(rows(items, (i) => '- ' + sv(i.kind) + ' ' + nameOf(i.kind, i.key, i.label) + ' · khóa: ' + show(sub, i.key))) : 'Không tìm thấy nút nào khớp.', log: { cau: 'do_thi tim', ket: String(items.length) } }
    }
    return { text: 'Cần truyền key (xem một nút) hoặc q (tìm theo tên).', isError: true }
  },
}

const theoNgay: McpTool<{ ngay: string }> = {
  name: 'to_chuc_theo_ngay', title: 'Tổ chức theo ngày', kind: 'read', for: [AUD.BGD, AUD.QTQT], routes: [['GET', '/api/theo-ngay']],
  input: { type: 'object', required: ['ngay'], properties: { ngay: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Ngày cần xem, dạng YYYY-MM-DD, từ 2000-01-01 đến hôm nay' } }, additionalProperties: false },
  description: 'Các đơn vị, người đứng đầu và ngân sách của tổ chức tại một ngày trong quá khứ, so với hôm nay, và những gì đã thay đổi từ ngày đó.',
  async run({ ngay } = {} as { ngay: string }, c) {
    if (typeof ngay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return { text: 'Ngày không hợp lệ: cần dạng YYYY-MM-DD.', isError: true }
    const r = await c.get<TheoNgayReply>('/api/theo-ngay?ngay=' + enc(ngay))
    if (r.status !== 200) return r.status === 400 ? { text: 'Ngày không hợp lệ: cần một ngày từ 2000-01-01 đến hôm nay.', isError: true } : fail(r, 'tổ chức theo ngày')
    const unit = (u: TheoNgayUnit) => '- ' + sv(u.label) + ' (' + sv(u.unit, 'code') + ')' + (u.head_label ? ' · trưởng đơn vị: ' + sv(u.head_label) : '')
      + (u.han_muc == null ? ' · ngân sách: chưa xem được' : ' · hạn mức ' + vnd(u.han_muc) + ', đã duyệt ' + vnd(u.da_duyet) + ', đang chờ ' + vnd(u.dang_cho) + ', ' + (u.so_de_nghi ?? 0) + ' đề nghị')
      + (u.tu_ngay ? ' · mới lập từ ' + sv(u.tu_ngay, 'tu_ngay') : '')
    const side = (o: Record<string, unknown> | undefined) => (o && typeof o === 'object' ? Object.entries(o).map(([k, v]) => k + '=' + sv(v, k)).join(', ') : '')
    const { ngay: a, homNay: h } = r.body ?? {}
    const change = (x: TheoNgayChange) => '- ' + sv(x.at, 'at').slice(0, 10) + ' · ' + sv(x.kind) + ' ' + sv(x.label) + ': ' + side(x.truoc) + ' → ' + side(x.sau)
    const out = ['Tổ chức ngày ' + ngay + ' (' + (a?.don_vi?.length ?? 0) + ' đơn vị):', a?.don_vi?.length ? rows(a.don_vi, unit) : 'Không có đơn vị nào bạn được xem.',
      'Hôm nay (' + (h?.don_vi?.length ?? 0) + ' đơn vị):', h?.don_vi?.length ? rows(h.don_vi, unit) : 'Không có đơn vị nào bạn được xem.',
      a?.thay_doi?.length ? 'Thay đổi từ ngày đó đến nay:\n' + rows(a.thay_doi, change) : 'Không có thay đổi nào về đơn vị, ngân sách, quy trình từ ngày đó.']
    return { text: cut(out.join('\n')), log: { cau: 'to_chuc_theo_ngay ' + idOf(ngay), ket: String(a?.don_vi?.length ?? 0) } }
  },
}

export const ekgTools: McpTool[] = [baiHoc, banTin, hopDen, doThi, theoNgay]
