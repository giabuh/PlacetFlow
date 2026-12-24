// SPDX-License-Identifier: Apache-2.0
// The MCP tools that design a new process from the chat (spec Part 2): the design catalogue as text, one of the three parts of a
// process sent to a server-side draft (repaired like the app's own assistant), and sample cases tried on that draft. The draft
// is opened on the web canvas through a link; nothing here deploys.
import { catalogLines, PARAMETERS, PART_TEXT } from '../../builder/proposal-prompts.ts'
import { MAX_TEXT, idOf, typed, refused } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import type { CanvasFinding, CanvasGraph } from '../../canvas/types.ts'
import type { BuilderCatalogReply, CanvasCheckReply, CanvasFromSpecReply, CanvasNhapDetailReply, CanvasNhapKept, CanvasNhapStepReply, CanvasTryBatchReply, CanvasTryCaseResult, ErrorBody, McpTool, RoleRow, ToolResponse, ToolResult } from '../types.ts'

const enc = encodeURIComponent
const NO_ROLE = refused(403)
const fail = (r: ToolResponse, fallback: string): ToolResult => (r.status === 403 ? { text: NO_ROLE, isError: true } : { text: (typeof (r.body as ErrorBody | null)?.message === 'string' && (r.body as ErrorBody).message) || fallback, isError: true })
// Who manages and who may send a process is a person's choice on the canvas, so the design parts never set it.
const ON_CANVAS = /^(managers|starters)-/
// For the try only (never stored). Same rule as web/src/features/canvas/model/managers.ts defaultManager: server code must not import web code.
const defaultManager = (userRoles: readonly string[], catalogRoles: RoleRow[] | undefined): string | null => {
  const held = (catalogRoles ?? []).filter((r) => r.ma !== 'quan-tri-quy-trinh' && r.ma !== 'admin' && userRoles.includes(r.ma))
  return (held.find((r) => String(r.phong_ban ?? '').trim()) ?? held.find((r) => r.ma !== 'nhan-vien'))?.ma ?? null
}
const messages = (findings: CanvasFinding[] | undefined): string[] => (Array.isArray(findings) ? findings : []).map((f) => `- ${typed(f.message, 300)}`)

