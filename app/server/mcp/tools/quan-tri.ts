// SPDX-License-Identifier: Apache-2.0
// The MCP read tools for administrators and leaders: the data-link map, internal regulations, process administration and process outlines.
import { rows, idOf, typed, quoted, refused, REQUESTER } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import * as che from '../che.ts'
import type { CanvasEdge, CanvasGraph, CanvasNode } from '../../canvas/types.ts'
import type { AdminProcessRow, CanvasProcessReply, CanvasTemplateRow, DeadletterJob, LienThongAdminNguonReply, LienThongBanDoReply, LienThongCuaToiReply, LienThongPhieuReply, LienThongTaskReply, MaskOptions, McpTool, QuyCheDetailReply, QuyCheDieu, QuyCheListReply, QuyCheMoPhongFormReply, QuyCheMoPhongResultReply, QuyCheSoSanhReply, ThayDoiDetailReply, ThayDoiDuongDiReply, ThayDoiListReply, ToolLog, ToolResponse, ToolResult } from '../types.ts'

// A value the server read, masked for the chat (kind D becomes empty).
const sv = (v: unknown, key = 'text', label: unknown = key, opts?: MaskOptions): string => che.value(key, label, v, opts) as string ?? ''
const none = { type: 'object', properties: {}, additionalProperties: false } as const
const enc = encodeURIComponent
const fail = (r: ToolResponse, what: string): ToolResult => ({ text: refused(r.status) ?? `Không đọc được ${what}.`, isError: !refused(r.status) })
const str = (v: unknown, n: number): string => { const x = String(v ?? ''); return x.length > n ? x.slice(0, n) + '…' : x }
const days = (t: string): number => Math.max(0, Math.floor((Date.now() - Date.parse(t)) / 864e5))
// The oldest job's age; a job with no usable createTime is skipped, and no age at all leaves the clause out.
const oldest = (js: DeadletterJob[]): string => { const t = js.map((j) => Date.parse(j.createTime!)).filter(Number.isFinite); return t.length ? `lâu nhất ${days(new Date(Math.min(...t)).toISOString())} ngày, ` : '' }
const num = (n: number | undefined): string => Number(n).toLocaleString('vi-VN')
const need = (what: string): ToolResult => ({ text: `Hãy cho biết ${what}.` })
const WEB = 'xem đủ trên web'

