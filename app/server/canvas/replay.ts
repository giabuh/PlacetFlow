// SPDX-License-Identifier: Apache-2.0
import { isDeepStrictEqual } from 'node:util'
import { HttpError } from '../errors.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { PluginManifest } from '../plugins/types.ts'
import { resolveOperation } from '../plugins/operations.ts'
import type { CanvasGraph, CanvasTryDefault, CanvasTryRunInput, CanvasTryStep, CanvasTypedVar, TryRecording, TryTrace } from './types.ts'

type Samples = Pick<CanvasTryRunInput, 'choices' | 'staffValues' | 'timeouts' | 'issueFails' | 'pluginPorts'>
type Attempt = {
  owner: string
  graph: CanvasGraph
  version: unknown
  variables: CanvasTypedVar[]
  defaults: CanvasTryDefault[]
  samples: Samples
  manifests: PluginManifest[]
  frames: TryRecording['frames']
  path: CanvasTryStep[]
  deliveries: Map<string, 'pending' | 'sent' | 'uncertain'>
}
type Receiver = { label: string; url: string; token: string; role: string; plugin: string; version: string; operation?: string }
type Plugins = Map<string, PluginManifest>
const stale = () => new HttpError(409, 'Lần chạy đã hết hạn hoặc thiết kế vừa đổi. Hãy chạy lại kịch bản.')
const invalid = () => new HttpError(400, 'Chọn lại bước và trường hợp cần thử.')
const topic = (plugin: string, major: number) => `plugin.${plugin}.v${major}`
export const manifestsFor = (graph: CanvasGraph, plugins: Plugins) =>
  graph.nodes.flatMap(n => n.kind === 'plugin' ? [plugins.get(topic(n.props.plugin, n.props.major))!] : [])

// Only an operator can provision a test receiver. Never fall back to a worker,
// a production connection, a node setting or a browser-supplied URL.
function receiverOf(raw?: string): Receiver | undefined {
  if (!raw) return
  try {
    const c = JSON.parse(raw) as Receiver
    if (![c.label, c.url, c.token, c.role, c.plugin, c.version].every(v => typeof v === 'string' && v.trim())) return
    const url = new URL(c.url)
    if (url.username || url.password || url.search || url.hash) return
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return
    return c
  } catch { return }
}

function testTarget(receiver: Receiver | undefined, run: Attempt, index: number, roles: string[], plugins: Plugins) {
  const { frame } = run.frames[index]
  const node = run.graph.nodes.find(n => n.id === frame.node)
  if (!receiver || !roles.includes(receiver.role) || node?.kind !== 'plugin' || !frame.port || frame.port === 'timer') return
  const manifest = plugins.get(topic(node.props.plugin, node.props.major))
  const op = resolveOperation(manifest, node.props)
  if (!op || receiver.plugin !== manifest?.id || receiver.version !== manifest.version || receiver.operation !== node.props.operation) return
  // No production configuration, record IDs, initiator, raw variables or free-form payload.
  // This first adapter accepts only mapped, ordinary fields from the synthetic start form.
  const start = run.graph.nodes.find(n => n.kind === 'start')
  const inputs: Record<string, string | number> = Object.create(null)
  for (const read of op.reads) {
    const id = node.props.inputs[read.id]
    const field = start?.props.fields.find(f => f.id === id)
    const value = run.variables.find(v => v.name === id)?.value
    if (!field || field.personal || !['string', 'long', 'date', 'enum'].includes(field.type) ||
        (typeof value !== 'string' && typeof value !== 'number') || (read.type === 'long') !== (typeof value === 'number')) return
    inputs[read.id] = value
  }
  const key = frame.node + '/' + frame.visit
  return { key, inputs, summary: { label: receiver.label, status: run.deliveries.get(key),
    inputs: op.reads.map(r => ({ label: r.label, value: inputs[r.id] })) } }
}

export function simulations(config?: string) {
  const receiver = receiverOf(config)
  const attempts = new Map<string, Attempt>()
  function remember(run: Attempt, user: AuthUser, plugins: Plugins, paused: boolean): TryTrace {
    const id = crypto.randomUUID()
    if (Buffer.byteLength(JSON.stringify(run)) > 2_000_000) throw new HttpError(413, 'Dữ liệu quá lớn để phát lại. Hãy giảm dữ liệu mẫu.')
    if (attempts.size >= 32) attempts.delete(attempts.keys().next().value!)
    attempts.set(id, run)
    setTimeout(() => attempts.delete(id), 600_000).unref()
    const frames = run.frames.map(({ frame }, i) => {
      const target = testTarget(receiver, run, i, user.roles, plugins)
      return target ? { ...frame, test: target.summary } : frame
    })
    return { id, frames, paused }
  }

  function load(body: Record<string, unknown>, user: AuthUser, graph: CanvasGraph, plugins: Plugins) {
    const run = typeof body.id === 'string' && attempts.get(body.id)
    const index = body.index
    if (!run || run.owner !== (user.id || user.username) || !isDeepStrictEqual(run.graph, graph)
        || run.version !== (body.baseVersion ?? null) || !isDeepStrictEqual(run.manifests, manifestsFor(graph, plugins))) throw stale()
    if (typeof index !== 'number' || !Number.isInteger(index) || !run.frames[index]) throw invalid()
    return { run, index }
  }

  function resume(body: Record<string, unknown>, user: AuthUser, graph: CanvasGraph, plugins: Plugins) {
    const { run, index } = load(body, user, graph, plugins)
    const { mode, port } = body
    if (mode !== 'step' && mode !== 'continue') throw invalid()
    if (port !== undefined && (typeof port !== 'string' || !run.frames[index].frame.options?.some(o => o.id === port))) throw invalid()
    const recording: TryRecording = { frames: run.frames.slice(0, index), prefix: run.path.slice(0, index), one: mode === 'step', port }
    return { run, recording }
  }

  async function send(body: Record<string, unknown>, user: AuthUser, graph: CanvasGraph, plugins: Plugins) {
    const { run, index } = load(body, user, graph, plugins)
    const target = testTarget(receiver, run, index, user.roles, plugins)
    if (!receiver || !target || body.confirm !== true) throw new HttpError(403, 'Cần quyền, kết nối thử riêng và xác nhận gửi.')
    if (run.deliveries.has(target.key)) throw new HttpError(409, 'Bước này đã gửi hoặc đang chờ đối soát. Kiểm tra bên nhận trước khi thử lại.')
    run.deliveries.set(target.key, 'pending')
    const request = crypto.randomUUID()
    try {
      const response = await fetch(receiver.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { authorization: 'Bearer ' + receiver.token, 'content-type': 'application/json', 'idempotency-key': request },
        body: JSON.stringify({ mode: 'test', request, plugin: receiver.plugin, version: receiver.version,
          operation: receiver.operation, inputs: target.inputs }),
      })
      await response.body?.cancel()
      if (!response.ok) throw new Error()
      run.deliveries.set(target.key, 'sent')
      return { request, status: 'sent' }
    } catch {
      run.deliveries.set(target.key, 'uncertain')
      throw new HttpError(502, 'Chưa xác nhận được lần gửi ' + request + '. Hãy kiểm tra bên nhận trước khi thử lại.')
    }
  }
  return { remember, resume, send }
}
