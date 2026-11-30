// SPDX-License-Identifier: Apache-2.0
// Process change impact (spec 6, C1): the shape of one process version (review steps, step order, decision table rows)
// and the diff of two shapes, plus what the diff does to confirmed regulation links. Pure: no IO.
import { parseXml, byTag, NS } from '../workflow/bpmn.ts'
import { flowGraph } from '../workflow/progress.ts'
import { candidatesOf, linkState } from './quy-che.ts'
import type {
  ClauseEffectLink,
  ClauseEffects,
  LinkCandidate,
  ProcessShape,
  QuyCheLienKetRow,
  RuleRowDiffItem,
  RuleRowView,
  RuleTableDiff,
  ShapeDiff,
  ShapeRuleRow,
  ShapeStep,
  StepDiffItem,
  StepPick,
} from './types.ts'

// Same pattern as quy-che.ts (not exported there, and that file is not edited here).
const PIN = /__[0-9a-f]{32}$/
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const byId = (a: string, b: string): number => String(a).localeCompare(String(b), 'en', { numeric: true })

type FlowGraphShape = {
  start: string | null
  nodes: Map<string, { id: string; kind: string }>
  next: Map<string, string[]>
}

// Step-level walk: from the start and from every userTask, through every other node, to a userTask or an end event.
function walk(graph: FlowGraphShape): Array<[string, string]> {
  const targets = (from: string): string[] => {
    const found = new Set<string>()
    const seen = new Set<string>()
    const go = (id: string): void => {
      for (const n of graph.next.get(id) ?? []) {
        const kind = graph.nodes.get(n)!.kind
        if (kind === 'userTask') found.add(n)
        else if (kind === 'endEvent') found.add('ket-thuc')
        else if (!seen.has(n)) { seen.add(n); go(n) }
      }
    }
    go(from)
    return [...found].sort(cmp)
  }
  const from: Array<[string, string]> = [...(graph.start ? [['bat-dau', graph.start] as [string, string]] : []), ...[...graph.nodes.values()].filter((n) => n.kind === 'userTask').map((n) => [n.id, n.id] as [string, string])]
  return from.flatMap(([label, id]) => targets(id).map((to) => [label, to] as [string, string])).sort((a, b) => cmp(a[0], b[0]) || cmp(a[1], b[1]))
}

export const stepEdges = (bpmnXml: string): Array<[string, string]> => walk(flowGraph(parseXml(bpmnXml)) as FlowGraphShape)

export function shapeOf({ key, name, bpmn, dmns = [] }: {
  key: string
  name: string
  bpmn: string
  dmns?: Array<{ xml: string }>
}): ProcessShape {
  const doc = parseXml(bpmn)
  const edges = walk(flowGraph(doc) as FlowGraphShape)
  const steps: ShapeStep[] = (byTag(doc, NS.bpmn, 'userTask') as Element[]).map((el) => {
    const groups = (el.getAttributeNS(NS.flowable, 'candidateGroups') ?? '').split(',').map((g) => g.trim()).filter(Boolean).sort(cmp)
    const assignee = el.getAttributeNS(NS.flowable, 'assignee')
    const id = el.getAttribute('id')!
    return { id, ten: el.getAttribute('name') ?? '', nhom: assignee ? [...groups, assignee] : groups, tiepTheo: edges.filter(([f]) => f === id).map(([, t]) => t) }
  })
  const tableNames = new Map<string, string>()
  for (const d of dmns) {
    try {
      for (const dec of byTag(parseXml(d.xml), NS.dmn, 'decision') as Element[]) {
        const k = String(dec.getAttribute('id')).trim().replace(PIN, '')
        tableNames.set(k, dec.getAttribute('name') || k)
      }
    } catch { /* candidatesOf skips a malformed DMN too */ }
  }
  const candidates = candidatesOf([{ key, name, steps: steps.map((s) => ({ id: s.id, name: s.ten })), dmns }])
  const rows: ShapeRuleRow[] = candidates.filter((c) => c.loai === 'luat').map((c) => {
    const at = c.dich.lastIndexOf('#')
    const table = c.dich.slice(0, at)
    return { ...c, table, tableName: tableNames.get(table) ?? table, ruleId: c.dich.slice(at + 1) }
  })
  return { key, name, steps, edges, candidates, rows }
}

const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

function diffSteps(before: Pick<ProcessShape, 'steps'>, after: Pick<ProcessShape, 'steps'>): StepDiffItem[] {
  const was = new Map(before.steps.map((s) => [s.id, s]))
  const now = new Set(after.steps.map((s) => s.id))
  const pick = ({ ten, nhom, tiepTheo }: ShapeStep): StepPick => ({ ten, nhom, tiepTheo })
  const out: StepDiffItem[] = after.steps.map((s) => {
    const b = was.get(s.id)
    if (!b) return { id: s.id, trangThai: 'them', doi: [], truoc: null, sau: pick(s) }
    const doi: Array<'ten' | 'nhom' | 'tiepTheo'> = [...(b.ten !== s.ten ? ['ten' as const] : []), ...(same(b.nhom, s.nhom) ? [] : ['nhom' as const]), ...(same(b.tiepTheo, s.tiepTheo) ? [] : ['tiepTheo' as const])]
    return { id: s.id, trangThai: doi.length ? 'doi' : 'giu', doi, truoc: pick(b), sau: pick(s) }
  })
  for (const s of before.steps) if (!now.has(s.id)) out.push({ id: s.id, trangThai: 'bo', doi: [], truoc: pick(s), sau: null })
  return out
}