const banDo: McpTool<{ muc?: string; viec?: string }> = {
  name: 'ban_do_lien_thong', title: 'Dữ liệu của các phòng', kind: 'read', for: 'anyone', // a task holder reads one proposal (viec); the routes decide the rest
  routes: [['GET', '/api/lien-thong/ban-do'], ['GET', '/api/lien-thong/phieu'], ['GET', '/api/lien-thong/cua-toi'], ['GET', '/api/admin/lien-thong/nguon'], ['GET', '/api/tasks/:id/lien-thong']],
  input: { type: 'object', properties: {
    muc: { type: 'string', enum: ['ban-do', 'phieu', 'cua-toi', 'nguon'], description: 'ban-do: nguồn và dữ liệu lệch; phieu: phiếu thay đổi dữ liệu; cua-toi: tệp bạn phụ trách; nguon: nguồn đã đăng ký (quản trị hệ thống)' },
    viec: { type: 'string', description: 'Mã việc xác nhận dữ liệu: giải thích đề xuất đang chờ bạn (quyết định làm trên web)' } }, additionalProperties: false },
  description: 'Dữ liệu các phòng ban đưa vào và chỗ chưa khớp: nguồn dữ liệu, dữ liệu lệch đang mở, phiếu thay đổi; truyền viec để xem một đề xuất xác nhận. Giá trị liên hệ được che.',
  async run({ muc = 'ban-do', viec } = {}, c) {
    if (viec) {
      const log = { cau: `ban_do_lien_thong viec ${idOf(viec)}` }
      const r = await c.get<LienThongTaskReply>(`/api/tasks/${enc(viec)}/lien-thong`)
      if (r.status !== 200) return { ...fail(r, 'đề xuất xác nhận'), log }
      const d = r.body
      const out = [`${typed(sv(d.title, 'title'))} · loại: ${d.loai ?? ''} · trạng thái: ${d.state ?? ''}`]
      if (d.conceptLabel) out.push(`Dữ liệu: ${d.conceptLabel}${d.entityLabel ? ` của ${typed(sv(d.entityLabel, 'title'))}` : ''}`)
      if (Array.isArray(d.values)) out.push(`${d.values.length} giá trị đang lệch nhau: ${d.values.map((v) => sv(v, 'value', d.conceptLabel ?? 'value', { concept: d.concept })).filter(Boolean).join(' / ')}`)
      const p = d.phieu
      if (p) {
        out.push(`Phiếu ${p.ma ?? ''}: ${p.thaoTac ?? ''} · nguồn ${p.nguon ?? p.view ?? ''} · trạng thái ${p.trangThai ?? ''}`)
        out.push(rows(p.truong ?? [], (f) => `- ${f.nhan ?? f.cot}: ${sv(f.cu, f.cot, f.nhan, { concept: f.khaiNiem }) || '…'} → ${sv(f.moi, f.cot, f.nhan, { concept: f.khaiNiem }) || '…'}`))
      }
      if (d.mapping) out.push(`Các cột: ${d.mapping.length}, nguồn ${d.nhan ?? ''} (${d.phong_ban ?? ''})`)
      out.push(`Quyết định làm trên web: ${c.link(`viec/${enc(viec)}`)}`)
      return { text: out.join('\n'), log }
    }
    const path = { 'ban-do': '/api/lien-thong/ban-do', phieu: '/api/lien-thong/phieu', 'cua-toi': '/api/lien-thong/cua-toi', nguon: '/api/admin/lien-thong/nguon' }[muc as 'ban-do' | 'phieu' | 'cua-toi' | 'nguon']
    if (!path) return need('mục cần xem: ban-do, phieu, cua-toi hoặc nguon')
    const log: ToolLog = { cau: `ban_do_lien_thong ${muc}` }
    const r = await c.get(path)
    if (r.status !== 200) return { ...fail(r, 'dữ liệu của các phòng'), log }
    const b = r.body ?? {}
    let text: string
    if (muc === 'ban-do') {
      const src = (b as LienThongBanDoReply).sources ?? []
      const open = (b as LienThongBanDoReply).open ?? []
      text = [`Nguồn dữ liệu: ${src.length}\n` + rows(src, (s) => `- ${typed(s.label)} · ${s.department ?? ''} · ${s.tep ? 'tệp' : 'đọc trực tiếp'} · ${s.records ?? 0} bản ghi, ${s.linked ?? 0} đã nối`),
        `Dữ liệu lệch / cần xác nhận đang mở: ${open.length}` + (open.length ? '\n' + rows(open, (o) => `- ${typed(sv(o.title, 'title'))} · ${o.unitName ?? 'quản trị'} · ${o.phieu ? `phiếu ${o.phieu.ma} ${o.phieu.trangThai}${o.phieu.quaHan ? ' (quá hạn)' : ''}` : 'chưa có phiếu'}`) : '')].join('\n\n')
      log.ket = String(src.length)
    } else if (muc === 'phieu') {
      const list = (b as LienThongPhieuReply).nguon ?? []
      const all = list.flatMap((s) => (s.phieu ?? []).map((p) => ({ s, p })))
      text = `Nguồn: ${list.length}, phiếu: ${all.length}\n` + rows(list, (s) => `- ${typed(s.nhan)} (${s.phongBan ?? ''}) · mức ${s.muc ?? ''} · ${s.apNgay ? 'áp ngay' : 'chờ xác nhận'} · ${(s.phieu ?? []).length} phiếu`)
        + (all.length ? '\n\nPhiếu:\n' + rows(all, ({ s, p }) => `- ${p.ma} · ${typed(s.nhan)} · ${p.thaoTac ?? ''} · ${p.trangThai ?? ''}${p.quaHan ? ' (quá hạn)' : ''}`) : '')
      log.ket = String(all.length)
    } else if (muc === 'cua-toi') {
      const list = (b as LienThongCuaToiReply).nguon ?? []
      text = list.length ? `Tệp bạn phụ trách: ${list.length}\n` + rows(list, (n) => `- ${typed(n.ten)} · ${n.phongBan ?? ''} · ${n.soDong ?? 0} dòng · ${n.dangKy ?? ''}`) : 'Bạn chưa phụ trách tệp dữ liệu nào.'
      log.ket = String(list.length)
    } else {
      const list = (b as LienThongAdminNguonReply).sources ?? []
      text = `Nguồn đã đăng ký: ${list.length}, nguồn chờ đăng ký: ${((b as LienThongAdminNguonReply).candidates ?? []).length}\n` + rows(list, (s) => `- ${typed(s.nhan)} · ${s.phong_ban ?? ''} · ${s.thuc_the ?? ''} · ${s.trang_thai ?? ''}${s.returned ? ' · đã bị trả lại' : ''}`)
      log.ket = String(list.length)
    }
    return { text, log }
  },
}

