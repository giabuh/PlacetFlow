// SPDX-License-Identifier: Apache-2.0
// Web-card tools for the organisation: people, units, roles (chuan_bi_to_chuc) and the name and words (chuan_bi_cau_hinh).
// A card only lays the change out; the person confirms it on the web. A password is never set from the chat.
import { typed, idOf, refused } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import * as che from '../che.ts'
import { DEFAULT_TERMS, validateConfig } from '../../org/terms.ts'
import { ORG_NAME, mayConfigure } from '../../org/config.ts'
import type { ConfigResponse, TermKey } from '../../org/types.ts'
import type { McpTool, RoleAdminReply, ToolCtx, ToolLog, ToolResponse, ToolResult, UnitsReply, UserRow, UsersReply, WebCardCallInput, WebCardKind, WebCardLineInput } from '../types.ts'

const enc = encodeURIComponent
const NOTE = 'Lý do (do trợ lý soạn)'
const WAIT = 'Chưa làm gì cả. Thẻ hết hạn sau 30 phút.'
const PASSWORD = /m[aậ]t\s*kh[aẩ]u|password|passwd|pwd/i
const str = (v: string) => ({ type: 'string' as const, description: v })
const list = (a: string[] | undefined): string => (a?.length ? a.join(', ') : '(trống)')

// The answer for a card: lines are masked here for the chat only; the card keeps full values for the person's own screen.
function laid(c: ToolCtx, kind: WebCardKind, title: string, lines: WebCardLineInput[], calls: WebCardCallInput[], log: ToolLog): ToolResult {
  const { url } = c.webCard.put({ kind, title, lines, calls })
  const show = (field: string | undefined, label: string, v: unknown): string => typed(String(che.value(field!, label, v) ?? ''), 120)
  const body = lines.map((l) => `- ${l.label}: ${l.before === undefined ? '' : `${show(l.field, l.label, l.before)} → `}${show(l.field, l.label, l.after)}`)
  return { text: [`${title}`, ...body, `Mở để xem và xác nhận: ${url}`, WAIT].join('\n'), log }
}
const no = (text: string, ket: string, cau: string): ToolResult => ({ text, log: { cau, ket } })
const fail = (r: ToolResponse, what: string): ToolResult => ({ text: refused(r.status) ?? `Không đọc được ${what}.`, isError: !refused(r.status) })

// The route pages by 20 and Keycloak's search is fuzzy, so walk the pages for the exact username (at most 10 pages).
async function findUser(c: ToolCtx, name: string): Promise<{ u?: UserRow; r?: ToolResponse<UsersReply> }> {
  for (let page = 1; page <= 10; page++) {
    const r = await c.get<UsersReply>(`/api/users?q=${enc(name)}${page > 1 ? `&page=${page}` : ''}`)
    if (r.status !== 200) return { r }
    const rows = r.body?.rows ?? []
    const u = rows.find((x) => x.username === name)
    if (u) return { u }
    // The route drops service accounts from a page, so a short page is not the last one: go by the total.
    if (page * 20 >= (r.body?.total ?? 0)) break
  }
  return {}
}
const unseen = (n: string): string => `Không tìm thấy chính xác tên đăng nhập ${typed(n, 60)}. Hãy cho đúng tên đăng nhập.`

type ToChucArgs = {
  doiTuong: string
  hanhDong: string
  taiKhoan?: string
  ho?: string
  ten?: string
  email?: string
  vaiTro?: string[]
  donVi?: string
  chucVu?: string
  ma?: string
  nguoiDuyet?: string[]
  phongBan?: string
  lyDo?: string
}