// The repair notes in words, as the web assistant says them, naming canvas blocks instead of numbered steps.
const LK = 'khối Tra dữ liệu'
const BRANCH = 'bước Chia trường hợp'
const q = typed
const CUT_WHAT: Record<string, string> = { fields: 'mục', values: 'lựa chọn', lookups: 'nguồn', rules: 'quy tắc', approvals: 'cấp duyệt', criteria: 'tiêu chí AI', writes: 'khối ghi dữ liệu' }
export const NOTE_TEXT: Record<string, (params: Record<string, unknown>) => string> = {
  description_used: () => 'Mô tả này cũng được đưa vào câu lệnh của AI sàng lọc.',
  description_blanked: () => 'Mô tả có câu nhắm vào hệ thống nên đã bị bỏ. Hãy viết lại.',
  field_type: ({ name }) => `Đã đổi kiểu của mục ${q(name)} cho phù hợp.`,
  field_type_unknown: ({ name }) => `Đã bỏ mục ${q(name)} vì kiểu không dùng được.`,
  field_file_second: ({ name }) => `Đã bỏ mục ${q(name)}: chỉ có một mục tệp đính kèm.`,
  field_name_repeated: ({ name }) => `Đã bỏ mục ${q(name)} vì trùng tên.`,
  field_dropped: () => 'Đã bỏ một mục không đọc được.',
  name_blanked: () => 'Tên có câu nhắm vào hệ thống nên đã bị bỏ. Hãy đặt lại tên quy trình.',
  title_made_required: ({ name }) => `Đã đặt mục ${q(name)} là bắt buộc, vì cần một mục chữ làm tiêu đề.`,
  title_added: ({ name }) => `Đã thêm mục ${q(name)}, vì cần một mục chữ làm tiêu đề.`,
  cut: ({ what, max, name }) => `Có quá nhiều ${CUT_WHAT[what as string] ?? 'phần'} nên chỉ giữ ${max} ${CUT_WHAT[what as string] ?? 'phần'} đầu${name ? `, đã bỏ mục ${q(name)}` : ''}.`,
  source_unknown: ({ view }) => `Nguồn ${q(view)} không có trong danh mục, đã bỏ.`,
  source_repeated: ({ label }) => `Đã bỏ nguồn ${q(label)} thứ hai.`,
  source_cycle: ({ label }) => `Đã bỏ nguồn ${q(label)} vì các nguồn tra vòng vào nhau.`,
  source_from_fixed: ({ label }) => `Nguồn ${q(label)} chứa dữ liệu cá nhân nên chỉ tra theo người gửi.`,
  source_no_key: ({ label }) => `Đã bỏ nguồn ${q(label)} vì không rõ tra theo gì.`,
  source_order: () => 'Đã xếp lại thứ tự các nguồn để nguồn sau đọc được nguồn trước.',
  source_personal: ({ label }) => `Người duyệt sẽ thấy dữ liệu của ${q(label)}. Hãy xem lại ở ${LK}.`,
  source_from_sender: ({ label }) => `Nguồn ${q(label)} đang tra theo người gửi. Nếu nguồn này không có dòng theo từng người thì sẽ luôn "không tìm thấy". Hãy xem lại ở ${LK}.`,
  rule_dropped: ({ reason }) => `Đã bỏ quy tắc ${q(reason)} vì không đọc được điều kiện.`,
  not_found_row: ({ label }) => `Đã thêm quy tắc báo lý do khi không tìm thấy dữ liệu trong ${q(label)}.`,
  routing_unread: ({ reason }) => (reason ? `Không đọc được điều kiện ${q(reason)}. Hãy đặt lại phân cấp ở ${BRANCH}.` : `Không đọc được phân cấp đã gửi. Hãy đặt lại ở ${BRANCH} nếu cần.`),
  level_unknown: ({ name }) => `Bước ${q(name)} không gắn được với cấp duyệt nào nên luôn chạy.`,
  approver_missing: ({ name, unmatched }) => `Hãy chọn nhóm duyệt cho bước ${q(name)}${unmatched ? `, mô tả ghi ${q(unmatched)}` : ''}.`,
  approver_partial: ({ name, unmatched }) => `Bước ${q(name)} có nhóm không có trong danh mục, đã bỏ${unmatched ? `, mô tả ghi ${q(unmatched)}` : ''}.`,
  approver_column_dropped: ({ name, unmatched }) => `Bước ${q(name)} không lấy được nhóm duyệt theo dữ liệu tra được nên chỉ giữ nhóm cố định${unmatched ? `, mô tả ghi ${q(unmatched)}` : ''}.`,
  approver_group_unused: ({ name }) => `Bước ${q(name)} lấy nhóm duyệt theo dữ liệu tra được, nên nhóm cố định nêu kèm không được dùng.`,
  approval_dropped: () => 'Đã bỏ một cấp duyệt không đọc được.',
  not_found_no_column: ({ name }) => `Bước ${q(name)} được ghi là chỉ dùng khi không tìm thấy dữ liệu, nhưng không có bước nào trước nó lấy nhóm duyệt theo dữ liệu, nên bước này luôn chạy.`,
  not_found_unread: ({ name }) => `Không rõ bước ${q(name)} có chỉ dùng khi không tìm thấy dữ liệu hay không, nên bước này luôn chạy.`,
  level_single_step: ({ name, level }) => `Chỉ có bước ${q(name)} nên bước này duyệt mọi hồ sơ, không riêng cấp ${q(level)}.`,
  routing_all_run: ({ level }) => `Bước cuối dành cho cấp ${q(level)} nhưng vẫn duyệt mọi hồ sơ: nếu chỉ cho cấp này đi tiếp thì sẽ có bước duyệt trước đó bị bỏ qua.`,
  approver_reads: ({ group, label }) => `Người duyệt thuộc ${q(group)} sẽ thấy dữ liệu của ${label ? q(label) : 'các nguồn đã chọn'}.`,
  no_approvals: () => 'Chưa có cấp duyệt nào. Hãy thêm khối Duyệt.',
  no_template: () => 'Hãy chọn mẫu văn bản ở khối Cấp văn bản.',
  both_run: () => 'Hai cấp đều duyệt mọi hồ sơ. Nếu cấp sau chỉ dùng khi không tìm thấy, hãy thêm bước Chia trường hợp trước cấp đó.',
  fallback_added: () => 'Hãy chọn nhóm duyệt khi không tìm thấy dữ liệu.',
  escalate_fixed: ({ level }) => `Sau các bước trước, chỉ cấp ${q(level)} mới đi tiếp tới bước cuối.`,
  routing_all_levels: () => 'Bước cuối không gắn với cấp nào, nên mọi cấp đều đi qua bước cuối.',
  criteria_dropped: () => 'Đã bỏ một số tiêu chí AI trống hoặc quá dài.',
  write_dropped: () => 'Đã bỏ khối ghi dữ liệu trỏ tới nguồn, cột hoặc mục không có.',
  field_level_dropped: ({ name }) => `Đã bỏ mục ${q(name)}: cấp duyệt do quy trình tự tính, người gửi không tự chọn.`,
  rule_number_unstated: ({ reason }) => `Đã bỏ quy tắc ${q(reason)} vì mô tả không nêu con số đó; cần thì thêm lại trong bảng điều kiện.`,
  rule_restates_routing: ({ reason }) => `Đã bỏ quy tắc ${q(reason)} vì nó chỉ nhắc lại ngưỡng chọn cấp duyệt, đã có ở phần phân cấp.`,
  unsupported_ask: ({ what } = {}) => ({
    parallel: 'Khung vẽ chưa hỗ trợ duyệt song song: các cấp duyệt được vẽ nối tiếp nhau. Hãy xem lại.',
    subprocess: 'Khung vẽ chưa hỗ trợ quy trình con: phần này chưa được vẽ, hãy bổ sung bằng tay.',
    notify: 'Khung vẽ chưa hỗ trợ gửi thông báo, nhắc việc hay email: phần này chưa được vẽ.',
    timer: 'Bản gợi ý chưa vẽ được hẹn giờ kiểu "quá N ngày chưa duyệt thì...". Hãy thêm hẹn giờ vào khối duyệt trên khung vẽ.',
  }[what as 'parallel' | 'subprocess' | 'notify' | 'timer'] ?? 'Khung vẽ chưa hỗ trợ một điều trong mô tả: phần đó chưa được vẽ.'),
  catalog_cut: () => 'Danh mục quá dài nên chưa đọc hết. Hãy xem lại các nguồn và vai trò.',
  part_failed: ({ part }) => `Phần ${part ?? ''} chưa dùng được, hãy gửi lại phần ${part ?? ''}.`,
}

