// SPDX-License-Identifier: Apache-2.0
// The mock uses the Canvas predictor and the server's field projection. No external adapter.
import type { CanvasGraph, CanvasTypedVar, TryFrame } from '../../server/canvas/types.ts'
import { inspectStep } from '../../server/canvas/inspect.ts'
import { labelsOf } from '../../server/canvas/labels.ts'
import { wordsFrom } from '../../server/org/terms.ts'
import { SOURCES } from '../../test/support/test-sources.ts'
import { tryInputs } from '../src/features/canvas/model/try-state.ts'
import { predictPath } from '../src/features/canvas/model/scenarios.ts'
import type { CanvasDecision, TryState } from '../src/features/canvas/model/types.ts'
import { catalog, pluginManifests } from './builder-fixtures.ts'
import { apiError } from '../src/core/api-error.ts'

const plugins = new Map(pluginManifests.map(p => [`plugin.${p.id}.v${p.version.split('.')[0]}`, p]))
let last: { id: string; frames: TryFrame[]; state: Partial<TryState> } | undefined
export function simulate(graph: CanvasGraph, body: Record<string, unknown>) {
  const index = Number(body.index)
  const prior = body.mode && last?.id === body.id ? last : undefined
  if (body.mode && !prior?.frames[index]) throw apiError(409, { message: 'Hãy chạy lại kịch bản.' })
  const state = JSON.parse(JSON.stringify(prior?.state ?? body)) as Partial<TryState>
  if (prior && typeof body.port === 'string') {
    const { node, visit } = prior.frames[index]
    if (graph.nodes.find(n => n.id === node)?.kind === 'plugin') {
      state.pluginPorts = { ...state.pluginPorts, [node]: body.port }
    } else {
      const choices = state.choices?.[node] ?? 'duyet'
      const list = Array.isArray(choices) ? choices : [choices]
      while (list.length < visit) list.push(list.at(-1)!)
      list[visit - 1] = body.port as CanvasDecision
      state.choices = { ...state.choices, [node]: list }
    }
  }
  const frames: TryFrame[] = []
  const label = labelsOf(graph, { sources: SOURCES, roles: catalog().roles, words: wordsFrom() })
  const prediction = predictPath(graph, state, tryInputs(graph, catalog()), (node, visit, values) => {
    const vars = new Map<string, CanvasTypedVar>()
    for (const [name, value] of values) {
      if (typeof value !== 'symbol' && value !== undefined)
        vars.set(name, { name, value, type: typeof value === 'number' ? 'long' : typeof value === 'boolean' ? 'boolean' : 'string' })
    }
    const step = inspectStep(graph, node, { plugins, variables: [...vars.values()], staffValues: state.staffValues },
      visit, vars, label)
    frames.push(step.frame)
    return () => {
      for (const [name, value] of values) {
        if (typeof value === 'symbol' || value === undefined || (vars.get(name)?.value === value && !(name === 'decision' && (node.kind === 'approval' || node.kind === 'approvalTask')))) continue
        step.record({ name, value, type: typeof value === 'number' ? 'long' : typeof value === 'boolean' ? 'boolean' : 'string' })
      }
    }
  })
  const paused = body.mode === 'step' && index + 1 < frames.length
  const path = prediction.steps.slice(0, paused ? index + 1 : undefined).map(({ node, edge, port }, i) => {
    frames[i].port = port
    return { node, edge, port, why: '' }
  })
  const end = graph.nodes.find(n => n.id === prediction.end)
  const outcome = !paused && end?.kind === 'end' ? end.props.outcome : 'stopped'
  const stoppedAt = outcome === 'stopped' ? { node: paused ? frames[index + 1].node : frames.at(-1)?.node,
    message: paused ? 'Tạm dừng sau bước đã chọn' : 'Không thể đi tiếp với dữ liệu mẫu.' } : null
  if (paused) frames.length = index + 1
  const trace = body.inspect || prior ? { id: crypto.randomUUID(), frames, paused } : undefined
  if (trace) last = { ...trace, state }
  return { path, trace, outcome, stoppedAt, defaults: [], reasons: [] }
}
