// SPDX-License-Identifier: Apache-2.0
// The system administrator's read tools (service health, people and units, plugins). No secret, e-mail or config value is ever printed.
import { rows, idOf, refused, typed } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import * as che from '../che.ts'
import type { AdminPluginRow, AdminStatusReply, MaskOptions, McpTool, PluginCatalogReply, PluginUsedBy, RoleAdminReply, RoleRow, ToolResponse, ToolResult, UnitsReply, UserRow, UsersReply } from '../types.ts'

// A value the server read, masked for the chat (kind D becomes empty).
const sv = (v: unknown, key = 'text', label: unknown = key, opts?: MaskOptions): unknown => che.value(key, label, v, opts) ?? ''
const none = { type: 'object', properties: {}, additionalProperties: false } as const
const enc = encodeURIComponent
const fail = (r: ToolResponse, what: string): ToolResult => ({ text: refused(r.status) ?? `Không đọc được ${what}.`, isError: !refused(r.status) })
const NOT_ADMIN = 'Chỉ quản trị hệ thống được xem phần này.'
const label = (name: unknown): string => typed(sv(name, 'name'))
const ty = (v: unknown): string => typed(sv(v))
const PAGE = 20 // rows the users route returns per page

const sucKhoe: McpTool<Record<string, never>> = {
  name: 'suc_khoe_he_thong', title: 'Sức khỏe hệ thống', kind: 'read', for: [AUD.QTHT], routes: [['GET', '/api/admin/status']], input: none,
  description: 'Tình trạng các dịch vụ lõi (định danh, cổng API, dữ liệu, quy trình, lưu trữ, AI), hàng đợi ký quyết định và webhook.',
  async run(_, c) {
    const r = await c.get<AdminStatusReply>('/api/admin/status')
    if (r.status !== 200 || !r.body) return fail(r, 'tình trạng hệ thống')
    const { services = [], hopDen, webhook } = r.body
    const out = ['Dịch vụ:\n' + rows(services, (s) => `- ${label(s.label ?? s.id)}: ${s.off ? 'chưa bật' : s.ok ? 'ổn' : 'lỗi'} · ${Number(s.ms) || 0} ms${s.note ? ` · ${sv(s.note)}` : ''}`)]
    if (hopDen) out.push(`Hàng đợi ký quyết định: chờ ${Number(hopDen.pending) || 0}, đang đối soát ${Number(hopDen.reconciling) || 0}${hopDen.oldestAt ? `, cũ nhất từ ${sv(hopDen.oldestAt)}` : ''}`)
    if (webhook) out.push(`Webhook: ${webhook.on ? 'bật' : 'tắt'}${webhook.on ? `; chờ gửi ${Number(webhook.pending) || 0}, lỗi ${Number(webhook.failed) || 0}` : webhook.note ? ` · ${sv(webhook.note)}` : ''}`)
    return { text: out.join('\n\n'), log: { cau: 'suc_khoe_he_thong', ket: `${services.filter((s) => !s.ok).length} lỗi` } }
  },
}

