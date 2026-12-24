// SPDX-License-Identifier: Apache-2.0
// The canvas block catalog: palette, titles, icons, port labels, and the ops that add a new block or start a new graph.
import { shallowRef } from 'vue'
import { matchesPlugin } from '../forms/plugin-options.ts'
import { words } from '../../../core/terms.ts'
import { plain } from '../../../ui/table.ts'
import { FORMAT, NODE_SIZE, PREFIX, baseOf, nextId, partId, portsOf, usedIds } from './contract.ts'
import { branchWord, kindTitle } from './labels.ts'
import type { CanvasCatalog, CanvasEnumValue, CanvasField, CanvasGraph, CanvasNode, CanvasPoint, CatalogPlugin, GraphOp, NodeKind, WordsLike } from './types.ts'

export type PaletteBlock = {
  kind: NodeKind | 'tell' | null
  plugin?: string
  outcome?: 'approved' | 'rejected' // an end
  title: string
  desc?: string
  tag?: string
  words?: string // what people also call it: found by search, never shown
}

export type PaletteGroup = {
  group: string
  disabled?: boolean
  blocks: PaletteBlock[]
}

export type NewBlockExtra = {
  plugin?: string
  major?: number
  operation?: string
  version?: string
  ports?: string[]
  title?: string
  catalog?: CanvasCatalog
}

// The plain title of a step kind, with the org's words (model/labels.ts). `w` defaults to the current org's words.
export const titleOf = (kind: string, w: WordsLike = words): string => kindTitle({ words: w }, kind)

// The installed plugins the palette offers (catalog.plugins), set by the canvas screen once the catalog is read.
export const livePlugins = shallowRef<CatalogPlugin[]>([])
// Operation IDs are scoped to the package. Legacy tokens keep their original shape.
export const PLUGIN_TOKEN = 'plugin:'
export const blockToken = (b: { kind: string | null; plugin?: string; outcome?: string }): string | null => (b.kind === 'plugin' ? `${PLUGIN_TOKEN}${b.plugin}` : b.outcome ? `${END_TOKEN}${b.outcome}` : b.kind)
const pluginKey = (p: CatalogPlugin) => p.operation ? `${p.id}:${p.operation}` : p.id

export const PALETTE = (w: WordsLike = words, plugins: CatalogPlugin[] = []): PaletteGroup[] => [
  { group: 'Dữ liệu và quy tắc', blocks: [
    { kind: 'lookup', title: titleOf('lookup', w), desc: 'Đọc dữ liệu từ nguồn đã đăng ký', words: 'tra cứu, tìm kiếm, lấy thông tin, danh sách, sổ' },
    { kind: 'write', title: titleOf('write', w), desc: `Gửi ${w.t('phongBan')} chủ nguồn phiếu thêm hoặc sửa một dòng`, words: 'lưu, cập nhật, sổ' },
    { kind: 'rule', title: titleOf('rule', w), desc: 'Tính ra một giá trị, hoặc lý do cần xem kỹ', words: 'quy tắc tính, luật, bảng luật, tính toán, định mức, hạn mức' },
    { kind: 'branch', title: titleOf('branch', w), desc: 'Mỗi điều kiện đi một đường riêng', words: 'rẽ nhánh, chia nhánh, điều kiện, nếu, tùy theo, tuỳ theo' },
  ] },
  { group: 'Con người', blocks: [
    { kind: 'approval', title: titleOf('approval', w), desc: 'Một nhóm duyệt, từ chối hoặc yêu cầu bổ sung', words: 'phê duyệt, ký duyệt, sếp, lãnh đạo, trưởng phòng, giám đốc, xác nhận, đồng ý, quyết định' },
    { kind: 'staff', title: titleOf('staff', w), desc: `${w.T('nguoiDuyet')} điền thêm thông tin`, words: 'nhập thông tin, nhập liệu, biểu mẫu, xử lý, kiểm tra, ghi nhận' },
    { kind: 'revise', title: titleOf('revise', w), desc: `${w.T('nguoiGui')} sửa lại ${w.t('hoSo')}`, words: 'bổ sung, trả về, gửi lại' },
  ] },
  { group: 'Hệ thống', blocks: [
    { kind: 'screening', title: titleOf('screening', w), desc: `AI đọc ${w.t('hoSo')} theo tiêu chí`, words: 'trí tuệ nhân tạo, kiểm tra trước, máy đọc' },
    { kind: 'issue', title: titleOf('issue', w), desc: `Tạo và ký ${w.t('vanBan')}`, words: 'giấy tờ, chứng nhận, phiếu, quyết định, in' },
  ] },
  ...(plugins.length ? [{ group: 'Tiện ích mở rộng', blocks: plugins.map((p): PaletteBlock => ({ kind: 'plugin', plugin: pluginKey(p), title: p.title, desc: p.description, tag: `${p.pluginTitle ?? p.id}@${p.version}` })) }] : []),
  { group: 'Sắp có', disabled: true, blocks: [{ kind: null, title: 'Song song', desc: 'Nhiều nhóm duyệt cùng lúc' }] },
]