const QC_BUSY = 'Đang chạy một lần mô phỏng khác của bạn, hãy chờ nó xong rồi thử lại.'
const clauseLine = (d: QuyCheDieu): string => `- ${d.ref} · ${typed(d.tieuDe, 120)}${(d.lienKet ?? []).length ? ' · nối: ' + d.lienKet!.map((l) => `${l.quyTrinh} (${l.trangThai}${l.tinhTrang ? ', ' + l.tinhTrang : ''})`).join(', ') : ''}${d.moPhong ? ' · mô phỏng được' : ''}`

const quyChe: McpTool<{ loai: string; ma?: string; phienBan?: number; tu?: number; ref?: string; thayDoi?: Array<{ donVi: string; nguong?: number; hanMuc?: number }> }> = {
  name: 'quy_che', title: 'Quy chế nội bộ', kind: 'read', for: [AUD.BGD, AUD.QTQT],
  routes: [['GET', '/api/quy-che'], ['GET', '/api/quy-che/:ma'], ['GET', '/api/quy-che/:ma/so-sanh'], ['GET', '/api/quy-che/:ma/mo-phong'], ['POST', '/api/quy-che/:ma/mo-phong']],
  input: { type: 'object', properties: {
    loai: { type: 'string', enum: ['ds', 'chi-tiet', 'so-sanh', 'mo-phong'], description: 'ds: danh sách quy chế; chi-tiet: các điều và quy trình nối với chúng; so-sanh: khác biệt giữa hai phiên bản; mo-phong: chạy lại bảng quy tắc với ngưỡng khác' },
    ma: { type: 'string', description: 'Mã quy chế (từ loai = ds)' },
    phienBan: { type: 'integer', minimum: 1, description: 'Phiên bản (chi-tiet)' },
    tu: { type: 'integer', minimum: 1, description: 'Phiên bản cũ để so sánh (so-sanh)' },
    ref: { type: 'string', description: 'Mã điều cần mô phỏng (từ loai = chi-tiet)' },
    thayDoi: { type: 'array', maxItems: 50, items: { type: 'object', properties: { donVi: { type: 'string' }, nguong: { type: 'integer', minimum: 0 }, hanMuc: { type: 'integer', minimum: 0 } }, required: ['donVi'], additionalProperties: false },
      description: 'Ngưỡng hoặc hạn mức mới theo đơn vị; bỏ trống để xem biểu mẫu mô phỏng. Mô phỏng không ghi gì.' } },
    required: ['loai'], additionalProperties: false },
  description: 'Quy chế nội bộ: danh sách, từng điều và quy trình đang thực thi nó, so sánh phiên bản, và mô phỏng đổi ngưỡng (chạy lại bảng quy tắc trên dữ liệu năm nay, không ghi gì).',
  async run({ loai, ma, phienBan, tu, ref, thayDoi } = {} as { loai: string }, c) {
    const log: ToolLog = { cau: `quy_che ${loai} ${idOf(ma)}` }
    if (loai === 'ds') {
      const r = await c.get<QuyCheListReply>('/api/quy-che')
      if (r.status !== 200) return { ...fail(r, 'danh sách quy chế'), log }
      const items = r.body?.items ?? []
      log.ket = String(items.length)
      return { text: items.length ? `Quy chế: ${items.length}\n` + rows(items, (p) => `- mã: ${p.ma} · ${typed(p.ten)} · phiên bản ${p.phienBan} · ${p.soDieu} điều, ${p.chuaThucThi} chưa thực thi`) : 'Chưa có quy chế nào.', log }
    }
    if (!['chi-tiet', 'so-sanh', 'mo-phong'].includes(loai)) return need('loại cần xem: ds, chi-tiet, so-sanh hoặc mo-phong')
    if (!ma) return need('mã quy chế (xem loai = ds)')
    const base = `/api/quy-che/${enc(ma)}`
    if (loai === 'chi-tiet') {
      const r = await c.get<QuyCheDetailReply>(phienBan ? `${base}?phienBan=${enc(phienBan)}` : base)
      if (r.status !== 200) return { ...fail(r, 'quy chế'), log }
      const p = r.body
      log.ket = String((p.dieu ?? []).length)
      const quote = (p.dieu ?? []).slice(0, 5).map((d) => str(`${d.ref}: ${sv(d.noiDung, 'text')}`, 380)).join('\n')
      return { text: [`${typed(p.ten)} · phiên bản ${p.phienBan}/${(p.phienBans ?? []).length} · ${(p.dieu ?? []).length} điều, chưa thực thi: ${(p.chuaThucThi ?? []).length}`, rows(p.dieu ?? [], clauseLine),
        quote && quoted('Trích từ quy chế (5 điều đầu)', quote)].filter(Boolean).join('\n\n'), log }
    }
    if (loai === 'so-sanh') {
      const r = await c.get<QuyCheSoSanhReply>(tu ? `${base}/so-sanh?tu=${enc(tu)}` : `${base}/so-sanh`)
      if (r.status !== 200) return { ...fail(r, 'so sánh phiên bản'), log }
      const d = (r.body.dieu ?? []).filter((x) => x.status !== 'giu')
      log.ket = String(d.length)
      const label: Record<string, string> = { them: 'thêm', doi: 'đổi', bo: 'bỏ' }
      return { text: `Từ phiên bản ${r.body.tu} đến ${r.body.den}: ${d.length} điều khác\n` + rows(d, (x) => `- ${x.ref} · ${label[x.status] ?? x.status} · ${typed(x.tieuDe, 120)}${(x.anhHuong ?? []).length ? ' · ảnh hưởng: ' + x.anhHuong!.map((a) => `${a.key} (${a.dangChay} hồ sơ đang xử lý)`).join(', ') : ''}`), log }
    }
    // The simulation runs the deployed table on last year's data and writes nothing.
    if (!ref) return need('mã điều cần mô phỏng')
    const q = `?ref=${enc(ref)}`
    if (!Array.isArray(thayDoi)) {
      const r = await c.get<QuyCheMoPhongFormReply>(`${base}/mo-phong${q}`)
      if (r.status !== 200) return { ...fail(r, 'biểu mẫu mô phỏng'), log }
      const f = r.body
      return { text: `Mô phỏng điều ${f.ref} (năm ${f.nam}), đổi: ${(f.levers ?? []).join(', ')}\n` + rows(f.donVi ?? [], (u) => `- ${u.donVi} · ${typed(u.ten)} · ngưỡng ${num(u.nguong)} · hạn mức ${num(u.hanMuc)}`)
        + '\nGọi lại với thayDoi để chạy mô phỏng.', log }
    }
    const r = await c.post<QuyCheMoPhongResultReply>(`${base}/mo-phong`, { ref, thayDoi })
    if (r.status === 429) return { text: QC_BUSY, log }
    if (r.status === 422) return { text: 'Có quá nhiều đề nghị để mô phỏng, hãy thu hẹp thay đổi.', log }
    if (r.status === 400) return { text: 'Thông tin mô phỏng chưa hợp lệ: kiểm tra mã điều, đơn vị và số tiền.', log }
    if (r.status !== 200) return { ...fail(r, 'kết quả mô phỏng'), log }
    const s = r.body
    log.ket = String(s.doiCap ?? 0)
    return { text: [`Mô phỏng điều ${s.ref} năm ${s.nam}: ${s.soDeNghi} đề nghị, ${s.doiCap} đổi cấp duyệt (lên ${s.len}, về ${s.ve}), tổng ${num(s.tien)}, vượt định mức ${s.vuotDinhMuc}`,
      (s.theoThang ?? []).length ? 'Theo tháng:\n' + rows(s.theoThang!, (m) => `- ${m.thang}: lên ${m.len}, về ${m.ve}`) : '',
      (s.danhSach ?? []).length ? 'Đề nghị đổi cấp:\n' + rows(s.danhSach!, (x, i) => `- ${i + 1}. ${x.ngay} · ${x.donVi} · ${num(x.soTien)} · ${x.tu} → ${x.den}`) + '\n\n' + quoted(REQUESTER + ' (theo số thứ tự ở trên)', s.danhSach!.slice(0, 20).map((x, i) => `${i + 1}. ${str(sv(x.noiDung, 'title'), 80)}`).join('\n')) : '',
      'Đây chỉ là mô phỏng, chưa có gì bị thay đổi.'].filter(Boolean).join('\n\n'), log }
  },
}

