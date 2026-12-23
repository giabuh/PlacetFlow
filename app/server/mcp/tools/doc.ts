// SPDX-License-Identifier: Apache-2.0
// The MCP tools that only read (the requester's today, the request catalogue, their own requests); routes.ts takes them from here.
import { rows, idOf, typed, quoted, refused, REQUESTER, REVIEWER } from '../van-ban.ts'
import { needsPasskey, PASSKEY, isDevice } from './ghi.ts'
import * as che from '../che.ts'
import { verdictLabel } from '../../requests/verdict.ts'
import type { BanTinReply, MaskOptions, McpTool, MeReply, OperationDetailReply, OperationProcessRow, OverviewReply, ProcessCatalogItem, RequestRow, RequestTimelineReply, TaskDetailReply, TaskImpactReply, TaskRow, TaskSimilarReply, ToolResponse, ToolResult } from '../types.ts'

// A value the server read, masked for the chat (kind D becomes empty). A form field value passes { field: true } so an id like 'ma' stays maskable.
const sv = (v: unknown, key = 'text', label: unknown = key, opts?: MaskOptions): unknown => che.value(key, label, v, opts) ?? ''

const none = { type: 'object', properties: {}, additionalProperties: false } as const
const enc = encodeURIComponent
const days = (t: string | undefined): number => Math.max(0, Math.floor((Date.now() - Date.parse(t!)) / 864e5))
// A part whose route is not 200 is left out.
const ok = <T>(r: ToolResponse<T>): T | null => (r.status === 200 ? r.body : null)

// A task the person raised, or a step that is not a review, is never shown as something to approve.
const verdict = (t: TaskRow): string | null => (t.ownRequest ? 'hồ sơ do bạn gửi' : t.review === false ? 'không phải bước duyệt' : null)

const homNay: McpTool<Record<string, never>> = {
  name: 'hom_nay', title: 'Hôm nay', kind: 'read', for: 'anyone', routes: [['GET', '/api/me'], ['GET', '/api/overview'], ['GET', '/api/tasks'], ['GET', '/api/requests'], ['GET', '/api/ban-tin']], input: none,
  description: 'Tình hình hôm nay của người đang đăng nhập: số liệu tổng quan, việc đang chờ họ duyệt, hồ sơ của họ cần bổ sung và bản tin.',
  async run(_, c) {
    const res = await Promise.all(['/api/me', '/api/overview?days=7', '/api/tasks', '/api/requests', '/api/ban-tin?gon=1'].map((p) => c.get(p)))
    if (res.every((r) => r.status !== 200) && res.some((r) => ![403, 404].includes(r.status))) return { text: 'Không đọc được thông tin hôm nay.', isError: true }
    const [me, overview, tasks, requests, ban] = res.map(ok) as [MeReply | null, OverviewReply | null, TaskRow[] | null, RequestRow[] | null, BanTinReply | null]
    const out: string[] = []
    if (me) out.push(`Người dùng: ${sv(me.username, 'username')}; vai trò: ${(me.roles ?? []).join(', ') || 'không có'}`)
    if (overview?.cards?.length) out.push('Tổng quan 7 ngày:\n' + rows(overview.cards, (k) => `- ${k.label}: ${sv(k.value, 'value', k.label)}${k.note ? ` (${sv(k.note)})` : ''}`))
    if (Array.isArray(tasks) && tasks.length) out.push(`Việc đang chờ bạn: ${tasks.length}\n` + rows(tasks.slice(0, 5), (t) =>
      `- ${typed(sv(t.title ?? t.name, 'title'))} · ${t.process ?? ''} · chờ ${days(t.createTime)} ngày · ${verdict(t) ?? `kiểm tra: ${verdictLabel(t.aiVerdict, t.aiBy)} · tác động: ${t.impactLevel ?? 'chưa rõ'}`}`))
    const back = Array.isArray(requests) ? requests.filter((r) => r.taskId) : []
    if (back.length) out.push('Hồ sơ của bạn đang chờ bạn bổ sung:\n' + rows(back, (r) => `- ${typed(sv(r.title, 'title'))} · ${c.link(`viec/${encodeURIComponent(r.taskId!)}`)} · mã việc: ${r.taskId} (bổ sung bằng chuan_bi_bo_sung)`))
    if (ban?.items?.length) out.push('Bản tin:\n' + rows(ban.items, (i) => `- ${typed(sv(i.text), 300)}`))
    return { text: out.join('\n\n') || 'Không đọc được thông tin hôm nay.' }
  },
}