const KINDS = ['nguoi', 'don-vi', 'vai-tro']
const nguoiVaDonVi: McpTool<{ loai?: string; q?: string; trang?: number }> = {
  name: 'nguoi_va_don_vi', title: 'Người và đơn vị', kind: 'read', for: 'anyone',
  routes: [['GET', '/api/users'], ['GET', '/api/units'], ['GET', '/api/role-admin'], ['GET', '/api/roles']],
  input: { type: 'object', properties: {
    loai: { type: 'string', enum: KINDS, description: 'nguoi (tài khoản), don-vi, hoặc vai-tro (nhãn vai trò; ai cũng xem được). Mặc định vai-tro.' },
    q: { type: 'string', maxLength: 100, description: 'Chỉ cho loai = nguoi: tìm theo tên đăng nhập hoặc tên' },
    trang: { type: 'integer', minimum: 1, description: 'Chỉ cho loai = nguoi: số trang' } }, additionalProperties: false },
  description: 'Vai trò (nhãn, ai cũng xem được); người, đơn vị và số người giữ vai trò (chỉ quản trị hệ thống). Không hiện e-mail.',
  async run({ loai = 'vai-tro', q, trang } = {}, c) {
    if (!KINDS.includes(loai)) return { text: 'loai phải là nguoi, don-vi hoặc vai-tro.', isError: true }
    const log = (n: number) => ({ cau: `nguoi_va_don_vi ${loai}`, ket: String(n) })
    if (loai === 'vai-tro' && !(c.user?.roles ?? []).includes(AUD.QTHT)) {
      const r = await c.get<RoleRow[]>('/api/roles')
      if (r.status !== 200 || !Array.isArray(r.body)) return fail(r, 'vai trò')
      return { text: r.body.length ? rows(r.body, (x) => `- ${x.ma}: ${label(x.ten)}${x.phong_ban ? ` (${label(x.phong_ban)})` : ''}`) : 'Chưa có vai trò nào.', log: log(r.body.length) }
    }
    if (!(c.user?.roles ?? []).includes(AUD.QTHT)) return { text: NOT_ADMIN }
    if (loai === 'vai-tro') {
      const r = await c.get<RoleAdminReply>('/api/role-admin')
      if (r.status !== 200 || !Array.isArray(r.body?.rows)) return fail(r, 'vai trò')
      const kind: Record<string, string> = { unit: 'trưởng đơn vị', system: 'hệ thống', custom: 'tự tạo' }
      return { text: rows(r.body.rows, (x) => `- ${x.ma}: ${label(x.ten)} · ${kind[x.kind] ?? x.kind} · ${x.holders ?? 'không rõ'} người giữ`), log: log(r.body.rows.length) }
    }
    if (loai === 'don-vi') {
      const r = await c.get<UnitsReply>('/api/units')
      if (r.status !== 200 || !Array.isArray(r.body?.rows)) return fail(r, 'đơn vị')
      return { text: r.body.rows.length ? rows(r.body.rows, (u) => `- ${u.ma}: ${label(u.ten)} · vai trò trưởng: ${u.role ? sv(u.role) : 'chưa có'} · ${(u.approvers ?? []).length} người duyệt · ${Number(u.members) || 0} thành viên${u.locked ? ` · bị khóa: ${sv(u.locked)}` : ''}${u.roleMissing ? ' · thiếu vai trò' : ''}`) : 'Chưa có đơn vị nào.', log: log(r.body.rows.length) }
    }
    const qs = [q ? `q=${enc(q)}` : '', trang ? `page=${enc(trang)}` : ''].filter(Boolean).join('&')
    const [r, roles] = await Promise.all([c.get<UsersReply>(`/api/users${qs ? `?${qs}` : ''}`), c.get<RoleRow[]>('/api/roles')])
    if (r.status !== 200 || !Array.isArray(r.body?.rows)) return fail(r, 'danh sách người')
    const names = new Map((roles.status === 200 && Array.isArray(roles.body) ? roles.body : []).map((x) => [x.ma, x.ten]))
    // The e-mail and the Keycloak id of a row are never printed.
    const line = (u: UserRow) => `- ${sv(u.username, 'username')} · ${label(`${u.lastName ?? ''} ${u.firstName ?? ''}`.trim() || u.username)} · ${u.unit ? `đơn vị: ${sv(u.unit)}` : 'chưa có đơn vị'}${u.title ? ` · ${label(u.title)}` : ''} · ${u.enabled ? 'đang dùng' : 'đã khóa'} · vai trò: ${(u.roles ?? []).map((m) => label(names.get(m) ?? m)).join(', ') || 'không có'}`
    const total = Number(r.body.total) || r.body.rows.length
    const more = r.body.rows.length >= PAGE ? `\nCòn nữa: gọi lại với trang=${(Number(trang) || 1) + 1}` : ''
    return { text: `Tổng ${total} người.\n` + (r.body.rows.length ? rows(r.body.rows, line) + more : 'Không có ai khớp.'), log: log(r.body.rows.length) }
  },
}