// `desc` reads the org's word when asked, never at import (core/terms.ts is filled after the imports have run).
// One entry per outcome, so nobody ends a case the other way without choosing it.
export const END_TOKEN = 'end:'
type Outcome = 'approved' | 'rejected'
const END_NAME: Record<Outcome, string> = { approved: 'Được duyệt', rejected: 'Bị từ chối' }
const END_ITEMS: PaletteBlock[] = [
  { kind: 'end', outcome: 'approved', title: 'Kết thúc: được duyệt', get desc() { return `${words.T('hoSo')} kết thúc, đề nghị được chấp nhận` }, words: 'kết quả, hoàn thành, xong, đồng ý, thành công' },
  { kind: 'end', outcome: 'rejected', title: 'Kết thúc: bị từ chối', get desc() { return `${words.T('hoSo')} kết thúc, đề nghị không được chấp nhận` }, words: 'kết quả, xong, không duyệt, hủy, huỷ, dừng' },
]

// "Báo cho" is a setting of a result, not a step: looked for among the steps, it leads to the results (D62).
export const TELL_TOKEN = 'tell'
const TELL: PaletteGroup = { group: 'Khi có kết quả', blocks: [{ kind: TELL_TOKEN, title: 'Báo cho một nhóm', get desc() { return `Nhóm biết kết quả của ${words.t('hoSo')}, không phải làm gì` }, words: 'thông báo, báo tin, cho biết, nhắn, email, thư, đồng gửi' }] }
// The result it opens first: most groups are told of what was approved.
export const firstEnd = (graph: CanvasGraph): string | undefined => { const ends = graph.nodes.filter((n) => n.kind === 'end'); return (ends.find((n) => n.props.outcome === 'approved') ?? ends[0])?.id }

// Search as people type: without accents, by the words they use. What the title or a synonym names comes before what only the
// description mentions, so Enter takes the first. After "Từ chối" the rejected end leads the whole list.
export function findBlocks(query: string, { plugins = [], ends = false, port }: { plugins?: CatalogPlugin[]; ends?: boolean; port?: string } = {}): PaletteGroup[] {
  const refused = port === 'tu-choi'
  const end: PaletteGroup = { group: 'Kết thúc', blocks: refused ? [...END_ITEMS].reverse() : END_ITEMS }
  const steps = PALETTE(undefined, plugins)
  const all = [...(ends && refused ? [end] : []), ...steps.filter((g) => !g.disabled), TELL, ...steps.filter((g) => g.disabled), ...(ends && !refused ? [end] : [])]
  const q = plain(query).trim()
  if (!q) return all
  const rank = (b: PaletteBlock): number => (plain(`${b.title}, ${b.words ?? ''}`).includes(q) ? 2 : plain(`${b.desc ?? ''} ${b.tag ?? ''} ${b.plugin ?? ''}`).includes(q) ? 1 : 0)
  const best = (g: PaletteGroup): number => Math.max(...g.blocks.map(rank))
  return all.map((g) => ({ ...g, blocks: g.blocks.filter(rank).sort((a, b) => rank(b) - rank(a)) }))
    .filter((g) => g.blocks.length).sort((a, b) => best(b) - best(a))
}

export const KIND_ICON: Record<NodeKind, string> = {
  start: '▶', lookup: '⌕', rule: '≡', branch: '⑂', approval: '✓', approvalTask: '✓', staff: '✎', revise: '↺', screening: '✦', issue: '▣', issueTask: '▣', write: '⇥', plugin: '⧉', end: '■',
}