const danhMucDeNghi: McpTool<Record<string, never>> = {
  name: 'danh_muc_de_nghi', title: 'Danh mục đề nghị', kind: 'read', for: 'anyone', routes: [['GET', '/api/processes']], input: none,
  description: 'Các loại đề nghị bạn được gửi: mã, mô tả và từng trường cần điền (mã trường, kiểu, bắt buộc, lựa chọn).',
  async run(_, c) {
    const r = await c.get<ProcessCatalogItem[]>('/api/processes')
    if (r.status !== 200 || !Array.isArray(r.body)) return { text: refused(r.status) ?? 'Không đọc được danh mục.', isError: !refused(r.status) }
    if (!r.body.length) return { text: 'Bạn chưa có loại đề nghị nào để gửi.' }
    return { text: rows(r.body, (p) => `${p.name} (mã: ${p.id})${p.description ? `\n  ${p.description}` : ''}\n` + (p.fields ?? []).map((f) =>
      `  - ${f.id}: ${f.name ?? ''} · ${f.type === 'date' ? 'date (YYYY-MM-DD)' : f.type}${f.required ? ' · bắt buộc' : ''}${f.enumValues?.length ? ` · chọn: ${f.enumValues.map((e) => `${e.id} = ${e.name}`).join('; ')}` : ''}${f.hint ? ` · gợi ý: ${f.hint}` : ''}`).join('\n')) }
  },
}

const STATE: Record<string, string> = { done: 'xong', current: 'hiện tại', next: 'tiếp theo', maybe: 'có thể' }

const hoSoCuaToi: McpTool<{ ma?: string }> = {
  name: 'ho_so_cua_toi', title: 'Hồ sơ của tôi', kind: 'read', for: 'anyone', routes: [['GET', '/api/requests'], ['GET', '/api/requests/:ma/timeline']],
  input: { type: 'object', properties: { ma: { type: 'string', description: 'Mã hồ sơ (process instance id) để xem các bước' } }, additionalProperties: false },
  description: 'Các hồ sơ bạn đã gửi và tình trạng; truyền ma để xem các bước của một hồ sơ.',
  async run({ ma } = {}, c) {
    const r = await c.get(ma ? `/api/requests/${enc(ma)}/timeline` : '/api/requests')
    if (r.status !== 200) return { text: refused(r.status) ?? 'Không đọc được hồ sơ.', isError: !refused(r.status) }
    if (ma) {
      const t = r.body as RequestTimelineReply
      return { text: [`${typed(sv(t.title, 'title'))} · ${t.status ?? ''}${t.progress ? ` · bước ${t.progress.at}/${t.progress.of}` : ''}`,
        ...(t.steps ?? []).map((s) => `- ${s.name}: ${STATE[s.state] ?? s.state}`)].join('\n') }
    }
    if (!(r.body as RequestRow[]).length) return { text: 'Bạn chưa gửi hồ sơ nào.' }
    return { text: rows(r.body as RequestRow[], (q) => `- ${typed(sv(q.title, 'title'))} · mã: ${q.process_instance_id} · ${q.status ?? ''}${q.guidance?.summary ? ` · ${sv(q.guidance.summary)}` : ''}${q.taskId ? ` · cần bổ sung: ${c.link(`viec/${q.taskId}`)} · mã việc: ${q.taskId} (bổ sung bằng chuan_bi_bo_sung)` : ''}`) }
  },
}

const fail = (r: ToolResponse, what: string): ToolResult => ({ text: refused(r.status) ?? `Không đọc được ${what}.`, isError: !refused(r.status) })
const FILE = 'có tệp đính kèm'
const CUT = '… (đã cắt bớt)'
const short = (v: unknown, n: number): string => { const x = v !== null && typeof v === 'object' ? '(giá trị phức hợp, xem trên web)' : String(v ?? ''); return x.length > n ? x.slice(0, n) + CUT : x }
// Every quoted block is capped so a result of several of them stays under the route's 8000 characters.
const block = (label: string, text: unknown, n = 900): string => quoted(label, short(text, n))
const num = (n: number): string => Number(n).toLocaleString('vi-VN')

