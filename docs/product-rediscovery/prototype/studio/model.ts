// SPDX-License-Identifier: Apache-2.0
import { newGraph, newBlockOps } from '../web/src/features/canvas/model/blocks.ts'
import { applyOps, connectOps } from '../web/src/features/canvas/model/ops.ts'
import { createGraphState } from '../web/src/features/canvas/model/graph-state.ts'
import { sizeOps } from '../web/src/features/canvas/model/summary.ts'
import { portsOf } from '../web/src/features/canvas/model/contract.ts'
import type { CanvasGraph, CanvasNode, GraphOp, CanvasField } from '../web/src/features/canvas/model/types.ts'
export type { CanvasNode, CanvasGraph, CanvasField, GraphOp }
export const roles = [
  { ma: 'tuvan', ten: 'Tư vấn tuyển sinh' },
  { ma: 'ketoan', ten: 'Kế toán' },
  { ma: 'giaovu', ten: 'Giáo vụ' },
  { ma: 'quanly', ten: 'Trưởng vận hành' },
  { ma: 'pm', ten: 'Quản lý dự án' },
  { ma: 'khachhang', ten: 'Đại diện khách hàng' },
]
export const catalog = { roles, templates: [], plugins: [], sources: [] }
export const patch = (id: string, path: string, value: unknown): GraphOp => ({ op: 'setProps', id, path, value })
export const roleLabel = (v?: string) => roles.find((r) => r.ma === v)?.ten || 'Chưa phân công'
export const portLabel = (port: string) =>
  (
    ({
      out: 'Hoàn thành',
      duyet: 'Duyệt',
      'tu-choi': 'Từ chối',
      'bo-sung': 'Bổ sung',
      timer: 'Quá hạn',
      otherwise: 'Còn lại',
    }) as Record<string, string>
  )[port] || port