const toChuc: McpTool<ToChucArgs> = {
  name: 'chuan_bi_to_chuc', title: 'Chuẩn bị thay đổi tổ chức', kind: 'web-card', for: [AUD.QTHT],
  routes: [['GET', '/api/users'], ['GET', '/api/units'], ['GET', '/api/role-admin']],
  description: 'Chuẩn bị tạo hoặc sửa người dùng, đơn vị, vai trò, hoặc khóa/mở khóa tài khoản. Chưa làm gì cho đến khi người dùng mở liên kết và xác nhận trên web. Không đặt được mật khẩu: việc đó làm trên trang Người và đơn vị.',
  input: { type: 'object', properties: {
    doiTuong: { type: 'string', enum: ['nguoi', 'don-vi', 'vai-tro'] },
    hanhDong: { type: 'string', enum: ['tao', 'sua', 'khoa', 'mo-khoa'], description: 'khoa và mo-khoa chỉ dùng cho nguoi' },
    taiKhoan: str('Tên đăng nhập (nguoi)'), ho: str('Họ và tên đệm (nguoi)'), ten: str('Tên (nguoi) hoặc tên hiển thị (don-vi, vai-tro)'),
    email: str('Email (nguoi)'), vaiTro: { type: 'array', items: { type: 'string' }, description: 'Danh sách mã vai trò người đó giữ sau khi lưu (nguoi)' },
    donVi: str('Mã đơn vị của người (nguoi)'), chucVu: str('Chức vụ trong đơn vị (nguoi)'),
    ma: str('Mã đơn vị hoặc mã vai trò (sua; tao đơn vị có thể bỏ trống)'), nguoiDuyet: { type: 'array', items: { type: 'string' }, description: 'Tên đăng nhập những người duyệt của đơn vị' },
    phongBan: str('Phòng ban của vai trò (vai-tro)'), lyDo: str('Lý do, tối đa 300 ký tự') },
    required: ['doiTuong', 'hanhDong'], additionalProperties: false },
  async run(a, c) {
    const cau = `chuan_bi_to_chuc ${idOf(a.doiTuong)} ${idOf(a.hanhDong)}`
    if (Object.keys(a).some((k) => PASSWORD.test(k))) return no(`Không đặt mật khẩu qua trò chuyện. Hãy đặt trên trang Người và đơn vị: ${c.link('nguoi-dung')}`, 'đòi mật khẩu', cau)
    const { doiTuong: dt, hanhDong: hd } = a
    const note: WebCardLineInput[] = a.lyDo ? [{ field: 'lyDo', label: NOTE, after: String(a.lyDo).slice(0, 300) }] : []
    const need = <K extends keyof ToChucArgs>(...ks: K[]): K | undefined => ks.find((k) => !String(a[k] ?? '').trim())
    if (dt !== 'nguoi' && hd !== 'tao' && hd !== 'sua') return no('Đơn vị và vai trò chỉ tạo hoặc sửa, không khóa được.', 'sai hành động', cau)

    if (dt === 'nguoi') {
      const [us, ro] = await Promise.all([c.get<UnitsReply>('/api/units'), c.get<RoleAdminReply>('/api/role-admin')])
      for (const r of [us, ro]) if (r.status !== 200) return fail(r, 'danh sách đơn vị và vai trò')
      const units = us.body?.rows ?? []
      const known = new Set((ro.body?.rows ?? []).map((r) => r.ma))
      const managed = new Set(units.filter((u) => u.role && !u.locked).map((u) => u.role!))
      if (!a.taiKhoan) return no('Thiếu tên đăng nhập (taiKhoan).', 'thiếu taiKhoan', cau)
      if (a.donVi && !units.some((u) => u.ma === a.donVi)) return no(`Không có đơn vị ${typed(a.donVi, 60)}.`, 'không có đơn vị', cau)
      const bad = (a.vaiTro ?? []).filter((r) => !known.has(r) || managed.has(r))
      if (bad.length) return no(`Vai trò không dùng được: ${bad.slice(0, 10).map((r) => typed(r, 60)).join(', ')}. Vai trò người duyệt của đơn vị đổi ở trang đơn vị.`, 'vai trò sai', cau)
      const { u, r } = await findUser(c, a.taiKhoan)
      if (r) return fail(r, 'danh sách người dùng')

      if (hd === 'tao') {
        if (u) return no(`Tên đăng nhập ${typed(a.taiKhoan, 60)} đã có.`, 'đã có', cau)
        const miss = need('ho', 'ten', 'email')
        if (miss) return no(`Thiếu ${{ ho: 'họ', ten: 'tên', email: 'email' }[miss]}.`, 'thiếu trường', cau)
        if (a.donVi && !a.chucVu?.trim()) return no('Người thuộc đơn vị cần có chức vụ (chucVu).', 'thiếu chức vụ', cau)
        const body: Record<string, unknown> = { username: a.taiKhoan, firstName: a.ten!.trim(), lastName: a.ho!.trim(), email: a.email!.trim(), roles: a.vaiTro ?? [],
          ...(a.donVi && { unit: a.donVi, title: a.chucVu!.trim() }) }
        const lines: WebCardLineInput[] = [['username', 'Tên đăng nhập'], ['lastName', 'Họ'], ['firstName', 'Tên'], ['email', 'Email'], ['roles', 'Vai trò'], ['unit', 'Đơn vị'], ['title', 'Chức vụ']]
          .filter(([f]) => body[f] !== undefined).map(([field, label]) => ({ field, label, after: Array.isArray(body[field]) ? list(body[field] as string[]) : body[field] as string }))
        return laid(c, 'to-chuc', 'Thêm người dùng', [...lines, ...note], [{ method: 'POST', path: '/api/users', body }], { cau, ket: 'thẻ' })
      }
      if (!u) return no(unseen(a.taiKhoan), 'không thấy', cau)
      const pathOf = `/api/users/${enc(u.id)}`
      if (hd === 'khoa' || hd === 'mo-khoa') {
        const on = hd === 'mo-khoa'
        if (!on && a.taiKhoan === c.user?.username) return no('Không thể tự khóa tài khoản của mình.', 'tự khóa', cau)
        if (u.enabled === on) return no(`Tài khoản này ${on ? 'đang hoạt động' : 'đã khóa'} rồi.`, 'đã ở trạng thái', cau)
        const lines = [{ field: 'enabled', label: 'Trạng thái', before: on ? 'Đã khóa' : 'Đang hoạt động', after: on ? 'Đang hoạt động' : 'Đã khóa' }]
        return laid(c, 'to-chuc', on ? 'Mở khóa tài khoản' : 'Khóa tài khoản', [...lines, ...note], [{ method: 'POST', path: `${pathOf}/enabled`, body: { enabled: on } }], { cau, ket: 'thẻ' })
      }
      if (!a.email?.trim() && !u.email?.trim()) return no('Người này chưa có email, cần cho email (email) mới lưu được.', 'thiếu email', cau)
      if (a.donVi && !a.chucVu?.trim() && !u.title?.trim()) return no('Người thuộc đơn vị cần có chức vụ (chucVu).', 'thiếu chức vụ', cau)
      const kept = (u.roles ?? []).filter((r) => managed.has(r)) // the server keeps these whatever is sent
      const body: Record<string, unknown> = { firstName: a.ten?.trim() || u.firstName, lastName: a.ho?.trim() || u.lastName, email: a.email?.trim() || u.email,
        roles: a.vaiTro ? [...new Set([...a.vaiTro, ...kept])] : u.roles ?? [], had: u.roles ?? [], ...(a.donVi && { unit: a.donVi, title: a.chucVu?.trim() || u.title }) }
      const lines: WebCardLineInput[] = ([['lastName', 'Họ', u.lastName], ['firstName', 'Tên', u.firstName], ['email', 'Email', u.email], ['roles', 'Vai trò', list(u.roles)], ['had', 'Vai trò lúc soạn thẻ này', undefined], ['unit', 'Đơn vị', u.unit ?? ''], ['title', 'Chức vụ', u.title ?? '']] as Array<[string, string, string | undefined]>)
        .filter(([f]) => body[f] !== undefined).map(([field, label, before]) => ({ field, label, before, after: Array.isArray(body[field]) ? list(body[field] as string[]) : body[field] as string }))
      return laid(c, 'to-chuc', 'Sửa người dùng', [...lines, ...note], [{ method: 'PUT', path: pathOf, body }], { cau, ket: 'thẻ' })
    }

    if (dt === 'don-vi') {
      const us = await c.get<UnitsReply>('/api/units')
      if (us.status !== 200) return fail(us, 'danh sách đơn vị')
      const units = us.body?.rows ?? []
      const cur = units.find((x) => x.ma === a.ma)
      let ids: UserRow[] | undefined
      if (a.nguoiDuyet) {
        const names = [...new Set(a.nguoiDuyet)].slice(0, 10)
        const found: UserRow[] = []
        for (const n of names) {
          const { u, r } = await findUser(c, n)
          if (r) return fail(r, 'danh sách người dùng')
          const already = cur?.approvers?.some((x) => x.id === u?.id || x.username === n) // only a newly added approver is checked, as the route does
          if (!u || (u.enabled === false && !already)) return no(`Không dùng được ${typed(n, 60)} làm người duyệt (không tìm thấy chính xác hoặc đã khóa). Hãy cho đúng tên đăng nhập.`, 'người duyệt sai', cau)
          found.push(u)
        }
        ids = found
      }
      const after = ids && list(ids.map((u) => u.username))
      if (hd === 'tao') {
        if (need('ten')) return no('Thiếu tên đơn vị (ten).', 'thiếu ten', cau)
        if (a.ma && units.some((x) => x.ma === a.ma)) return no(`Mã ${typed(a.ma, 60)} đã được dùng.`, 'trùng mã', cau)
        const body = { ten: a.ten!.trim(), approvers: (ids ?? []).map((u) => u.id), ...(a.ma && { ma: a.ma }) }
        const lines: WebCardLineInput[] = [{ field: 'ten', label: 'Tên đơn vị', after: body.ten }, ...(a.ma ? [{ field: 'ma', label: 'Mã', after: a.ma }] : []), { field: 'approvers', label: 'Người duyệt', after: after ?? '(trống)' }]
        return laid(c, 'to-chuc', 'Thêm đơn vị', [...lines, ...note], [{ method: 'POST', path: '/api/units', body }], { cau, ket: 'thẻ' })
      }
      if (!cur) return no('Không tìm thấy đơn vị này.', 'không thấy', cau)
      if (ids && cur.locked) return no('Người duyệt của đơn vị này đổi ở vai trò của từng người, trang Người và đơn vị; không đổi ở đây được.', 'đơn vị khóa', cau)
      const body = { ten: a.ten?.trim() || cur.ten, ...(ids && { approvers: ids.map((u) => u.id) }) }
      const lines: WebCardLineInput[] = [{ field: 'ten', label: 'Tên đơn vị', before: cur.ten, after: body.ten },
        ...(ids ? [{ field: 'approvers', label: 'Người duyệt', before: list((cur.approvers ?? []).map((x) => x.username)), after } as WebCardLineInput] : [])]
      return laid(c, 'to-chuc', 'Sửa đơn vị', [...lines, ...note], [{ method: 'PUT', path: `/api/units/${enc(cur.ma)}`, body }], { cau, ket: 'thẻ' })
    }

    const ro = await c.get<RoleAdminReply>('/api/role-admin')
    if (ro.status !== 200) return fail(ro, 'danh sách vai trò')
    const cur = (ro.body?.rows ?? []).find((x) => x.ma === a.ma)
    if (hd === 'tao') {
      if (need('ten')) return no('Thiếu tên vai trò (ten).', 'thiếu ten', cau)
      const body = { ten: a.ten!.trim(), phong_ban: a.phongBan?.trim() ?? '' }
      const lines = [{ field: 'ten', label: 'Tên vai trò', after: body.ten }, { field: 'phong_ban', label: 'Phòng ban', after: body.phong_ban || '(trống)' }]
      return laid(c, 'to-chuc', 'Thêm vai trò', [...lines, ...note], [{ method: 'POST', path: '/api/role-admin', body }], { cau, ket: 'thẻ' })
    }
    if (!cur) return no('Không tìm thấy vai trò này.', 'không thấy', cau)
    if (cur.kind === 'unit') return no('Vai trò của đơn vị đổi tên ở trang đơn vị.', 'vai trò đơn vị', cau)
    const body = { ten: a.ten?.trim() || cur.ten, phong_ban: a.phongBan?.trim() ?? cur.phong_ban ?? '' }
    const lines = [{ field: 'ten', label: 'Tên vai trò', before: cur.ten, after: body.ten }, { field: 'phong_ban', label: 'Phòng ban', before: cur.phong_ban || '(trống)', after: body.phong_ban || '(trống)' }]
    return laid(c, 'to-chuc', 'Sửa vai trò', [...lines, ...note], [{ method: 'PUT', path: `/api/role-admin/${enc(cur.ma)}`, body }], { cau, ket: 'thẻ' })
  },
}