const danhMucThietKe: McpTool<Record<string, never>> = {
  name: 'danh_muc_thiet_ke', title: 'Danh mục thiết kế', kind: 'read', for: [AUD.QTQT], routes: [['GET', '/api/admin/builder/catalog']],
  input: { type: 'object', properties: {}, additionalProperties: false },
  description: 'Những gì dùng được khi thiết kế một quy trình mới: nguồn dữ liệu và các cột, vai trò duyệt, mẫu văn bản. Xem trước khi gọi soan_quy_trinh.',
  async run(_, c) {
    const r = await c.get<BuilderCatalogReply>('/api/admin/builder/catalog')
    if (r.status !== 200 || !r.body) return fail(r, 'Không đọc được danh mục thiết kế.')
    // Part 3 with no chosen source gives the roles and templates only; whole lines are dropped, never cut in half.
    const empty = { lookups: [] }
    const lines: string[] = [...catalogLines(2, r.body as Parameters<typeof catalogLines>[1], empty as unknown as Parameters<typeof catalogLines>[2]), ...catalogLines(3, r.body as Parameters<typeof catalogLines>[1], empty as unknown as Parameters<typeof catalogLines>[2])]
    const out: string[] = []
    let size = 0
    for (const line of lines) {
      if (size + line.length + 60 > MAX_TEXT) break
      out.push(line)
      size += line.length + 1
    }
    if (out.length < lines.length) out.push(`… còn ${lines.length - out.length} dòng chưa hiện`)
    return { text: out.join('\n') }
  },
}

const keptLines = (k: CanvasNhapKept): string[] => [
  `Mục đã giữ: ${k.fields.map((f) => `${f.id} (${typed(f.name)}, ${f.type})`).join('; ') || 'chưa có'}`,
  `Nguồn đã chọn: ${k.lookups.map((l) => `${l.view} (tên tra: ${l.name})`).join('; ') || 'chưa có'}`,
  `Số quy tắc: ${k.rules}`,
  `Cấp duyệt: ${k.approvals.map((a) => typed(a.name)).join('; ') || 'chưa có'}`,
]

