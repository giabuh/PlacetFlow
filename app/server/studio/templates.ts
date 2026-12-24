// SPDX-License-Identifier: Apache-2.0
import type { CanvasDecision, CanvasField, CanvasGraph, CanvasNode } from '../canvas/types.ts'
import { APPROVED_END_ID, REJECTED_END_ID } from '../workflow/progress.ts'
import { packageFormat, unpack, type Package } from './package.ts'
import { instantiate, solutionFormat, type Solution } from './solution.ts'
import { defaultWorkspace } from './workspace.ts'

const text = (id: string, name: string) => ({ id, name, type:'string' as const, required:true })
const number = (id: string, name: string) => ({ ...text(id,name), type:'long' as const })
function template(id: string, name: string, subject: string, create: string, fields: Solution['start']['fields'],
  steps: Solution['steps'], finish: string, view: 'list' | 'board' = 'list'): Solution {
  return { format:solutionFormat, id, version:'1.0.0', name, finish, start:{ name:create, fields:[text('title',subject), ...fields] },
    steps, workspace:{ ...defaultWorkspace(), subject, create, view } }
}
export const templates = [
  template('tuyen-sinh','Tuyển sinh','Học viên','Ghi danh mới',[text('course','Khóa học'),text('phone','Số điện thoại')],[
    { name:'Xếp lớp', fields:[text('className','Lớp'),number('sessions','Số buổi')] },
    { name:'Xác nhận học phí', fields:[text('receipt','Mã biên nhận')] },
  ],'Đã ghi danh'),
  template('nhap-kho','Nhập kho','Lô hàng','Tạo phiếu nhập',[text('sku','Mã hàng'),number('quantity','Số lượng dự kiến')],[
    { name:'Kiểm đếm', fields:[number('counted','Số lượng thực nhận')] },
    { name:'Cất hàng', fields:[text('bin','Vị trí lưu kho')] },
  ],'Đã nhập kho'),
  template('ban-hang','Cơ hội bán hàng','Khách hàng','Thêm cơ hội',[text('product','Sản phẩm')],[
    { name:'Tư vấn', fields:[text('needs','Nhu cầu')] },
    { name:'Báo giá', fields:[number('quote','Giá đề xuất')] },
    { name:'Ghi nhận kết quả', fields:[text('result','Phản hồi')] },
  ],'Đã xử lý','board'),
  template('tuyen-dung','Tuyển dụng','Ứng viên','Thêm ứng viên',[text('position','Vị trí ứng tuyển')],[
    { name:'Nhận xét trước khi duyệt', fields:[text('profileNote','Nhận xét hồ sơ')] },
    { name:'Phỏng vấn', fields:[text('evaluation','Đánh giá')] },
  ],'Đã đánh giá','board'),
]

// Workflows with an approval or a branch need the full graph, so they are written as packages (package.ts).
const long = (id: string, name: string): CanvasField => ({ id, name, type: 'long', required: true })
const day = (id: string, name: string): CanvasField => ({ id, name, type: 'date', required: true })
const choice = (id: string, name: string, values: string[][]): CanvasField => ({ id, name, type: 'enum', required: true, values: values.map(([id, name]) => ({ id, name })) })
type Block = CanvasNode extends infer N ? N extends CanvasNode ? Pick<N, 'id' | 'name' | 'kind' | 'props'> & { parts?: N['parts']; at?: [number, number] } : never : never
const staff = (id: string, name: string, fields: CanvasField[]): Block => ({ id, name, kind: 'staff', props: { groups: [id], groupFrom: null, fields } })
const approval = (id: string, name: string, decisions: CanvasDecision[]): Block => ({ id, name, kind: 'approval', parts: { gateway: id + 'Gw', doneFlow: id + 'Done' },
  props: { groups: [id], groupFrom: null, decisions, exceptionNote: false, confirm: null } })