const cauHinh: McpTool<{ tenToChuc?: string; tu?: Record<string, string>; lyDo?: string }> = {
  name: 'chuan_bi_cau_hinh', title: 'Chuẩn bị đổi tên và từ ngữ của tổ chức', kind: 'web-card', for: [AUD.BGD, AUD.QTHT],
  routes: [['GET', '/api/config']],
  description: 'Chuẩn bị đổi tên tổ chức hoặc các từ ngữ dùng trong ứng dụng (ví dụ hồ sơ, đơn vị). Đổi cho cả tổ chức. Chưa làm gì cho đến khi người dùng xác nhận trên web.',
  input: { type: 'object', properties: {
    tenToChuc: str('Tên tổ chức mới'),
    tu: { type: 'object', description: `Từ muốn đổi: khóa là một trong ${Object.keys(DEFAULT_TERMS).join(', ')}, giá trị là từ mới`, additionalProperties: { type: 'string' } },
    lyDo: str('Lý do, tối đa 300 ký tự') }, additionalProperties: false },
  async run({ tenToChuc, tu, lyDo } = {}, c) {
    const cau = 'chuan_bi_cau_hinh'
    if (!mayConfigure(c.user?.roles ?? [])) return no(refused(403), 'không có quyền', cau)
    if (!tenToChuc && !Object.keys(tu ?? {}).length) return no('Chưa có gì để đổi: cho tên tổ chức (tenToChuc) hoặc từ ngữ (tu).', 'trống', cau)
    const r = await c.get<ConfigResponse>('/api/config')
    if (r.status !== 200 || !r.body) return fail(r, 'thông tin của tổ chức')
    const cur = r.body
    // A word given as '' falls back to its default, as the server does.
    const given = Object.fromEntries(Object.entries(tu ?? {}).map(([k, v]) => [k, String(v).trim() || DEFAULT_TERMS[k as TermKey] || v]))
    const merged: Record<string, string> = { ...DEFAULT_TERMS, ...cur.terms, ...given }
    const body = { orgName: tenToChuc?.trim() || cur.orgName, printNationalHeader: cur.printNationalHeader !== false,
      terms: Object.fromEntries(Object.entries(merged).filter(([k, v]) => v !== DEFAULT_TERMS[k as TermKey])) }
    try { validateConfig(body, ORG_NAME) } catch (e) { return no(typed((e as Error).message, 200), 'không hợp lệ', cau) }
    const changed = Object.entries(given).filter(([k, v]) => v !== (cur.terms?.[k as TermKey] ?? DEFAULT_TERMS[k as TermKey]))
    // Show every term the card saves. GET /api/config gives no sign it fell back to defaults; then the saved custom words would be wiped unseen (LIMITATIONS).
    const shown = [...new Set([...changed.map(([k]) => k), ...Object.keys(body.terms)])]
    if (body.orgName === cur.orgName && !changed.length) return no('Không có gì thay đổi so với hiện tại.', 'không đổi', cau)
    const lines: WebCardLineInput[] = [body.orgName === cur.orgName ? { field: 'orgName', label: 'Tên tổ chức (không đổi)', after: body.orgName } : { field: 'orgName', label: 'Tên tổ chức', before: cur.orgName, after: body.orgName },
      ...shown.map((k) => ({ field: 'terms', label: `Từ thay cho "${DEFAULT_TERMS[k as TermKey] ?? k}"`, before: cur.terms?.[k as TermKey] ?? DEFAULT_TERMS[k as TermKey], after: merged[k] })),
      { field: 'printNationalHeader', label: 'In quốc hiệu trên giấy (không đổi)', after: body.printNationalHeader ? 'Có' : 'Không' },
      ...(lyDo ? [{ field: 'lyDo', label: NOTE, after: String(lyDo).slice(0, 300) }] : [])]
    return laid(c, 'cau-hinh', 'Đổi tên và từ ngữ của tổ chức (áp dụng cho cả tổ chức)', lines, [{ method: 'PUT', path: '/api/admin/config', body }], { cau, ket: 'thẻ' })
  },
}

export const theToChucTools: McpTool[] = [toChuc, cauHinh]
