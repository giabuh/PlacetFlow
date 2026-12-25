// SPDX-License-Identifier: Apache-2.0
// The words around a step: what is chosen where each way leads, and what a card still asks for.
import { sentencesOf, type Sentence } from '../../../../../server/canvas/sentences.ts'
import { T, t } from '../../../core/terms.ts'
import { END_TOKEN, PORT_LABEL, titleOf } from './blocks.ts'
import { labelCtx } from './label-ctx.ts'
import { stepList, stepNumbers } from './step-list.ts'
import type { CanvasCatalog, CanvasFinding, CanvasGraph, CanvasNode } from './types.ts'

export const END_WORD = { approved: 'Kết thúc: được duyệt', rejected: 'Kết thúc: bị từ chối' } as const

// What each step says (server/canvas/sentences.ts), by step; a plugin's results by the names its maintainer gave them.
export function stepSentences(graph: CanvasGraph, catalog: CanvasCatalog | null): Map<string, Sentence> {
  const all = sentencesOf(graph, { ...labelCtx(catalog), template: (code) => catalog?.templates?.find((x) => x.code === code)?.label ?? undefined, port: (n, p) => PORT_LABEL(n)[p] })
  return new Map(all.map((s) => [s.id, s]))
}

const WHOLE = /^(Nếu|Các|Quá|Kết quả)/ // already says when
// "Khi Duyệt, chuyển tới": the name of the choice that says where a way leads.
export const wayLabel = (when: string): string => (when === 'Xong' ? 'Xong bước này, chuyển tới'
  : WHOLE.test(when) ? `${when}, chuyển tới` : `Khi ${when.startsWith('Cấp') ? when.toLowerCase() : when}, chuyển tới`)

// Every place a way of this step can lead to, as numbered on the cards; both ends are offered even before the process has them.
export function wayChoices(graph: CanvasGraph, source: string): { value: string; label: string }[] {
  const numbers = stepNumbers(stepList(graph))
  const name = (n: CanvasNode): string => n.name.trim() || titleOf(n.kind)
  const steps = graph.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end' && n.id !== source)
    .sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!).map((n) => ({ value: n.id, label: `Bước ${numbers.get(n.id)}. ${name(n)}` }))
  const ends = (['approved', 'rejected'] as const).flatMap((outcome) => {
    const found = graph.nodes.filter((n) => n.kind === 'end' && n.props.outcome === outcome)
    return found.length ? found.map((n) => ({ value: n.id, label: found.length > 1 ? `${END_WORD[outcome]} (${name(n)})` : END_WORD[outcome] })) : [{ value: END_TOKEN + outcome, label: END_WORD[outcome] }]
  })
  return [...steps, ...ends]
}

const ASKS: Record<string, (node: CanvasNode, finding: CanvasFinding) => string> = {
  'approval-group-missing': (n) => (n.kind === 'staff' ? 'Ai làm bước này?' : 'Ai duyệt bước này?'),
  // The finding says when that happens (server/canvas/flow.ts).
  'group-may-be-empty': (_, f) => (f.message.startsWith('Nếu ') ? `${T('nguoiGui')} chưa thuộc ${t('donVi')} nào thì ai nhận việc?` : `Không tìm ra ${t('nguoiDuyet')} thì ai nhận việc?`),
  'org-role-no-holder': () => 'Chưa có ai trong nhóm này nhận việc. Chọn người khác?',
  'template-missing': () => `Cấp theo mẫu ${t('vanBan')} nào?`,
  'branch-empty': () => 'Chia theo điều kiện nào?',
  'branch-value': () => 'So với giá trị nào?',
  'cell-value': () => 'So với giá trị nào?',
}
// The server answers a moment after an edit: what has been filled in since is not asked again.
export function stillAsked(f: CanvasFinding, graph: CanvasGraph): boolean {
  const n = graph.nodes.find((x) => x.id === f.node)
  switch (f.code) {
    // Every way in now asks first whether the data names somebody.
    case 'group-may-be-empty': { const into = graph.edges.filter((e) => e.target === f.node).map((e) => graph.nodes.find((x) => x.id === e.source)); return !into.length || !into.every((x) => x?.kind === 'branch' && x.props.rows.some((r) => r.when.some((c) => c.var === f.var))) }
    case 'process-name': return !graph.process.name.trim()
    case 'port-open': return !graph.edges.some((e) => e.source === f.node && e.port === f.port)
    case 'approval-group-missing': { const { groups, groupFrom } = (n?.props ?? {}) as { groups?: string[] | null; groupFrom?: string | null }; return !groups?.length && !groupFrom }
    case 'template-missing': return !graph.document?.template
    case 'branch-empty': return n?.kind === 'branch' && !n.props.rows.length
    case 'branch-value': return n?.kind === 'branch' && n.props.rows.some((r) => r.id === f.row && r.when.some((c) => c.value === ''))
    default: return true
  }
}
// What a card asks while something is missing. A process that contradicts itself is an error; everything else is a question.
export function questionOf(finding: CanvasFinding, graph: CanvasGraph, sentence: Sentence | undefined): { text: string; wrong: boolean } {
  const node = graph.nodes.find((n) => n.id === finding.node)
  if (finding.code === 'port-open' && node) {
    const when = sentence?.ways.find((w) => w.port === finding.port)?.when
    return { text: !when || when === 'Xong' ? 'Xong bước này thì chuyển đi đâu?' : `${WHOLE.test(when) ? when : `Khi ${when}`} thì chuyển đi đâu?`, wrong: false }
  }
  const ask = node && ASKS[finding.code]
  return { text: ask ? ask(node, finding) : finding.message, wrong: finding.code === 'outcome-against' }
}

// "Nếu duyệt: sang bước 3". What stands before the colon.
export const wayWhen = (when: string): string => (WHOLE.test(when) ? when : `Nếu ${when.charAt(0).toLowerCase()}${when.slice(1)}`)
// The same case named as a place for a new step: "trường hợp Số ngày nghỉ lớn hơn 3".
export const caseOf = (when: string): string => (when.startsWith('Các trường hợp') ? when.charAt(0).toLowerCase() + when.slice(1)
  : `trường hợp ${when.replace(/^Nếu /, '').replace(/^\((.*)\)$/, '$1').replace(/^(Quá|Kết quả)/, (x) => x.toLowerCase())}`)
// Where a way leads, by the numbers on the cards.
export function wayThen(graph: CanvasGraph, numbers: Map<string, number>, from: string, to: string | null): string {
  const node = graph.nodes.find((n) => n.id === to)
  if (!node) return 'chưa chọn bước tiếp theo'
  if (node.kind === 'end') return node.props.outcome === 'approved' ? 'kết thúc, được duyệt' : 'kết thúc, bị từ chối'
  const n = numbers.get(node.id)!
  return `${n <= numbers.get(from)! ? 'quay lại' : 'sang'} bước ${n}`
}