export function seed() {
  let g = newGraph({ managers: ['quanly'] })
  Object.assign(g.process, { key: 'ghi-danh', name: 'Ghi danh học viên', starters: ['tuvan'] })
  const [start, yes, no] = g.nodes
  Object.assign(start, {
    name: 'Tiếp nhận đăng ký',
    props: {
      fields: [
        { id: 'title', name: 'Họ tên học viên', type: 'string', required: true },
        { id: 'course', name: 'Khóa học', type: 'string', required: true },
        { id: 'fee', name: 'Học phí', type: 'long', required: true },
      ],
    },
  })
  Object.assign(yes, { name: 'Hoàn tất', position: { x: 657, y: -50 } })
  Object.assign(no, { name: 'Dừng ghi danh', position: { x: 445, y: 185 } })
  const a = newBlockOps(g, 'approval', { x: 215, y: 0 })
  g = applyOps(g, a.ops)
  const b = newBlockOps(g, 'staff', { x: 445, y: -50 })
  g = applyOps(g, [
    ...b.ops,
    patch(a.id, 'name', 'Xác nhận học phí'),
    patch(a.id, 'props.groups', ['ketoan']),
    patch(a.id, 'doc', 'Đối chiếu khoản thu trước khi chuyển hồ sơ cho giáo vụ.'),
    patch(b.id, 'name', 'Xếp lớp'),
    patch(b.id, 'props.groups', ['giaovu']),
    patch(b.id, 'props.fields', [
      {
        id: 'classroom',
        name: 'Lớp học',
        type: 'enum',
        required: true,
        values: [
          { id: 'a203', name: 'A2-03' },
          { id: 'a205', name: 'A2-05' },
        ],
      },
    ]),
  ])
  for (const [source, port, target] of [
    [start.id, 'out', a.id],
    [a.id, 'duyet', b.id],
    [a.id, 'tu-choi', no.id],
    [b.id, 'out', yes.id],
  ]) {
    g = applyOps(g, connectOps(g, { source, port, target }))
  }
  return applyOps(g, sizeOps(g, catalog))
}
export function blank(name: string) {
  let g = newGraph({ managers: ['quanly'] })
  Object.assign(g.process, { key: 'thu-cong', name: name.trim(), starters: [] })
  g.nodes[0].name = 'Tiếp nhận'
  g.nodes[1].name = 'Hoàn tất'
  g = applyOps(g, [{ op: 'removeNode', id: g.nodes[2].id }])
  return applyOps(g, connectOps(g, { source: 'start', port: 'out', target: g.nodes[1].id }))
}
function handoff() {
  let g = newGraph({ managers: ['quanly'] })
  Object.assign(g.process, { key: 'nghiem-thu', name: 'Nghiệm thu mốc bàn giao', starters: ['pm'] })
  const [start, yes, no] = g.nodes
  Object.assign(start, {
    name: 'Gửi bản bàn giao',
    props: {
      fields: [
        { id: 'title', name: 'Mốc bàn giao', type: 'string', required: true },
        { id: 'revision', name: 'Phiên bản', type: 'string', required: true },
      ],
    },
  })
  Object.assign(yes, { name: 'Đã nghiệm thu', position: { x: 460, y: -60 } })
  Object.assign(no, { name: 'Chưa đạt', position: { x: 460, y: 155 } })
  const a = newBlockOps(g, 'approval', { x: 220, y: 0 })
  g = applyOps(g, [
    ...a.ops,
    patch(a.id, 'name', 'Duyệt nghiệm thu'),
    patch(a.id, 'props.groups', ['khachhang']),
    patch(a.id, 'doc', 'Kiểm tra đúng phiên bản bàn giao trước khi xác nhận.'),
  ])
  for (const [source, port, target] of [
    [start.id, 'out', a.id],
    [a.id, 'duyet', yes.id],
    [a.id, 'tu-choi', no.id],
  ]) {
    g = applyOps(g, connectOps(g, { source, port, target }))
  }
  return applyOps(g, sizeOps(g, catalog))
}
export const examples = [
  'Tư vấn ghi danh, kế toán xác nhận học phí, giáo vụ xếp lớp.',
  'Tư vấn ghi danh, giáo vụ xếp lớp.',
  'Quản lý dự án gửi bản bàn giao, đại diện khách hàng duyệt nghiệm thu.',
]
// Offline UI fixture, deliberately limited to known step/role pairs. Reject other instructions.
export function suggest(text: string): CanvasGraph | null {
  const normalize = (s: string) =>
    s
      .normalize('NFC')
      .toLowerCase()
      .replace(/\s*(?:[,.;→\n]|->|sau đó|rồi)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  const value = normalize(text)
    .replace(/^tư vấn tuyển sinh /, 'tư vấn ')
    .replace(/^(?:tư vấn )?(?:ghi danh|đăng ký)(?: học viên)? /, 'tư vấn ghi danh ')
    .replace(/(?:kế toán )?(?:xác nhận học phí|thu học phí|thu phí) /, 'kế toán xác nhận học phí ')
    .replace(/(?:giáo vụ )?xếp lớp$/, 'giáo vụ xếp lớp')
  if (value === normalize(examples[2])) return handoff()
  if (value === normalize(examples[0])) return seed()
  if (value !== normalize(examples[1])) return null
  let g = seed()
  const approval = g.nodes.find((n) => n.kind === 'approval')!
  const staff = g.nodes.find((n) => n.kind === 'staff')!
  const no = g.nodes.find((n) => n.kind === 'end' && n.props.outcome === 'rejected')!
  g = applyOps(g, [
    { op: 'removeNode', id: approval.id },
    { op: 'removeNode', id: no.id },
    patch(
      'start',
      'props.fields',
      g.nodes.flatMap((n) => (n.kind === 'start' ? n.props.fields.filter((f) => f.id !== 'fee') : [])),
    ),
  ])
  return applyOps(g, connectOps(g, { source: 'start', port: 'out', target: staff.id }))
}
const key = 'placetflow.discovery.d07.v1'
function load() {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      draft?.format === 'placetflow-canvas/1' &&
      Array.isArray(draft.nodes) &&
      draft.nodes.some((n: CanvasNode) => n.kind === 'start')
    )
      return draft as CanvasGraph
  } catch {}
  return seed()
}
export const store = createGraphState({ graph: load() })
export function save(g: CanvasGraph) {
  try {
    localStorage.setItem(key, JSON.stringify(g))
    return true
  } catch {
    return false
  }
}
export function dispatch(ops: GraphOp[]) {
  if (!ops?.length) return
  const updated = applyOps(store.get().graph, ops)
  store.dispatch([...ops, ...sizeOps(updated, catalog)])
  const addition = ops.find((op) => op.op === 'addNode')
  if (addition?.op === 'addNode') store.select(addition.node.id)
}
export const firstApproval = () => store.get().graph.nodes.find((n) => n.kind === 'approval')?.id || 'start'
store.select(firstApproval())
export function check(g: CanvasGraph) {
  const issues: { id: string; text: string }[] = []
  const reached = new Set<string>()
  const stack = new Set<string>()
  function visit(id: string) {
    if (stack.has(id)) {
      issues.push({ id, text: 'Luồng có vòng lặp, chưa hỗ trợ chạy thử.' })
      return
    }
    if (reached.has(id)) return
    reached.add(id)
    stack.add(id)
    for (const edge of g.edges.filter((e) => e.source === id)) visit(edge.target)
    stack.delete(id)
  }
  visit('start')
  for (const n of g.nodes) {
    const flag = (text: string) => issues.push({ id: n.id, text: n.name + ' · ' + text })
    if (!reached.has(n.id)) {
      flag('Chưa nối từ bước đầu')
      continue
    }
    if (!['start', 'staff', 'approval', 'end'].includes(n.kind))
      flag('Khối này cần bộ máy thực thi, chưa mô phỏng')
    if (n.kind === 'start' && !g.process.starters?.length) flag('Chọn nhóm được bắt đầu')
    if (n.kind === 'staff' || n.kind === 'approval') {
      if (n.props.groupFrom) flag('Chưa mô phỏng phân công động')
      else if (!n.props.groups?.length) flag('Chọn người phụ trách')
      else if (n.props.groups.length > 1) flag('Chưa mô phỏng nhiều nhóm cùng xử lý')
    }
    if (n.kind === 'approval' && (n.props.confirm || n.props.exceptionNote))
      flag('Chưa mô phỏng xác thực bổ sung hoặc duyệt ngoại lệ')
    if (n.timer) flag('Chưa mô phỏng hẹn giờ')
    if (!n.name.trim()) flag('Thiếu tên bước')
    if (n.kind === 'start' || n.kind === 'staff') {
      if (!n.props.fields.length) flag('Cần thêm trường nhập liệu')
      for (const f of n.props.fields) {
        if (!f.name.trim()) flag('Chưa có nhãn trường')
        if (!['string', 'long', 'enum'].includes(f.type)) flag('Chưa mô phỏng kiểu ' + f.type)
      }
    }
    for (const port of portsOf(n)) {
      if (!g.edges.find((e) => e.source === n.id && e.port === port && g.nodes.some((x) => x.id === e.target)))
        flag('Nối nhánh ' + portLabel(port))
    }
  }
  return issues
}

// Explicitly listed fixture fields only. Newly added fields are not automatically shared.
export function visibleFields(g: CanvasGraph, n: CanvasNode) {
  const groups = n.kind === 'approval' || n.kind === 'staff' ? n.props.groups : null
  const first = g.nodes.find((x) => x.kind === 'start')
  return first?.kind === 'start'
    ? first.props.fields.filter(
        (f) =>
          ['title', 'course', 'revision'].includes(f.id) ||
          (f.id === 'fee' && groups?.length === 1 && groups[0] === 'ketoan'),
      )
    : []
}