const viecChoDuyet: McpTool<Record<string, never>> = {
  name: 'viec_cho_duyet', title: 'Việc chờ duyệt', kind: 'read', for: 'anyone', routes: [['GET', '/api/tasks']], input: none,
  description: 'Các việc đang chờ bạn duyệt: tiêu đề, quy trình, người gửi, số ngày chờ, kết quả kiểm tra tự động và mức tác động.',
  async run(_, c) {
    const r = await c.get<TaskRow[]>('/api/tasks')
    if (r.status !== 200 || !Array.isArray(r.body)) return fail(r, 'danh sách việc')
    if (!r.body.length) return { text: 'Không có việc nào đang chờ bạn.', log: { ket: '0' } }
    return { text: `Việc đang chờ bạn: ${r.body.length}\n` + rows(r.body, (t) =>
      `- mã: ${t.id} · ${typed(sv(t.title, 'title'))} · ${t.process ?? ''} (${t.processKey ?? ''}) · người gửi: ${sv(t.initiator, 'initiator')} · chờ ${days(t.createTime)} ngày · ${verdict(t) ?? `kiểm tra: ${verdictLabel(t.aiVerdict, t.aiBy)} · tác động: ${t.impactFailed ? 'chưa tính được' : t.impactLevel ?? 'không xếp mức'}`}`),
    log: { ket: String(r.body.length) } }
  },
}

const xemHoSo: McpTool<{ viec: string }> = {
  name: 'xem_ho_so', title: 'Xem hồ sơ', kind: 'read', for: 'anyone', routes: [['GET', '/api/tasks/:id'], ['GET', '/api/tasks/:id/impact'], ['GET', '/api/tasks/:id/tuong-tu']],
  input: { type: 'object', properties: { viec: { type: 'string', description: 'Mã việc (task id) trong viec_cho_duyet' } }, required: ['viec'], additionalProperties: false },
  description: 'Một hồ sơ đang chờ bạn: nội dung người gửi điền, kết quả kiểm tra tự động, mức tác động, ý kiến các lượt trước, hồ sơ tương tự và các quyết định có thể chọn.',
  async run({ viec } = {} as { viec: string }, c) {
    const id = enc(viec)
    const log = { cau: `xem_ho_so ${idOf(viec)}` }
    const r = await c.get<TaskDetailReply>(`/api/tasks/${id}`)
    if (r.status !== 200) return { ...fail(r, 'hồ sơ'), log }
    const [imp, sim] = (await Promise.all([c.get(`/api/tasks/${id}/impact?gon=1`), c.get(`/api/tasks/${id}/tuong-tu`)])).map(ok) as [TaskImpactReply | null, TaskSimilarReply | null]
    const t = r.body
    // Every value the server read goes through che.value; the web link is added once if anything was masked or left out.
    let masked = false
    const m = (v: unknown, key = 'text', label: unknown = key, opts?: MaskOptions): unknown => {
      if (v == null) return ''
      const x = che.value(key, label, v, opts)
      if (x === undefined) { masked = true; return '(xem trên web)' }
      if (String(x) !== String(v ?? '')) masked = true
      return x
    }
    const out = [`${m(t.name, 'title')} · ${t.process ?? ''} · người gửi: ${m(t.initiator, 'initiator')}`]
    // The decisions and the web link come before any person-typed block, so a route-level cut never drops them.
    const dec = (t.form ?? []).find((f) => f.id === 'decision')
    if (dec?.enumValues?.length) out.push('Quyết định có thể chọn: ' + dec.enumValues.map((e) => `${e.id} = ${e.name}`).join('; '))
    if (needsPasskey(t)) out.push(PASSKEY(c.link(`viec/${encodeURIComponent(viec)}`)))
    // A photo, signature, location or scan value is never printed, here or in the revisions.
    const dev = new Set([...(t.details ?? []), ...(t.form ?? [])].filter(isDevice).map((f) => f.id))
    if (dev.size) out.push(`Hồ sơ có ảnh, chữ ký, vị trí hoặc mã quét, xem trên web: ${c.link(`viec/${encodeURIComponent(viec)}`)}`)
    // Department data is never sent: the web shows it.
    if (t.linked?.length || t.staffData?.length) out.push(`Hồ sơ có dữ liệu tra từ phòng ban, xem trên web: ${c.link(`viec/${encodeURIComponent(viec)}`)}`)
    if (t.details?.length) {
      const per = Math.max(30, Math.floor(1800 / Math.min(t.details.length, 20)) - 40)
      out.push(quoted(REQUESTER, rows(t.details, (d) => `${short(d.name, 60)}: ${d.id === 'attachment' ? (d.value ? FILE : '') : dev.has(d.id) ? '(xem trên web)' : short(m(d.value, d.id, d.name, { field: true }), per)}`)))
    }
    if (t.ai) out.push(`${t.ai.by === 'ai' ? 'Trợ lý AI đã đọc nội dung' : 'Kiểm tra tự động, không dùng AI'}: ${verdictLabel(t.ai.verdict, t.ai.by)}` + (t.ai.review ? '\n' + block('Nhận xét khi kiểm tra nội dung người gửi', m(t.ai.review)) : ''))
    if (t.rule) out.push(`Quy tắc sàng lọc: ${t.rule.ok ? 'đạt' : 'không đạt'}${t.rule.reasons?.length ? '\n' + rows(t.rule.reasons, (x) => `- ${typed(m(x), 300)}`) : ''}`)
    if (imp) {
      const b = imp.budget
      out.push(`Tác động: ${imp.level ?? 'chưa rõ'}` + (b ? `\nNgân sách: hạn mức ${num(b.limit)}, đã duyệt ${num(b.approved)}, đang chờ ${num(b.pending)}, hồ sơ này ${num(b.amount)}, còn lại ${num(b.remaining)}` : ''))
    }
    if (t.lastComment) out.push(block(`${REVIEWER} (lượt trước)`, m(t.lastComment)))
    const rev = t.revisions ?? []
    if (rev.length) {
      out.push(block(REVIEWER, rows(rev, (v, i) => `Lượt ${i + 1}: ${short(m(v.question || v.comment), 150)}`)))
      const ch = rev.flatMap((v, i) => (v.changes ?? []).filter((x) => !dev.has(x.id)).map((x) => `Lượt ${i + 1} · ${short(x.name, 60)}: ${x.id === 'attachment' ? (x.after ? FILE : '(trống)') : `${short(m(x.before, x.id, x.name, { field: true }), 100) || '(trống)'} → ${short(m(x.after, x.id, x.name, { field: true }), 100) || '(trống)'}`}`))
      if (ch.length) out.push(block(`${REQUESTER} (các lần bổ sung)`, rows(ch, (x) => x)))
    }
    if (sim?.items?.length) out.push('Hồ sơ tương tự:\n' + rows(sim.items, (s) => `- ${typed(m(s.label))}${s.amount != null ? ` · ${num(s.amount)}` : ''}${s.statusLabel ? ` · ${s.statusLabel}` : ''}`))
    if (masked) out.splice(1, 0, `Một số giá trị đã che, xem đủ trên web: ${c.link(`viec/${encodeURIComponent(viec)}`)}`)
    return { text: out.join('\n\n'), log }
  },
}