const quyTrinhQuanTri: McpTool<{ loai: string; key?: string; tu?: number; den?: number; phienBan?: number }> = {
  name: 'quy_trinh_quan_tri', title: 'Quản trị quy trình', kind: 'read', for: [AUD.QTQT, AUD.BGD],
  routes: [['GET', '/api/admin/processes'], ['GET', '/api/admin/processes/:key/deadletters'], ['GET', '/api/thay-doi'], ['GET', '/api/thay-doi/:key'], ['GET', '/api/thay-doi/:key/duong-di']],
  input: { type: 'object', properties: {
    loai: { type: 'string', enum: ['ds', 'viec-ket', 'thay-doi', 'duong-di'], description: 'ds: quy trình bạn quản lý; viec-ket: việc tự động bị kẹt; thay-doi: tác động khi đổi phiên bản; duong-di: đường đi thực tế của hồ sơ' },
    key: { type: 'string', description: 'Mã quy trình' },
    tu: { type: 'integer', minimum: 1 }, den: { type: 'integer', minimum: 1 }, phienBan: { type: 'integer', minimum: 1 } },
    required: ['loai'], additionalProperties: false },
  description: 'Quản trị quy trình: danh sách quy trình, việc tự động bị kẹt (chỉ bước và số lượng), tác động khi đổi giữa hai phiên bản, và đường đi thực tế của hồ sơ.',
  async run({ loai, key, tu, den, phienBan } = {} as { loai: string }, c) {
    const log: ToolLog = { cau: `quy_trinh_quan_tri ${loai} ${idOf(key)}` }
    const k = key ? enc(key) : null
    if (loai === 'ds') {
      const r = await c.get<AdminProcessRow[]>('/api/admin/processes')
      if (r.status !== 200 || !Array.isArray(r.body)) return { ...fail(r, 'danh sách quy trình'), log }
      log.ket = String(r.body.length)
      return { text: r.body.length ? `Quy trình bạn quản lý: ${r.body.length}\n` + rows(r.body, (p) => `- ${p.key} · ${typed(p.name)} · phiên bản ${p.version} · đang xử lý ${p.running ?? 0} · nhóm quản lý: ${(p.managers ?? []).join(', ')}`) : 'Bạn chưa quản lý quy trình nào.', log }
    }
    if (loai === 'thay-doi' && !k) {
      const r = await c.get<ThayDoiListReply>('/api/thay-doi')
      if (r.status !== 200) return { ...fail(r, 'danh sách thay đổi'), log }
      const ps = r.body?.processes ?? []
      log.ket = String(ps.length)
      return { text: ps.length ? `Quy trình có thể so sánh: ${ps.length}\n` + rows(ps, (p) => `- ${p.key} · ${typed(p.name)} · phiên bản ${p.phienBan}, bản cũ: ${(p.phienBanCu ?? []).join(', ') || 'không'} · đang xử lý ${p.dangChay}`) : 'Không có quy trình nào để so sánh.', log }
    }
    if (!['viec-ket', 'thay-doi', 'duong-di'].includes(loai)) return need('loại cần xem: ds, viec-ket, thay-doi hoặc duong-di')
    if (!k) return need('mã quy trình (xem loai = ds)')
    if (loai === 'viec-ket') {
      const r = await c.get<DeadletterJob[]>(`/api/admin/processes/${k}/deadletters`)
      if (r.status !== 200 || !Array.isArray(r.body)) return { ...fail(r, 'việc bị kẹt'), log }
      log.ket = String(r.body.length)
      if (!r.body.length) return { text: 'Không có việc tự động nào bị kẹt.', log }
      // The exception text is left out: it can carry data.
      const by = new Map<string, DeadletterJob[]>()
      for (const j of r.body) { const s = j.elementName ?? j.elementId ?? 'không rõ'; by.set(s, [...(by.get(s) ?? []), j]) }
      return { text: `Việc tự động bị kẹt: ${r.body.length}\n` + rows([...by], ([s, js]) => `- bước ${typed(s, 80)}: ${js.length} việc, ${oldest(js)}mã ${js.slice(0, 3).map((j) => String(j.id).slice(0, 8)).join(', ')}`) + '\nThử lại việc kẹt làm trên trang quản lý.', log }
    }
    if (loai === 'thay-doi') {
      const q = [tu && `tu=${enc(tu)}`, den && `den=${enc(den)}`].filter(Boolean).join('&')
      const r = await c.get<ThayDoiDetailReply>(`/api/thay-doi/${k}${q ? '?' + q : ''}`)
      if (r.status === 400) return { text: 'Hai phiên bản chưa hợp lệ, hoặc quy trình mới có một phiên bản.', log }
      if (r.status !== 200) return { ...fail(r, 'tác động thay đổi'), log }
      const d = r.body
      const st: Record<string, string> = { them: 'thêm', bo: 'bỏ', doi: 'đổi', giu: 'giữ' }
      const changed = (d.buoc ?? []).filter((b) => b.trangThai !== 'giu')
      log.ket = String(changed.length)
      return { text: [`${typed(d.name)}: phiên bản ${d.truoc?.phienBan ?? '?'} → ${d.sau?.phienBan ?? '?'} · đang xử lý ${(d.dangChay as { tong?: number } | null)?.tong ?? d.dangChay ?? 0}${d.limited ? ' (chưa đếm hết)' : ''}`,
        changed.length ? 'Bước thay đổi:\n' + rows(changed, (b) => `- ${typed(b.ten, 80)} · ${st[b.trangThai] ?? b.trangThai} · đang chờ ${b.dangCho ?? 0}`) : 'Các bước không đổi.',
        (d.luat ?? []).length ? `Quy tắc đổi: ${d.luat!.length}` : '', (d.quyChe ?? []).length ? `Điều quy chế bị ảnh hưởng: ${d.quyChe!.length}` : ''].filter(Boolean).join('\n\n'), log }
    }
    const r = await c.get<ThayDoiDuongDiReply>(`/api/thay-doi/${k}/duong-di${phienBan ? `?phienBan=${enc(phienBan)}` : ''}`)
    if (r.status !== 200) return { ...fail(r, 'đường đi của hồ sơ'), log }
    const d = r.body
    log.ket = String((d.canh ?? []).length)
    return { text: [`${typed(d.name)} (phiên bản ${d.phienBan}): ${d.soHoSo} hồ sơ, ${d.soXong} đã xong${d.limited ? ' (chỉ đếm phần đầu)' : ''}`,
      'Đường đi hay gặp:\n' + rows(d.canh ?? [], (e) => `- ${typed(e.tuTen, 60)} → ${typed(e.denTen, 60)}: ${e.so}${e.thietKe ? '' : ' (ngoài thiết kế)'}`),
      (d.chuaDi ?? []).length ? 'Đường thiết kế chưa ai đi:\n' + rows(d.chuaDi!, (e) => `- ${typed(e.tuTen, 60)} → ${typed(e.denTen, 60)}`) : '',
      (d.lapLai ?? []).length ? 'Bước bị lặp:\n' + rows(d.lapLai!, (e) => `- ${typed(e.ten, 60)}: ${e.soHoSo} hồ sơ`) : ''].filter(Boolean).join('\n\n'), log }
  },
}

