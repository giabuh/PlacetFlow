// SPDX-License-Identifier: Apache-2.0
// What an application does that nobody is asked about while it is installed or published: who may create without being
// chosen, what is decided without a person, what is deleted, and what leaves the case. Read from the graph, never from what its author says about it.
// Shared by the installer, the Hub and the publish report, so it must load where there is no Node.
import type { CanvasCondition, CanvasGraph, CanvasNode } from '../canvas/types.ts'
import { labelOf } from '../canvas/labels.ts'
import { wordsFrom } from '../org/terms.ts'
import { said, slotUses, type Package, type Slot } from './package.ts'
import { unattended, type Way } from './unattended.ts'

// key: the same for the same effect, another one when it reaches further. ask: a person has to agree to it.
export type Effect = { key: string; code: 'open-start' | 'open-page' | 'public' | 'deletes' | 'timer' | 'skips' | 'rejects' | 'writes' | 'record' | 'plugin' | 'ai' | 'issues'; ask: boolean; text: string; node?: string }
export type Words = { record?: string; document?: string; source?: (view: string) => string; register?: (id: string) => string; group?: (code: string) => string | undefined }

// A stored draft comes back with its keys in another order.
const sorted = (map: Record<string, string>) => Object.entries(map).sort(([a], [b]) => (a < b ? -1 : 1))

const ANSWERS = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const OPS = { '==': 'là', '!=': 'khác', '<': 'nhỏ hơn', '>': 'lớn hơn', '<=': 'không quá', '>=': 'từ' }
// Empty for no time at all. What is not a duration cannot be published, and is shown as it stands.
function inWords(duration: string): string {
  const parts = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration)
  return parts ? parts.slice(1).flatMap((n, i) => (Number(n) ? [Number(n) + ' ' + ['ngày', 'giờ', 'phút', 'giây'][i]] : [])).join(' ') : said(duration)
}