const soanQuyTrinh: McpTool<{ nhap?: string; phan: 1 | 2 | 3; noiDung: Record<string, unknown> }> = {
  name: 'soan_quy_trinh', title: 'Soạn quy trình', kind: 'draft', for: [AUD.QTQT], routes: [['POST', '/api/admin/canvas/nhap']],
  description: ['Soạn một quy trình mới thành bản nháp trên máy chủ, gửi từng phần theo thứ tự 1, 2, 3. Lần đầu không cần nhap; các lần sau truyền nhap trả về.',
    ...[1, 2, 3].map((p) => `Phần ${p}: ${PART_TEXT[p as 1 | 2 | 3]}\nPhần ${p} — đúng theo lược đồ JSON sau:\n${JSON.stringify(PARAMETERS[p as 1 | 2 | 3])}`)].join('\n\n'),
  input: { type: 'object', properties: {
    nhap: { type: 'string', description: 'Mã bản nháp trả về từ lần gửi trước; bỏ trống ở phần 1' },
    phan: { type: 'integer', enum: [1, 2, 3] },
    noiDung: { type: 'object', description: 'Nội dung của phần phan, đúng lược đồ JSON của phần đó trong mô tả công cụ' },
  }, required: ['phan', 'noiDung'], additionalProperties: false },
  async run({ nhap, phan, noiDung }, c) {
    const r = await c.post<CanvasNhapStepReply>('/api/admin/canvas/nhap', { ...(nhap && { nhap }), phan, noiDung })
    if (r.status !== 200 || !r.body) return fail(r, 'Chưa gửi được phần này.')
    const d = r.body
    const out = [`Bản nháp: ${d.nhap ?? 'chưa lưu'}${d.ten ? ` · ${typed(d.ten)}` : ''} · phần ${d.phan}`, ...keptLines(d.kept)]
    if (d.failed) out.push(`Phần này chưa dùng được, hãy gửi lại phần ${d.phan}`)
    if (d.notes?.length) out.push('Ghi chú:\n' + d.notes.map((n) => `- ${n.code}: ${NOTE_TEXT[n.code]?.(n.params ?? {}) ?? ''}`).join('\n'))
    if (d.complete) {
      const canvasOnes = (d.findings ?? []).filter((f) => ON_CANVAS.test(f.code ?? ''))
      const errors = (d.findings ?? []).filter((f) => f.severity === 'error' && !canvasOnes.includes(f))
      const warnings = (d.findings ?? []).filter((f) => f.severity !== 'error' && !canvasOnes.includes(f))
      out.push(`Đã đủ ba phần. Trạng thái khóa: ${d.keyStatus ?? 'chưa rõ'}`)
      if (errors.length) out.push('Lỗi:\n' + messages(errors).join('\n'))
      if (canvasOnes.length) out.push('Chọn trên khung vẽ khi mở bản nháp:\n' + messages(canvasOnes).join('\n'))
      if (warnings.length) out.push('Cảnh báo:\n' + messages(warnings).join('\n'))
      if (d.steps?.length) out.push('Các bước duyệt (mã dùng cho quyetDinh khi chạy thử):\n' + d.steps.map((s) => `- ${s.id}: ${typed(s.name)}`).join('\n'))
      if (d.nhap) out.push(`Mở bản nháp trên khung vẽ để xem và sửa (làm trên web): ${c.link(`khung-ve?ban-nhap=${d.nhap}`)}`)
    }
    return { text: out.join('\n'), log: { cau: `soan_quy_trinh ${idOf(d.nhap ?? '-')} phan ${phan}` } }
  },
}

const nameOf = (graph: CanvasGraph, id: string | undefined): string => { const n = graph.nodes?.find((x) => x.id === id); return n ? `${typed(n.name)} (${id})` : id! }
const caText = (graph: CanvasGraph, res: CanvasTryCaseResult, i: number): string => {
  const head = `Ca ${i + 1}:`
  if (res?.error) return [head, `  ${res.error.message}`, ...messages(res.error.findings).map((l) => `  ${l}`)].join('\n')
  const path = (res.path ?? []).map((p) => `  - ${nameOf(graph, p.node)}${p.why ? `: ${typed(p.why, 300)}` : p.port ? ` → ${p.port}` : ''}`)
  return [head, ...path,
    ...(res.reasons?.length ? ['  Lý do:', ...res.reasons.map((x) => `  - ${typed(x, 300)}`)] : []),
    res.outcome === 'stopped' ? `  Dừng tại ${nameOf(graph, res.stoppedAt?.node)}: ${typed(res.stoppedAt?.message, 300)}` : `  Kết quả: ${res.outcome}`].join('\n')
}