// Lucide-style icon bodies (24x24 viewBox, stroke-based), one per kind; `approved` and `rejected` are the end marks.
export const KIND_SVG: Record<string, string> = {
  start: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  lookup: '<ellipse cx="12" cy="5" rx="8.5" ry="3"/><path d="M3.5 5v14c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3V5"/><path d="M3.5 12c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3"/>',
  rule: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  branch: '<circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9"/><path d="M12 12v3"/>',
  approval: '<path d="M20 13c0 5-3.5 7.5-7.7 8.97a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  staff: '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7.4 18.6l-4 1 1-4z"/>',
  revise: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  screening: '<path d="M9.9 15.5a2 2 0 0 0-1.4-1.4l-6.1-1.6a.5.5 0 0 1 0-1l6.1-1.6a2 2 0 0 0 1.4-1.4l1.6-6.1a.5.5 0 0 1 1 0l1.6 6.1a2 2 0 0 0 1.4 1.4l6.1 1.6a.5.5 0 0 1 0 1l-6.1 1.6a2 2 0 0 0-1.4 1.4l-1.6 6.1a.5.5 0 0 1-1 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  issue: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/>',
  approved: '<path d="M20 6 9 17l-5-5"/>',
  rejected: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
}
KIND_SVG.plugin = '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>'
KIND_SVG.approvalTask = KIND_SVG.approval
KIND_SVG.issueTask = KIND_SVG.issue

// The tint family of a kind's icon tile: data & rules (slate), people (blue), system/AI (violet).
export const KIND_FAMILY: Record<string, string> = {
  lookup: 'data', rule: 'data', branch: 'data', approval: 'people', approvalTask: 'people', staff: 'people', revise: 'people', screening: 'system', issue: 'system', issueTask: 'system', plugin: 'system',
}

const FIXED_LABEL: Record<string, string> = {
  duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung', issued: 'Đã cấp', failed: 'Cấp lỗi', timer: 'Hết giờ', otherwise: 'Còn lại', out: '',
}

// A branch row reads "Nhánh N" here; flow-view.ts swaps in the row's sentence where it has the labels to write it.
export function PORT_LABEL(node: CanvasNode): Record<string, string> {
  const label: Record<string, string> = {}
  // A plugin's ports are named by its manifest (the live catalog), so the edge reads "Hợp lệ", not "Một đường ra".
  const named = node.kind === 'plugin' ? livePlugins.value.find((p) => matchesPlugin(p, node.props))?.ports ?? [] : []
  for (const port of portsOf(node)) {
    const at = node.kind === 'branch' ? node.props.rows.findIndex((r) => r.id === port) : -1
    label[port] = at >= 0 ? branchWord(at) : named.find((p) => p.id === port)?.label ?? FIXED_LABEL[port] ?? 'Một đường ra'
  }
  return label
}

const PROPS: Record<string, (table: string) => Record<string, unknown>> = {
  lookup: () => ({}),
  rule: (table) => ({ table }),
  branch: () => ({ rows: [], otherwise: true }),
  approval: () => ({ groups: null, groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null }),
  staff: () => ({ groups: null, groupFrom: null, fields: [] }),
  revise: () => ({ fields: [] }),
  screening: () => ({}),
  issue: () => ({}),
  write: () => ({ view: '', op: 'them', key: { column: '', from: '' }, fields: [] }),
  plugin: () => ({ plugin: '', major: 1, config: {}, inputs: {} }),
  end: () => ({ outcome: 'approved' }),
}

// No two steps of a process carry the same name.
export function defaultName(graph: Pick<CanvasGraph, 'nodes'>, title: string): string {
  const taken = new Set(graph.nodes.map((n) => n.name))
  let name = title
  for (let n = 2; taken.has(name); n++) name = `${title} ${n}`
  return name
}