// links: [from, port, to, label]. A step's group slot has the step's own id.
function application(id: string, name: string, subject: string, create: string, description: string, blocks: Block[], links: [string, string, string, string?][]): Package {
  const nodes = blocks.map(({ at, ...b }, i) => ({
    position: { x: 320 * (at?.[0] ?? i), y: 80 + 180 * (at?.[1] ?? 0) }, size: { w: 240, h: 96 }, doc: '', parts: {}, timer: null, ...b }) as CanvasNode)
  const steps = blocks.filter((b) => b.kind === 'staff' || b.kind === 'approval')
  const graph: CanvasGraph = {
    format: 'placetflow-canvas/1',
    process: { key: id, keySource: 'imported', name, description, department: '', managers: ['quan-ly'], starters: ['nguoi-tao'], licence: null, doc: '',
      workspace: { ...defaultWorkspace(), subject, create } },
    layout: 'di', viewOnly: null, lookups: [], tables: [], screening: null, document: null, nodes,
    edges: links.map(([source, port, target, label = ''], i) => ({ id: 'f' + (i + 1), source, port, target, label })),
    notes: [], groups: [], imports: null, dropped: [],
  }
  return { format: packageFormat, id, version: '1.0.0', name, description, registers: [], requirements: [], graph,
    slots: [{ id: 'quan-ly', name: 'Quản lý ứng dụng', use: 'Quản lý' }, { id: 'nguoi-tao', name: 'Người tạo hồ sơ', use: 'Tạo hồ sơ' },
      ...steps.map((s) => ({ id: s.id, name: s.name, use: 'Bước “' + s.name + '”' }))] }
}
export const packages: Package[] = [
  application('thiet-bi', 'Bảo trì thiết bị', 'Phiếu bảo trì', 'Báo hỏng', 'Báo hỏng, kiểm tra, duyệt chi phí khi vượt hạn mức rồi sửa chữa và nghiệm thu.', [
    { id: 'start', name: 'Báo hỏng', kind: 'start', props: { fields: [text('title', 'Thiết bị'), text('assetCode', 'Mã thiết bị'), text('symptom', 'Tình trạng'),
      choice('urgency', 'Mức độ', [['thuong', 'Bình thường'], ['gap', 'Cần xử lý ngay']])] } },
    staff('inspect', 'Kiểm tra', [text('cause', 'Nguyên nhân'), long('cost', 'Chi phí dự kiến')]),
    { id: 'limit', name: 'Vượt hạn mức?', kind: 'branch', props: { rows: [{ id: 'r1', when: [{ var: 'cost', op: '>', value: 5000000 }], reason: '' }], otherwise: true } },
    { ...approval('approve', 'Duyệt chi phí', ['duyet', 'tu-choi']), at: [3, 1] },
    staff('repair', 'Sửa chữa', [text('work', 'Việc đã làm'), long('paid', 'Chi phí thực tế')]),
    staff('accept', 'Nghiệm thu', [text('result', 'Kết quả chạy thử')]),
    { id: APPROVED_END_ID, name: 'Đã sửa xong', kind: 'end', props: { outcome: 'approved' } },
    { id: REJECTED_END_ID, name: 'Không sửa', kind: 'end', props: { outcome: 'rejected' }, at: [4, 1] },
  ], [['start', 'out', 'inspect'], ['inspect', 'out', 'limit'], ['limit', 'r1', 'approve', 'Có'], ['limit', 'otherwise', 'repair', 'Không'],
    ['approve', 'duyet', 'repair', 'Duyệt'], ['approve', 'tu-choi', REJECTED_END_ID, 'Từ chối'], ['repair', 'out', 'accept'], ['accept', 'out', APPROVED_END_ID]]),
  application('nghi-phep', 'Nghỉ phép', 'Đơn nghỉ', 'Xin nghỉ', 'Gửi đơn nghỉ, người phụ trách duyệt hoặc từ chối, rồi ghi nhận ngày phép.', [
    { id: 'start', name: 'Xin nghỉ', kind: 'start', props: { fields: [text('title', 'Lý do nghỉ'), day('fromDate', 'Nghỉ từ ngày'), day('toDate', 'Đến hết ngày'), { ...long('days', 'Số ngày nghỉ'), count: { from: 'fromDate', to: 'toDate' } }, text('handover', 'Người nhận bàn giao')] } },
    approval('approve', 'Duyệt đơn', ['duyet', 'tu-choi']),
    staff('record', 'Ghi nhận ngày phép', [long('remaining', 'Số ngày phép còn lại')]),
    { id: APPROVED_END_ID, name: 'Đã ghi nhận', kind: 'end', props: { outcome: 'approved' } },
    { id: REJECTED_END_ID, name: 'Không duyệt', kind: 'end', props: { outcome: 'rejected' }, at: [2, 1] },
  ], [['start', 'out', 'approve'], ['approve', 'duyet', 'record', 'Duyệt'], ['approve', 'tu-choi', REJECTED_END_ID, 'Từ chối'], ['record', 'out', APPROVED_END_ID]]),
]

// One shape for a gallery, whichever format is behind it. steps: the steps that need a group, in the order create() takes them.
export type ApplicationTemplate = {
  id: string
  name: string
  subject: string
  summary: string
  steps: { id: string; name: string; approves: boolean }[]
  create: (groups: { manager: string; starter: string; steps: string[] }) => CanvasGraph
}
export const applicationTemplates: ApplicationTemplate[] = [
  ...templates.map((m): ApplicationTemplate => ({
    id: m.id, name: m.name, subject: m.workspace.subject, summary: [m.start.name, ...m.steps.map((s) => s.name), m.finish].join(', '),
    steps: m.steps.map((s, i) => ({ id: 'stage' + (i + 1), name: s.name, approves: false })),
    create: ({ manager, starter, steps }) => instantiate(m, manager, starter, steps),
  })),
  ...packages.map((p): ApplicationTemplate => {
    const steps = p.slots.slice(2)
    return {
      id: p.id, name: p.name, subject: p.graph.process.workspace!.subject, summary: p.description, steps: steps.map(({ id, name }) => ({ id, name, approves: p.graph.nodes.some((n) => n.id === id && n.kind === 'approval') })),
      create: (groups) => unpack(p, { registers: {}, slots: { 'quan-ly': groups.manager, 'nguoi-tao': groups.starter, ...Object.fromEntries(steps.map((s, i) => [s.id, groups.steps[i]])) } }),
    }
  }),
]