const view = (r: ShapeRuleRow | null | undefined): RuleRowView | null => (r ? { id: r.id, text: r.text } : null)

function diffTable(was: ShapeRuleRow[], now: ShapeRuleRow[]): RuleRowDiffItem[] {
  const dong: RuleRowDiffItem[] = []
  const free = [...now]
  const left: ShapeRuleRow[] = []
  // Equal rows with the same id are kept first, over the whole table, so a twin of a changed row is not taken for its move.
  const rest: ShapeRuleRow[] = []
  for (const b of was) {
    const i = free.findIndex((a) => a.bam === b.bam && a.ruleId === b.ruleId)
    if (i < 0) { rest.push(b); continue }
    dong.push({ trangThai: 'giu', truoc: view(b), sau: view(free.splice(i, 1)[0]) })
  }
  for (const b of rest) {
    const j = free.findIndex((a) => a.bam === b.bam)
    if (j < 0) { left.push(b); continue }
    dong.push({ trangThai: 'doi-cho', truoc: view(b), sau: view(free.splice(j, 1)[0]) })
  }
  for (const b of left) {
    const j = free.findIndex((a) => a.ruleId === b.ruleId)
    if (j < 0) { dong.push({ trangThai: 'bo', truoc: view(b), sau: null }); continue }
    dong.push({ trangThai: 'doi', truoc: view(b), sau: view(free.splice(j, 1)[0]) })
  }
  for (const a of free) dong.push({ trangThai: 'them', truoc: null, sau: view(a) })
  return dong.filter((d) => d.trangThai !== 'giu')
    .sort((x, y) => (x.sau && y.sau ? byId(x.sau.id, y.sau.id) : x.sau ? -1 : y.sau ? 1 : 0) || byId(x.truoc?.id ?? '', y.truoc?.id ?? ''))
}

function diffRows(before: Pick<ProcessShape, 'rows'>, after: Pick<ProcessShape, 'rows'>): RuleTableDiff[] {
  const group = (rows: ShapeRuleRow[]): Map<string, ShapeRuleRow[]> => rows.reduce((m, r) => m.set(r.table, [...(m.get(r.table) ?? []), r]), new Map<string, ShapeRuleRow[]>())
  const [was, now] = [group(before.rows), group(after.rows)]
  const out: RuleTableDiff[] = []
  for (const key of [...new Set([...was.keys(), ...now.keys()])].sort(cmp)) {
    const [b, a] = [was.get(key) ?? [], now.get(key) ?? []]
    const dong = diffTable(b, a)
    if (!dong.length) continue
    out.push({ key, ten: a[0]?.tableName ?? b[0].tableName, trangThai: !b.length ? 'them' : !a.length ? 'bo' : 'doi', dong })
  }
  return out
}

export const diffShapes = (before: ProcessShape, after: ProcessShape): ShapeDiff => ({ buoc: diffSteps(before, after), luat: diffRows(before, after) })

export function clauseEffects({ links, clauses, before, after, diff }: {
  links?: Array<Omit<QuyCheLienKetRow, 'trang_thai'> & { trang_thai?: string }> | null
  clauses?: Record<string, { ten?: string | null; tieuDe?: string | null; bam?: string | null }> | null
  before: LinkCandidate[]
  after: LinkCandidate[]
  diff: ShapeDiff
}): ClauseEffects {
  const idOf = (l: Pick<QuyCheLienKetRow, 'loai' | 'quy_trinh' | 'dich'>): string => `${l.loai}:${l.quy_trinh}:${l.dich}`
  const [was, now] = [new Map(before.map((c) => [c.id, c])), new Map(after.map((c) => [c.id, c]))]
  const mine = (links ?? []).filter((l) => l.quy_trinh === (after[0] ?? before[0])?.quyTrinh)
  const lienKet: ClauseEffectLink[] = []
  for (const l of mine) {
    const clause = clauses?.[`${l.ma}#${l.ref}`] ?? null
    const [b, a] = [was.get(idOf(l)), now.get(idOf(l))]
    const [truoc, sau] = [linkState(l, clause, b), linkState(l, clause, a)]
    if (truoc === sau && sau === 'ok') continue
    const moved = sau === 'ok' || a?.bam === l.bam_dich ? null : after.find((c) => c.loai === l.loai && c.quyTrinh === l.quy_trinh && c.bam === l.bam_dich && c.id !== idOf(l))
    lienKet.push({ ma: l.ma, ten: clause?.ten ?? null, ref: l.ref, tieuDe: clause?.tieuDe ?? null, loai: l.loai, dich: l.dich,
      nhan: (a ?? b)?.label ?? '', truoc, sau, dichMoi: moved?.dich ?? null })
  }
  lienKet.sort((x, y) => cmp(x.ma, y.ma) || cmp(x.ref, y.ref) || cmp(x.loai, y.loai) || cmp(x.dich, y.dich))
  const linked = new Set(mine.map(idOf))
  const added = new Set([...diff.luat.flatMap((t) => t.dong.filter((d) => d.trangThai === 'them').map((d) => d.sau!.id)),
    ...diff.buoc.filter((s) => s.trangThai === 'them').map((s) => `buoc:${(after[0] ?? before[0]).quyTrinh}:${s.id}`)])
  const chuaCoDieu = after.filter((c) => added.has(c.id) && !linked.has(c.id)).map((c) => ({ loai: c.loai, dich: c.dich, nhan: c.label }))
    .sort((x, y) => cmp(x.loai, y.loai) || cmp(x.dich, y.dich))
  return { lienKet, chuaCoDieu }
}