// extra (plugin only): { plugin, major, ports, title }; a "plugin:<id>" kind fills it from extra.catalog.plugins or the live list.
export function newBlockOps(graph: CanvasGraph, kind: string, position: CanvasPoint, extra: NewBlockExtra = {}): { id: string; ops: GraphOp[] } {
  if (kind.startsWith(PLUGIN_TOKEN)) {
    const m = (extra.catalog?.plugins ?? livePlugins.value).find((p) => PLUGIN_TOKEN + pluginKey(p) === kind)
    if (!m) throw new Error(`block: plugin ${kind.slice(PLUGIN_TOKEN.length)} is not installed`)
    return newBlockOps(graph, 'plugin', position, { plugin: m.id, operation: m.operation, version: m.version, major: Number(m.version.split('.')[0]), ports: m.ports.map((x) => x.id), title: m.title })
  }
  if (kind.startsWith(END_TOKEN)) {
    const outcome = kind.slice(END_TOKEN.length) as Outcome
    const { id, ops } = newBlockOps(graph, 'end', position)
    const { node } = ops[0] as Extract<GraphOp, { op: 'addNode' }>
    return { id, ops: [{ op: 'addNode', node: { ...node, name: defaultName(graph, END_NAME[outcome]), props: { outcome } } as CanvasNode }] }
  }
  if (!Object.hasOwn(PROPS, kind)) throw new Error(`block: unknown kind ${kind}`)
  const used = usedIds(graph)
  const id = nextId(used, PREFIX[kind as NodeKind])
  used.add(id)
  const name = kind === 'plugin' && extra.title ? extra.title : defaultName(graph, titleOf(kind))
  const side: GraphOp[] = []
  let table = ''
  if (kind === 'rule') {
    const base = baseOf(graph.process.key || 'moi')
    const files = new Set(graph.tables.map((t) => t.file))
    const keys = new Set(graph.tables.map((t) => t.key))
    let m = 1
    while (files.has(`t${m}`) || keys.has(`${base}_t${m}`)) m++
    table = `${base}_t${m}`
    side.push({ op: 'setTable', key: table, path: '', value: {
      key: table, file: `t${m}`, fileId: `${base}T${m}`, fileName: name, name, hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [],
    } })
  }
  if (kind === 'screening' && graph.screening === null) {
    side.push({ op: 'setProcess', path: 'screening', value: { criteria: [], normal: [], fields: [], context: [], attachment: false } })
  }
  if (kind === 'issue' && graph.document === null) side.push({ op: 'setProcess', path: 'document', value: { template: null, ledger: null } })
  const parts = kind === 'approval' ? { gateway: partId(id, 'Gw', used), doneFlow: partId(id, 'Done', used) }
    : kind === 'issue' ? { gateway: partId(id, 'Gw', used), toFlow: partId(id, 'Done', used) }
      : kind === 'plugin' ? { gateway: partId(id, 'Gw', used), toFlow: partId(id, 'Done', used), ports: [...(extra.ports ?? [])] } : {}
  const props = PROPS[kind](table)
  if (kind === 'plugin') Object.assign(props, { plugin: extra.plugin ?? '', major: extra.major ?? 1,
    ...(extra.operation ? { operation: extra.operation, version: extra.version } : {}) })
  const node = { id, kind, name, position: { ...position }, size: { ...NODE_SIZE }, doc: '', props, parts,
    timer: kind === 'screening' ? { id: partId(id, 'Timer', used), duration: 'PT2M', edge: null } : null } as CanvasNode
  return { id, ops: [{ op: 'addNode', node }, ...side] }
}

export function newGraph({ managers }: { managers: string[] }): CanvasGraph {
  const node = (id: string, kind: NodeKind, name: string, x: number, props: Record<string, unknown>, y = 0): CanvasNode => ({ id, kind, name, position: { x, y }, size: { ...NODE_SIZE }, doc: '', props, parts: {}, timer: null } as CanvasNode)
  return {
    format: FORMAT,
    process: { key: '', keySource: 'name', name: '', description: '', department: '', managers, starters: null, licence: null, doc: '' },
    layout: 'di', viewOnly: null, lookups: [], tables: [], screening: null, document: null,
    nodes: [
      node('start', 'start', titleOf('start'), 0, { fields: [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }] }),
      // Ids match the server's endRenames, so saving renames nothing.
      node('end-approved', 'end', 'Được duyệt', 560, { outcome: 'approved' }),
      node('end-rejected', 'end', 'Bị từ chối', 560, { outcome: 'rejected' }, 140),
    ],
    edges: [], notes: [], imports: null, dropped: [],
  }
}

const idsOf = (list: { id: string }[]): Set<string> => new Set(list.map((x) => x.id))
export function newFieldId(graph: CanvasGraph): string {
  return nextId(new Set([...usedIds(graph), ...graph.nodes.flatMap((n) => [...idsOf((n.props as { fields?: CanvasField[] }).fields ?? [])])]), 'muc')
}
export const newEnumId = (field: { values?: CanvasEnumValue[] }): string => nextId(idsOf(field.values ?? []), 'gt')
export function newLookupName(graph: CanvasGraph, view: string): string {
  // LOOKUP_NAME is letters only: a word starting with a digit adds nothing, and an empty result starts from x.
  let name = view.split('_').map((w) => w[0] ?? '').join('').toLowerCase().replace(/[^a-z]/g, '') || 'x'
  const taken = new Set(graph.lookups.map((l) => l.name))
  while (taken.has(name)) name += 'x'
  return name
}
