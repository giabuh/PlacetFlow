// SPDX-License-Identifier: Apache-2.0
// What an application does that nobody is asked about while it is installed or published: who may create without being
// chosen, what is deleted, and what leaves the case. Read from the graph, never from what its author says about it.
// Shared by the installer, the Hub and the publish report, so it must load where there is no Node.
import type { CanvasGraph, CanvasNode } from '../canvas/types.ts'
import { said, slotUses, type Package, type Slot } from './package.ts'

// key: the same for the same effect, another one when it reaches further. ask: a person has to agree to it.
export type Effect = { key: string; code: 'open-start' | 'public' | 'deletes' | 'writes' | 'record' | 'plugin' | 'ai' | 'issues'; ask: boolean; text: string; node?: string }
export type Words = { record?: string; document?: string; source?: (view: string) => string; register?: (id: string) => string }

// A stored draft comes back with its keys in another order.
const sorted = (map: Record<string, string>) => Object.entries(map).sort(([a], [b]) => (a < b ? -1 : 1))

export function effectsOf(graph: CanvasGraph, { record = 'hồ sơ', document = 'văn bản', source = (view) => view, register }: Words = {}): Effect[] {
  const out: Effect[] = []
  const add = (code: Effect['code'], reach: unknown, text: string, more: { ask?: true; node?: string } = {}) =>
    out.push({ key: JSON.stringify([code, more.node, reach]), code, ask: !!more.ask, text, ...(more.node !== undefined && { node: more.node }) })
  const { starters, congKhai: open, luuTru: days, workspace } = graph.process
  const Each = record[0].toUpperCase() + record.slice(1)

  if (open) add('public', [open.gioMo, open.gioDong, open.tranTuXa], 'Người ngoài tổ chức tạo được ' + record + ' mà không cần đăng nhập, từ ' + open.gioMo + ' đến ' + open.gioDong + '.', { ask: true })
  if (days !== undefined) add('deletes', days, Each + ' đã kết thúc bị xóa hẳn sau ' + days + ' ngày và không khôi phục được.', { ask: true })
  if (!starters?.length) add('open-start', null, 'Mọi người có tài khoản đều tạo được ' + record + '.')
  if (workspace?.record) add('record', [workspace.record.register, workspace.record.code, sorted(workspace.record.columns)], 'Mỗi ' + record + ' được ghi vào sổ dữ liệu' + (register ? ' ' + said(register(workspace.record.register)) : '') + '.')

  // Every kind is here, so a new kind of step cannot be left out in silence.
  const step = (n: CanvasNode) => (n.name.trim() ? 'Bước ' + said(n.name) : 'Một bước')
  const nothing = () => {}
  const does: { [K in CanvasNode['kind']]: (n: Extract<CanvasNode, { kind: K }>) => void } = {
    start: nothing, lookup: nothing, rule: nothing, branch: nothing, approval: nothing, approvalTask: nothing, staff: nothing, revise: nothing, end: nothing,
    write(n) {
      const { view, op, key, fields } = n.props, columns = fields.map((f) => f.column).join(', ')
      add('writes', [view, op, key.column, key.from, fields.map((f) => [f.column, f.from, f.value])], step(n) + (op === 'them' ? ' thêm dòng vào ' + said(source(view)) + ', ghi các cột ' + [key.column, columns].filter(Boolean).join(', ')
        : ' sửa dòng của ' + said(source(view)) + ' tìm theo cột ' + key.column + ', ghi các cột ' + columns) + '.', { node: n.id })
    },
    plugin(n) {
      const { plugin, major, version, operation, inputs } = n.props
      add('plugin', [plugin, major, version, operation, sorted(inputs)], step(n) + ' gửi dữ liệu của ' + record + ' cho tiện ích ' + said(plugin) + '. Tiện ích có thể gọi dịch vụ bên ngoài.', { node: n.id })
    },
    screening(n) { add('ai', [graph.screening?.fields, graph.screening?.context, graph.screening?.attachment], step(n) + ' gửi nội dung ' + record + (graph.screening?.attachment ? ' và tệp đính kèm' : '') + ' cho AI đánh giá.', { node: n.id }) },
    issue(n) { issues(n) },
    issueTask(n) { issues(n) },
  }
  const issues = (n: CanvasNode) => add('issues', [graph.document?.template, graph.document?.ledger?.amount, graph.document?.ledger?.unit], step(n) + ' tự cấp ' + document + (graph.document?.ledger ? ' và ghi số tiền vào sổ theo dõi' : '') + '.', { node: n.id })
  for (const n of graph.nodes) (does[n.kind] as (n: CanvasNode) => void)(n)
  return out
}

// label: the author's name for a group, always in quotes. What the Hub shows and what the installer asks to confirm are this one answer.
export type Review = { slots: (Slot & { label: string; uses: string[] })[]; effects: Effect[] }
export function reviewPackage(p: Package, words?: Pick<Words, 'record' | 'document'>): Review {
  const uses = slotUses(p.graph, words?.record), named = new Map([...p.registers, ...p.requirements.flatMap((r) => (r.kind ? [r] : []))].map((x) => [x.id, x.name]))
  const name = (id: string) => named.get(id) ?? id
  return { slots: p.slots.map((s) => ({ ...s, label: said(s.name), uses: uses.get(s.id) ?? [] })), effects: effectsOf(p.graph, { ...words, source: name, register: name }) }
}