const vanHanh: McpTool<{ quyTrinhKey?: string }> = {
  name: 'van_hanh', title: 'Vận hành', kind: 'read', for: 'anyone', routes: [['GET', '/api/operations'], ['GET', '/api/operations/:key'], ['GET', '/api/ban-tin']],
  input: { type: 'object', properties: { quyTrinhKey: { type: 'string', description: 'Khóa quy trình để xem hồ sơ đang chờ ở từng bước' } }, additionalProperties: false },
  description: 'Các quy trình bạn theo dõi; truyền quyTrinhKey để xem mỗi bước đang chờ bao nhiêu hồ sơ và chờ lâu nhất bao lâu. Kèm các mục quá hạn của bản tin.',
  async run({ quyTrinhKey } = {}, c) {
    const [r, ban] = await Promise.all([c.get(quyTrinhKey ? `/api/operations/${enc(quyTrinhKey)}` : '/api/operations'), c.get<BanTinReply>('/api/ban-tin?gon=1')])
    if (r.status !== 200) return fail(r, 'tình hình vận hành')
    const out: string[] = []
    if (quyTrinhKey) {
      const b = r.body as OperationDetailReply
      out.push(`${b.name} (${b.key}): ${b.open} hồ sơ đang mở, ${b.overdue} quá hạn\n` + rows(b.columns ?? [], (k) => {
        const longest = Math.max(0, ...k.cases.map((x) => x.hours ?? 0))
        return `- ${k.name}: ${k.cases.length}${k.cases.length ? ` · chờ lâu nhất ${Math.floor(longest / 24)} ngày` : ''}`
      }))
    } else out.push((r.body as OperationProcessRow[]).length ? 'Quy trình bạn theo dõi:\n' + rows(r.body as OperationProcessRow[], (p) => `- ${p.name} (khóa: ${p.key})`) : 'Bạn chưa theo dõi quy trình nào.')
    const late = ok(ban)?.items?.filter((i) => i.code === 'overdue') ?? []
    if (late.length) out.push('Quá hạn:\n' + rows(late, (i) => `- ${typed(sv(i.text), 300)}`))
    return { text: out.join('\n\n') }
  },
}

export const docTools: McpTool[] = [homNay, danhMucDeNghi, hoSoCuaToi, viecChoDuyet, xemHoSo, vanHanh]
