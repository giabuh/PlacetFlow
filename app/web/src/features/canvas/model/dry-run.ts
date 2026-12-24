// SPDX-License-Identifier: Apache-2.0
// The scenarios of a process run together on the server: for "Chạy thử", and for the last look before a process is put into use.
import type { CanvasTryBatchResponse, CanvasTryResponse } from '../../../../../server/canvas/types.ts'
import { t } from '../../../core/terms.ts'
import { PORT_LABEL, titleOf } from './blocks.ts'
import { generateScenarios } from './scenarios.ts'
import { answerAgainst, answeredEdges, matchOf, tryBody, tryInputs } from './try-state.ts'
import type { CanvasCatalog, CanvasGraph, Scenario, TryInputs } from './types.ts'

export type AskBatch = (body: unknown) => Promise<CanvasTryBatchResponse>
export type ScenarioStatus = { tone: string; text: string; tip?: string; ok?: boolean }
export type DryRun = { rows: { name: string; tone: string; text: string; tip: string }[]; left: number } // left: cases that need values typed by hand

const BATCH = 12
export function nodeName(graph: CanvasGraph, id: string | null | undefined): string {
  const n = graph.nodes.find((x) => x.id === id)
  return n ? (n.name?.trim() ? n.name : titleOf(n.kind)) : ''
}
export function edgeText(graph: CanvasGraph, id: string | undefined): string {
  const e = graph.edges.find((x) => x.id === id)
  if (!e) return 'không đi tiếp'
  const from = graph.nodes.find((n) => n.id === e.source)
  const port = e.label || (from ? PORT_LABEL(from)[e.port] : '') || ''
  return `${nodeName(graph, e.source)}${port ? ` → ${port}` : ''} → ${nodeName(graph, e.target)}`
}
export function statusOfRun(graph: CanvasGraph, sc: Scenario, answer: CanvasTryResponse): ScenarioStatus {
  const { ok, at } = matchOf(sc.expected, answer)
  const stopped = answer.outcome === 'stopped'
  // The way was the one drawn, but the end is not what the person answered.
  const against = ok ? answerAgainst(graph, sc.state.choices, answer) : null
  if (against) {
    const [said, end] = against.answer === 'duyet' ? ['Duyệt', 'bị từ chối'] : ['Từ chối', 'được duyệt']
    return { ok: false, tone: against.answer === 'duyet' ? 'wait' : 'bad', text: `${said} nhưng ${end}`, tip: `Đã bấm “${said}” ở “${nodeName(graph, against.step)}” nhưng ${t('hoSo')} kết thúc là ${end}` }
  }
  if (ok) return { ok, tone: 'good', text: stopped ? `Khớp · dừng ở ${nodeName(graph, answer.stoppedAt?.node)}` : 'Khớp' }
  if (stopped) return { ok, tone: 'wait', text: `Dừng: ${answer.stoppedAt?.message ?? ''}` }
  const tip = at >= 0 ? `Bước ${at + 1}: mong đợi ${edgeText(graph, sc.expected?.edges?.[at])}, thực tế ${edgeText(graph, answeredEdges(answer)[at])}` : 'Kết thúc ở khối khác với dự đoán'
  return { ok, tone: 'bad', text: 'Lệch', tip }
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
      const seen = statusOfRun(graph, s, a)
      if (seen.ok) return { name: s.name, tip: '', ...(a.outcome === 'approved' ? { tone: 'good', text: 'Được duyệt' } : a.outcome === 'rejected' ? { tone: 'neutral', text: 'Bị từ chối' }
        : { tone: 'wait', text: `Dừng ở “${nodeName(graph, a.stoppedAt?.node)}”` }) }
      return { name: s.name, tone: seen.tone, text: seen.text, tip: seen.tip ?? '' }
    }),
  }
}