type TryCaseInput = {
  giaTri: Record<string, unknown>
  traCuu?: Record<string, unknown>
  quyetDinh?: Record<string, string>
}

const chayThu: McpTool<{ nhap: string; ca: TryCaseInput[] }> = {
  name: 'chay_thu_quy_trinh', title: 'Chạy thử quy trình', kind: 'read', for: [AUD.QTQT], routes: [['GET', '/api/admin/canvas/nhap/:id'], ['GET', '/api/admin/builder/catalog'], ['POST', '/api/admin/canvas/from-spec'], ['POST', '/api/admin/canvas/check'], ['POST', '/api/admin/canvas/try-batch']],
  description: 'Chạy thử vài ca mẫu trên bản nháp (1 đến 12 ca), không gửi hồ sơ thật. giaTri: giá trị các mục theo mã mục; traCuu: dòng tra được theo tên tra; quyetDinh: quyết định của từng bước duyệt theo mã bước (xem kết quả soan_quy_trinh phần 3), mỗi quyết định là một trong duyet, tu-choi, bo-sung và phải là quyết định mà chính bước đó có.',
  input: { type: 'object', properties: {
    nhap: { type: 'string' },
    ca: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'object', properties: { giaTri: { type: 'object' }, traCuu: { type: 'object' }, quyetDinh: { type: 'object', description: 'Mã bước duyệt -> duyet | tu-choi | bo-sung (chỉ những quyết định bước đó có)' } },
      required: ['giaTri'], additionalProperties: false } },
  }, required: ['nhap', 'ca'], additionalProperties: false },
  async run({ nhap, ca }, c) {
    const d = await c.get<CanvasNhapDetailReply>(`/api/admin/canvas/nhap/${enc(nhap)}`)
    if (d.status !== 200 || !d.body) return fail(d, 'Không đọc được bản nháp.')
    const { spec, notes, aiCriteria, ghi } = d.body
    const made = await c.post<CanvasFromSpecReply>('/api/admin/canvas/from-spec', { spec, notes, aiCriteria, ghi })
    if (made.status !== 200 || !made.body) return fail(made, 'Chưa dựng được bản nháp.')
    const cat = await c.get<BuilderCatalogReply>('/api/admin/builder/catalog')
    const g = made.body.graph
    const p = g?.process
    const manager = p?.managers?.length ? null : defaultManager(c.user?.roles ?? [], cat.body?.roles)
    const tried = !p ? g : { ...g, process: { ...p, managers: manager ? [manager] : p.managers, starters: p.starters?.length ? p.starters : null } }
    const checked = await c.post<CanvasCheckReply>('/api/admin/canvas/check', { graph: tried, baseVersion: null })
    if (checked.status !== 200 || !checked.body) return fail(checked, 'Chưa kiểm tra được bản nháp.')
    const { graph } = checked.body
    const runs = ca.map((x) => ({ values: x.giaTri, looked: x.traCuu ?? {}, choices: x.quyetDinh ?? {}, timeouts: [], staffValues: {} }))
    const t = await c.post<CanvasTryBatchReply>('/api/admin/canvas/try-batch', { graph, baseVersion: null, runs })
    if (t.status === 429) return { text: 'Đã chạy thử quá nhiều lần trong một phút, hãy đợi một lát', isError: true }
    if (t.status === 400) {
      const found = messages(t.body?.findings)
      return { text: [t.body?.message ?? 'Không chạy thử được.', ...found,
        found.length ? 'Hãy sửa bản nháp trước khi chạy thử' : 'Hãy kiểm tra lại quyetDinh: mã bước duyệt lấy từ kết quả soan_quy_trinh, quyết định phải là duyet, tu-choi hoặc bo-sung mà bước đó có.'].join('\n'), isError: true }
    }
    if (t.status !== 200 || !Array.isArray(t.body?.results)) return fail(t, 'Chưa chạy thử được.')
    return { text: [...t.body.results.map((res, i) => caText(graph, res, i)), 'Chạy thử với nhóm quản lý mặc định và mọi người cùng gửi; hãy chọn hai mục này trên khung vẽ trước khi đưa vào sử dụng.'].join('\n\n'), log: { cau: `chay_thu_quy_trinh ${idOf(nhap)} ${ca.length} ca` } }
  },
}

export const thietKeTools: McpTool[] = [danhMucThietKe, soanQuyTrinh, chayThu]