const used = (u: PluginUsedBy): string => (typeof u === 'string' ? u : u?.name ?? u?.key ?? u?.process ?? '?')
const RUN: Record<string, string> = { done: 'xong', failed: 'lỗi', rejected: 'bị từ chối' }
const danhMucPlugin: McpTool<{ id?: string }> = {
  name: 'danh_muc_plugin', title: 'Danh mục tiện ích', kind: 'read', for: [AUD.QTHT], routes: [['GET', '/api/admin/plugins'], ['GET', '/api/admin/plugins/catalog']],
  input: { type: 'object', properties: { id: { type: 'string', maxLength: 29, description: 'Mã tiện ích để xem chi tiết một tiện ích đã cài' } }, additionalProperties: false },
  description: 'Tiện ích đã cài (trạng thái, nguồn, quyền khai báo, quy trình đang dùng, lần chạy gần đây, phiên bản bị thu hồi) và tiện ích trong danh mục. Không hiện khóa bí mật hay giá trị cấu hình.',
  async run({ id } = {}, c) {
    const [inst, cat] = await Promise.all([c.get<AdminPluginRow[]>('/api/admin/plugins'), c.get<PluginCatalogReply>('/api/admin/plugins/catalog')])
    if (inst.status !== 200 || !Array.isArray(inst.body)) return fail(inst, 'danh sách tiện ích')
    const list = id ? inst.body.filter((p) => p.id === id) : inst.body
    if (id && !list.length) return { text: 'Không tìm thấy tiện ích này.' }
    // Only counts and the last outcome of a run: a run row can carry request ids and inputs.
    const plugin = (p: AdminPluginRow) => {
      const m = p.manifest ?? {}
      const runs = Array.isArray(p.runs) ? p.runs : []
      const revoked = p.revokedRuns
      return `- ${idOf(p.id)} ${sv(p.version)} · ${label(m.title ?? p.id)} · nguồn: ${sv(p.source?.kind)} · ${p.enabled ? 'đang bật' : `đang tắt${p.disabled_reason ? `: ${ty(p.disabled_reason)}` : ''}`}`
        + (id ? `\n  quyền khai báo: đọc ${(m.operations?.flatMap((op) => op.reads) ?? m.reads ?? []).map((x) => idOf(x.id)).join(', ') || 'không'}; ghi ${(m.operations?.flatMap((op) => op.writes) ?? m.writes ?? []).map((x) => idOf(x.id)).join(', ') || 'không'}; ra ngoài ${(m.egress ?? []).map((h) => sv((h as { host?: string } | null)?.host ?? h)).join(', ') || 'không'}` : '')
        + `\n  quy trình đang dùng: ${(p.usedBy ?? []).map((u) => ty(used(u))).join(', ') || 'không'}`
        + `\n  lần chạy gần đây: ${runs.length}${runs[0] ? `, lần cuối: ${RUN[runs[0].outcome] ?? '?'}` : ''}`
        + (revoked === null ? '\n  chưa kiểm tra được phiên bản bị thu hồi' : revoked?.count ? `\n  CẢNH BÁO: ${revoked.count}${revoked.truncated ? '+' : ''} lần chạy dùng phiên bản bị thu hồi (${(revoked.requestIds ?? []).length} hồ sơ)` : '')
    }
    const out = [list.length ? 'Tiện ích đã cài:\n' + rows(list, plugin) : 'Chưa cài tiện ích nào.']
    const entries = cat.status === 200 ? (cat.body?.entries ?? []).filter((e) => !id || e.id === id) : null
    if (entries?.length) out.push('Trong danh mục:\n' + rows(entries, (e) => `- ${idOf(e.id)} ${sv(e.version)} · ${label(e.title ?? e.id)} · ${sv(e.state)}${e.reason ? ` (${ty(e.reason)})` : ''}`))
    else if (!entries) out.push('Không đọc được danh mục tiện ích.')
    return { text: out.join('\n\n'), log: { cau: `danh_muc_plugin ${idOf(id)}`, ket: String(list.length) } }
  },
}

export const heThongTools: McpTool[] = [sucKhoe, nguoiVaDonVi, danhMucPlugin]