const KIND_LABEL: Record<string, string> = { start: 'bắt đầu', lookup: 'tra cứu dữ liệu', rule: 'bảng quy tắc', branch: 'chia trường hợp', approval: 'duyệt', approvalTask: 'duyệt', staff: 'cán bộ bổ sung dữ liệu', revise: 'người gửi bổ sung',
  screening: 'nhận xét trước khi duyệt', issue: 'cấp văn bản', issueTask: 'cấp văn bản', write: 'ghi dữ liệu', plugin: 'tiện ích', end: 'kết thúc' }

type OutlineNodeProps = {
  groups?: string[] | null
  groupFrom?: string | null
  fields?: unknown[]
  table?: string
  rows?: unknown[]
  otherwise?: boolean
  view?: string
  op?: string
  plugin?: string
}

// The outline of a graph in steps order from the start; never the graph's JSON.
function outline(g: CanvasGraph): string[] {
  const nodes = new Map((g.nodes ?? []).map((n) => [n.id, n]))
  const out = new Map<string, CanvasEdge[]>()
  for (const e of g.edges ?? []) out.set(e.source, [...(out.get(e.source) ?? []), e])
  const order: CanvasNode[] = []
  const seen = new Set<string>()
  const queue = (g.nodes ?? []).filter((n) => n.kind === 'start').map((n) => n.id)
  while (queue.length) {
    const id = queue.shift()!
    if (seen.has(id) || !nodes.has(id)) continue
    seen.add(id); order.push(nodes.get(id)!)
    for (const e of out.get(id) ?? []) queue.push(e.target)
  }
  for (const n of g.nodes ?? []) if (!seen.has(n.id)) order.push(n)
  const name = (id: string): string => typed(nodes.get(id)?.name || nodes.get(id)?.id || id, 80)
  const tables = new Map((g.tables ?? []).map((t) => [t.key, t]))
  return order.map((n, i) => {
    const p: OutlineNodeProps = n.props as OutlineNodeProps ?? {}
    const bits = [KIND_LABEL[n.kind] ?? n.kind]
    if (p.groups?.length) bits.push(`người duyệt: ${p.groups.join(', ')}`)
    if (p.groupFrom) bits.push('người duyệt chọn theo dữ liệu hồ sơ')
    if (p.fields?.length) bits.push(`${p.fields.length} trường`)
    if (n.kind === 'rule') bits.push(`bảng quy tắc: ${typed(tables.get(p.table!)?.name ?? p.table ?? '', 80)}`)
    if (n.kind === 'branch') bits.push(`${(p.rows ?? []).length} trường hợp${p.otherwise ? ' và trường hợp còn lại' : ''}`)
    if (n.kind === 'write') bits.push(`ghi vào ${p.view} (${p.op})`)
    if (n.kind === 'plugin') bits.push(`tiện ích ${p.plugin}`)
    if (n.timer) bits.push('có hẹn giờ')
    const next = (out.get(n.id) ?? []).map((e) => `${e.port && e.port !== 'out' ? e.port + ' → ' : ''}${name(e.target)}`)
    return `${i + 1}. ${name(n.id)} · ${bits.join(' · ')}${next.length ? ` · sau đó: ${next.join('; ')}` : ''}`
  })
}

