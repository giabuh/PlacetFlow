// SPDX-License-Identifier: Apache-2.0
// The scenarios of a process run together on the server: for "Chạy thử", and for the last look before a process is put into use.
import type { CanvasTryBatchResponse, CanvasTryResponse } from '../../../../../server/canvas/types.ts'
import { t } from '../../../core/terms.ts'
import type { Sentence } from '../../../../../server/canvas/sentences.ts'
import { titleOf } from './blocks.ts'
import { generateScenarios } from './scenarios.ts'
import { stepSentences } from './step-view.ts'
import { answerAgainst, answeredEdges, cleanWhy, matchOf, tryBody, tryInputs } from './try-state.ts'
import type { CanvasCatalog, CanvasGraph, Scenario, TryInputs } from './types.ts'

export type AskBatch = (body: unknown) => Promise<CanvasTryBatchResponse>
export type ScenarioStatus = { tone: string; text: string; tip?: string; ok?: boolean }
export type DryRun = { rows: { name: string; tone: string; text: string; tip: string }[]; left: number } // left: cases that need values typed by hand

const BATCH = 12
export function nodeName(graph: CanvasGraph, id: string | null | undefined): string {
  const n = graph.nodes.find((x) => x.id === id)
  return n ? (n.name?.trim() ? n.name : titleOf(n.kind)) : ''
}
// One way in the words of the list of steps: "Chia trường hợp (Nếu Số ngày nghỉ lớn hơn 3) → Duyệt".
export function edgeText(graph: CanvasGraph, id: string | undefined, catalog: CanvasCatalog | null = null): string {
  const e = graph.edges.find((x) => x.id === id)
  if (!e) return 'không đi tiếp'
  const when = stepSentences(graph, catalog).get(e.source)?.ways.find((w) => w.port === e.port)?.when
  return `${nodeName(graph, e.source)}${when && when !== 'Xong' ? ` (${when})` : ''} → ${nodeName(graph, e.target)}`
}
// One step of a run as "Các bước" tells it: who does it, and what they answered or which case it was. No name for the end: it says itself.
export type RunWord = { node: string; name: string; text: string; result: string; port: string | null }
export function wordOfRun(graph: CanvasGraph, said: Map<string, Sentence>, { node: id, port, why }: { node: string; port?: string | null; why?: string }): RunWord {
  const node = graph.nodes.find((n) => n.id === id), s = said.get(id), way = s?.ways.find((w) => w.port === port)?.when ?? ''
  const own = (s?.text ?? '').replace(/\.$/, ''), at = { node: id, port: port ?? null, name: nodeName(graph, id) }
  const late = port === 'timer' ? way : ''
  switch (node?.kind) {
    case 'start': return { ...at, text: '', result: late }
    case 'end': return { ...at, name: own, text: '', result: '' }
    case 'branch': return { ...at, text: late ? '' : way, result: late }
    case 'staff': case 'revise': return { ...at, text: own, result: late }
    case 'approval': case 'approvalTask': {
      const [, answer = '', more = ''] = /^(Duyệt|Từ chối|Yêu cầu bổ sung)?(?:\. )?(.*)$/s.exec(why ?? '')!
      return { ...at, text: [own !== at.name && own, more].filter(Boolean).join('. '), result: late || (way === 'Xong' ? answer : way) }
    }
    default: return { ...at, text: late ? '' : cleanWhy(why), result: late || (node?.kind === 'plugin' || node?.kind === 'issue' ? way : '') }
  }
}
// Where a case ended. ok: the way and the end are those the steps lead to.
export function statusOfRun(graph: CanvasGraph, sc: Scenario, answer: CanvasTryResponse, catalog: CanvasCatalog | null = null): ScenarioStatus {
  const { ok, at } = matchOf(sc.expected, answer)
  const stopped = answer.outcome === 'stopped'
  // The way was the one drawn, but the end is not what the person answered.
  const against = ok ? answerAgainst(graph, sc.state.choices, answer) : null
  if (against) {
    const [said, end] = against.answer === 'duyet' ? ['Duyệt', 'bị từ chối'] : ['Từ chối', 'được duyệt']
    return { ok: false, tone: against.answer === 'duyet' ? 'wait' : 'bad', text: `${said} nhưng ${end}`, tip: `Đã bấm “${said}” ở “${nodeName(graph, against.step)}” nhưng ${t('hoSo')} kết thúc là ${end}` }
  }
  if (ok) return stopped ? { ok, tone: 'wait', text: `Dừng ở “${nodeName(graph, answer.stoppedAt?.node)}”`, tip: answer.stoppedAt?.message ?? '' }
    : { ok, ...(answer.outcome === 'approved' ? { tone: 'good', text: 'Được duyệt' } : { tone: 'neutral', text: 'Bị từ chối' }) }
  if (stopped) return { ok, tone: 'wait', text: `Dừng: ${answer.stoppedAt?.message ?? ''}` }
  const tip = at >= 0 ? `Bước ${at + 1}: các bước bạn đặt là ${edgeText(graph, sc.expected?.edges?.[at], catalog)}, chạy thử lại đi ${edgeText(graph, answeredEdges(answer)[at], catalog)}` : 'Kết thúc ở nơi khác với các bước bạn đặt'
  return { ok, tone: 'bad', text: 'Khác các bước bạn đặt', tip }
}

export async function runBatch(graph: CanvasGraph, baseVersion: number | null, inputs: TryInputs, list: Scenario[], ask: AskBatch, started?: (part: Scenario[]) => void): Promise<CanvasTryBatchResponse['results']> {
  const results: CanvasTryBatchResponse['results'] = []
  for (let i = 0; i < list.length; i += BATCH) {
    const part = list.slice(i, i + BATCH)
    started?.(part)
    const runs = part.map((s) => {
      // A batch refuses an own record and typed keys outright, even as false: leave them out.
      // eslint-disable-next-line no-unused-vars
      const { graph: _, baseVersion: __, useOwnRecord, readKeys, ...run } = tryBody(graph, baseVersion, inputs, s.state) as Record<string, unknown>
      return run
    })
    results.push(...(await ask({ graph, baseVersion, runs })).results)
  }
  return results
}

// Every case with its end in plain words. Nothing is written and nobody is told.
export async function dryRun(graph: CanvasGraph, baseVersion: number | null, catalog: CanvasCatalog, ask: AskBatch): Promise<DryRun> {
  const inputs = tryInputs(graph, catalog), all = generateScenarios(graph, inputs).scenarios
  const list = all.filter((s) => !s.hand && !s.state.useOwnRecord)
  const answers = await runBatch(graph, baseVersion, inputs, list, ask)
  return {
    left: all.length - list.length,
    rows: list.map((s, i) => {
      const a = answers[i]
      if (!a || 'error' in a) return { name: s.name, tone: 'bad', text: 'Chưa chạy được', tip: a?.error.message ?? '' }
      const { tone, text, tip = '' } = statusOfRun(graph, s, a, catalog)
      return { name: s.name, tone, text, tip }
    }),
  }
}