export function effectsOf(graph: CanvasGraph, { record = 'hồ sơ', document = 'văn bản', source = (view) => view, register, group }: Words = {}): Effect[] {
  const out: Effect[] = []
  const add = (code: Effect['code'], reach: unknown, text: string, more: { ask?: true; node?: string } = {}) =>
    out.push({ key: JSON.stringify([code, more.node, reach]), code, ask: !!more.ask, text, ...(more.node !== undefined && { node: more.node }) })
  const { starters, congKhai: open, luuTru: days, workspace } = graph.process
  const Each = record[0].toUpperCase() + record.slice(1)

  if (open) add('public', [open.gioMo, open.gioDong, open.tranTuXa], 'Người ngoài tổ chức tạo được ' + record + ' mà không cần đăng nhập, từ ' + open.gioMo + ' đến ' + open.gioDong + '.', { ask: true })
  if (days !== undefined) add('deletes', days, Each + ' đã kết thúc bị xóa hẳn sau ' + days + ' ngày và không khôi phục được.', { ask: true })
  if (!starters?.length) add('open-start', null, 'Mọi người có tài khoản đều tạo được ' + record + '.')
  if (workspace?.record) add('record', [workspace.record.register, workspace.record.code, sorted(workspace.record.columns)], 'Mỗi ' + record + ' được ghi vào sổ dữ liệu' + (register ? ' ' + said(register(workspace.record.register)) : '') + '.')

  for (const p of workspace?.pages ?? []) if (!p.audience.length && p.kind !== 'step')
    add('open-page', p.id, 'Trang ' + said(p.title) + ' không giới hạn nhóm: mọi người mở được ứng dụng đều xem được.')

  // Every kind is here, so a new kind of step cannot be left out in silence.
  const step = (n: CanvasNode) => (n.name.trim() ? 'Bước ' + said(n.name) : 'Một bước')
  decisions()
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
  // What happens where no person decides.
  function decisions() {
    const nameOf = (v: string) => {
      const l = [...graph.lookups].sort((a, b) => b.name.length - a.name.length).find((x) => v.startsWith(x.name + '_'))
      return l ? (v === l.name + '_found' ? 'có dữ liệu trong ' + said(source(l.view)) : 'cột ' + said(v.slice(l.name.length + 1)) + ' của ' + said(source(l.view)))
        : said(labelOf(graph, { sources: {}, roles: null, words: wordsFrom({ hoSo: record, vanBan: document }) }, v))
    }
    const fields = graph.nodes.flatMap((n) => ('fields' in n.props && n.kind !== 'write' ? n.props.fields as { id: string; values?: { id: string; name: string }[] }[] : []))
    const valueOf = ({ var: v, value, ref }: CanvasCondition) => (ref !== undefined ? nameOf(ref) : typeof value === 'boolean' ? (value ? 'đúng' : 'sai')
      : said((v === 'decision' && Object.hasOwn(ANSWERS, String(value)) ? ANSWERS[value as keyof typeof ANSWERS] : undefined) ?? fields.find((f) => f.id === v)?.values?.find((x) => x.id === value)?.name ?? group?.(String(value))
        ?? graph.tables.flatMap((t) => t.outputs).find((o) => o.name === v)?.values?.find((x) => x.code === value)?.label ?? String(value)))
    const rowsOf = (n: CanvasNode) => (n.kind === 'branch' ? n.props.rows.map((r) => r.when) : [])
    const tablesOf = (when: CanvasCondition[]) => graph.tables.filter((t) => when.some((c) => t.outputs.some((o) => o.name === c.var || o.name === c.ref) || c.var === t.key))
    const some = (list: string[], and: string, max: number) => list.slice(0, max).join(and) + (list.length > max ? and + 'còn ' + (list.length - max) + ' điều kiện nữa' : '')
    const way = (n: CanvasNode, { port, when }: Way) => {
      if (n.kind === 'plugin') return 'tiện ích ' + said(n.props.plugin) + ' trả lời ' + said(port)
      if (n.kind === 'issue') return port === 'failed' ? 'cấp ' + document + ' bị lỗi' : 'cấp được ' + document
      const rows = when ? [when] : rowsOf(n), tables = tablesOf(rows.flat())
      const each = rows.map((r) => some(r.map((c) => nameOf(c.var) + ' ' + OPS[c.op] + ' ' + valueOf(c)), ' và ', 4) || 'mọi trường hợp')
      return (when ? each[0] : each.length ? 'không phải trường hợp ' + some(each, ' hoặc ', 4) : 'mọi trường hợp') + (tables.length ? ', theo bảng quy tắc ' + tables.map((t) => said(t.name)).join(', ') : '')
    }
    // The other rows and the tables that feed the condition belong to it: a new threshold lets other cases through.
    const reach = (n: CanvasNode, ways: Way[]) => ways.map(({ port, when }) => [port, (when ? [when] : rowsOf(n)).map((r) => r.map((c) => [c.var, c.op, c.value, c.ref])),
      tablesOf(when ?? rowsOf(n).flat()).map((t) => t.rows.map((r) => [r.cells, r.out])), graph.edges.filter((e) => e.source === n.id && e.port === port).map((e) => e.target)])
    const place = (n: CanvasNode) => (n.kind === 'end' ? (n.props.outcome === 'approved' ? 'kết quả được duyệt' : 'kết quả từ chối') + (n.name.trim() ? ' ' + said(n.name) : '') : 'bước ' + said(n.name))
    for (const x of unattended(graph)) {
      const { node } = x, at = { node: node.id }
      if (x.what === 'timer') {
        const time = inWords(x.duration), what = node.kind === 'screening' ? 'chưa xong' : 'chưa ai xử lý'
        add('timer', [x.duration, x.target?.id, !!x.skips, !!x.refuses], step(node) + ': ' + (time ? 'sau ' + time + ' ' + what + ' thì tự chuyển tới ' : 'không chờ ai xử lý, tự chuyển ngay tới ') + (x.target ? place(x.target) : 'nơi chưa chọn') + '.'
          + (x.skips ? ' ' + Each + ' có thể tới ' + (x.skips.name.trim() ? said(x.skips.name) : 'kết quả được duyệt') + ' mà không ai duyệt.' : '')
          + (x.refuses ? ' ' + Each + ' có thể tới ' + (x.refuses.name.trim() ? said(x.refuses.name) : 'kết quả từ chối') + ' mà không ai xem.' : ''), { ...at, ...(x.skips && { ask: true as const }) })
      } else if (x.what === 'answer') add('skips', x.answers, step(node) + ': trả lời ' + x.answers.map((d) => said(ANSWERS[d])).join(', ') + ' vẫn đưa ' + record + ' tới kết quả được duyệt.', { ...at, ask: true })
      else {
        const when = ', khi ' + some(x.ways.map((w) => way(node, w)), '; khi ', 6) + '.'
        if (x.what === 'round') add('skips', reach(node, x.ways), step(node) + ' cho ' + record + ' tới kết quả được duyệt mà không ai duyệt' + when, { ...at, ask: true })
        else add('rejects', reach(node, x.ways), step(node) + ' tự từ chối ' + record + ', không ai xem' + when, at)
      }
    }
  }
  for (const n of graph.nodes) (does[n.kind] as (n: CanvasNode) => void)(n)
  return out
}

// label: the author's name for a group, always in quotes. What the Hub shows and what the installer asks to confirm are this one answer.
export type Review = { slots: (Slot & { label: string; uses: string[] })[]; effects: Effect[] }
export function reviewPackage(p: Package, words?: Pick<Words, 'record' | 'document'>): Review {
  const uses = slotUses(p.graph, words?.record), named = new Map([...p.registers, ...p.requirements.flatMap((r) => (r.kind ? [r] : []))].map((x) => [x.id, x.name]))
  const name = (id: string) => named.get(id) ?? id
  return { slots: p.slots.map((s) => ({ ...s, label: said(s.name), uses: uses.get(s.id) ?? [] })), effects: effectsOf(p.graph, { ...words, source: name, register: name, group: (id) => p.slots.find((s) => s.id === id)?.name }) }
}