const moTaQuyTrinh: McpTool<{ key?: string; mau?: string }> = {
  name: 'mo_ta_quy_trinh', title: 'Mô tả quy trình', kind: 'read', for: [AUD.QTQT],
  routes: [['GET', '/api/admin/canvas/process/:key'], ['GET', '/api/admin/canvas/templates'], ['GET', '/api/admin/canvas/templates/:id']],
  input: { type: 'object', properties: { key: { type: 'string', description: 'Mã quy trình đã đưa vào sử dụng' }, mau: { type: 'string', description: 'Mã mẫu quy trình (từ danh sách mẫu)' } }, additionalProperties: false },
  description: 'Mô tả bằng lời một quy trình đã đưa vào sử dụng (key) hoặc một mẫu (mau): các bước theo thứ tự, ai duyệt, quy tắc, tra cứu và ghi dữ liệu. Không đưa ra dữ liệu gốc của sơ đồ; để trống để xem danh sách mẫu.',
  async run({ key, mau } = {}, c) {
    const log: ToolLog = { cau: `mo_ta_quy_trinh ${idOf(key ?? mau)}` }
    if (!key && !mau) {
      const r = await c.get<CanvasTemplateRow[]>('/api/admin/canvas/templates')
      if (r.status !== 200 || !Array.isArray(r.body)) return { ...fail(r, 'danh sách mẫu'), log }
      log.ket = String(r.body.length)
      return { text: r.body.length ? `Mẫu quy trình: ${r.body.length}\n` + rows(r.body, (t) => `- mẫu: ${t.id} · ${typed(t.name)} · ${typed(t.description, 150)}`) : 'Chưa có mẫu quy trình nào.', log }
    }
    const r = await c.get<CanvasProcessReply>(key ? `/api/admin/canvas/process/${enc(key)}` : `/api/admin/canvas/templates/${enc(mau!)}`)
    if (r.status !== 200 || !r.body?.graph) return { ...fail(r, 'quy trình'), log }
    const g = r.body.graph
    const p = g.process ?? {}
    const steps = outline(g)
    log.ket = String(steps.length)
    return { text: [`${typed(p.name || p.key)} (${p.key ?? ''})${key ? ` · phiên bản ${r.body.version ?? '?'}, đang xử lý ${r.body.running ?? 0}` : ' · mẫu'}`,
      p.description ? typed(p.description, 300) : '', (p.managers ?? []).length ? `Nhóm quản lý: ${p.managers.join(', ')}` : '', (p.starters ?? []).length ? `Người được gửi: ${p.starters!.join(', ')}` : '',
      (g.lookups ?? []).length ? `Tra cứu dữ liệu: ${g.lookups.map((l) => l.view ?? l.name).join(', ')}` : '', 'Các bước:\n' + rows(steps, (s) => s)].filter(Boolean).join('\n\n'), log }
  },
}

export const quanTriTools: McpTool[] = [banDo, quyChe, quyTrinhQuanTri, moTaQuyTrinh]
