// SPDX-License-Identifier: Apache-2.0
// The cards of step 3: each suggested process is drawn by the AI against the groups the pack will create, checked, and
// only installed at step 4. No call here writes anything before installAll.
import type { Ref } from 'vue'
import type { GoiDeXuatResponse, GoiInstallResponse, PackFile, SuggestedProcess } from '../../../../server/goi/types.ts'
import type { RoleRow } from '../../../../server/org/types.ts'
import type { CanvasCheckResponse, CanvasFinding, CanvasFromSpecResponse } from '../../../../server/canvas/types.ts'
import type { HandoffPayload } from '../canvas/components/types.ts'
import { createRun, handoffOf } from '../canvas/model/assistant.ts'
import { autoLayout } from '../canvas/model/layout.ts'
import { defaultManager } from '../canvas/model/managers.ts'
import { applyOps, moveOps } from '../canvas/model/ops.ts'
import type { CanvasCatalogRole, CanvasGraph, SuggestResponse } from '../canvas/model/types.ts'

export type CardStatus = 'queued' | 'drawing' | 'waiting' | 'ready' | 'errors' | 'exists' | 'failed' | 'installed' | 'install-failed'
export type PackCard = {
  proposal: SuggestedProcess; status: CardStatus; ticked: boolean; edited: boolean
  input?: HandoffPayload; graph?: CanvasGraph; findings?: CanvasFinding[]; key?: string; message?: string
}
export type DraftDeps = {
  api: <T>(path: string, opts?: { method?: string; body?: unknown }) => Promise<T>
  pendingRoles: RoleRow[]; userRoles: string[]; catalogRoles: CanvasCatalogRole[]; wait?: (ms: number) => Promise<void>
}

const LIMITED_WAIT_MS = 30_000
const LIMITED_TRIES = 5
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const post = <T>(deps: Pick<DraftDeps, 'api'>, path: string, body: unknown): Promise<T> => deps.api<T>(path, { method: 'POST', body })
const said = (e: unknown): string => (e as Error)?.message || 'Lỗi không rõ'

export const cardsOf = (s: GoiDeXuatResponse): PackCard[] => s.processes.map((proposal) => ({ proposal, status: 'queued', ticked: false, edited: false }))
export const canTick = (c: PackCard): boolean => c.status === 'ready'

// The check against the groups the pack will create; also after the person edited the drawing.
export async function checkCard(card: PackCard, deps: DraftDeps): Promise<void> {
  if (card.status === 'installed') return
  try {
    const answer = await post<CanvasCheckResponse>(deps, '/admin/canvas/check', { graph: card.graph, baseVersion: null, pendingRoles: deps.pendingRoles })
    card.findings = answer.findings
    card.status = answer.replaces || answer.findings.some((f) => f.code === 'key-taken') ? 'exists' : answer.findings.some((f) => f.severity === 'error') ? 'errors' : 'ready'
    card.message = undefined
  } catch (e) {
    card.status = 'failed'
    card.message = said(e)
  }
  if (card.status !== 'ready') card.ticked = false
}

export async function drawCard(card: PackCard, deps: DraftDeps): Promise<void> {
  if (card.status === 'installed') return
  const wait = deps.wait ?? sleep
  card.status = 'drawing'
  card.message = undefined
  try {
    const run = createRun({ description: card.proposal.moTaVe, wait: deps.wait, send: (body) => post<SuggestResponse>(deps, '/admin/builder/suggest', { ...body, pendingRoles: deps.pendingRoles }) })
    await run.start()
    for (let tries = 0; run.state.status === 'limited' && tries < LIMITED_TRIES; tries++) {
      card.status = 'waiting'
      await wait(LIMITED_WAIT_MS)
      card.status = 'drawing'
      await run.retry()
    }
    if (run.state.status !== 'finished' || run.state.parts.includes('failed')) {
      card.status = 'failed'
      card.message = run.state.message || 'AI chưa vẽ xong'
      return
    }
    card.input = handoffOf(run)
    let graph = (await post<CanvasFromSpecResponse>(deps, '/admin/canvas/from-spec', card.input)).graph
    if (graph.layout === 'auto') graph = applyOps(graph, moveOps(autoLayout(graph)))
    if (!graph.process.managers.length) {
      const manager = defaultManager(deps.userRoles, deps.catalogRoles)
      if (manager) graph = { ...graph, process: { ...graph.process, managers: [manager] } }
    }
    card.graph = graph
  } catch (e) {
    card.status = 'failed'
    card.message = said(e)
    return
  }
  await checkCard(card, deps)
}

// One card at a time, in order: the AI is the slow, limited part. A reload resumes the undrawn ones and keeps the drawn.
export async function runQueue(cards: Ref<PackCard[]>, deps: DraftDeps, alive: () => boolean): Promise<void> {
  for (let i = 0; i < cards.value.length; i++) {
    if (!alive()) return
    if (['queued', 'drawing', 'waiting'].includes(cards.value[i].status)) await drawCard(cards.value[i], deps)
  }
}

// Step 4: the org first (unless it is in), then each ticked card checked as the deploy will see it and deployed.
export async function installAll(deps: { api: DraftDeps['api']; files: PackFile[] }, state: { result: Ref<GoiInstallResponse | null>; cards: Ref<PackCard[]> }): Promise<{ installed: number; total: number; stopped: boolean }> {
  const ticked = state.cards.value.filter((c) => c.ticked)
  const out = { installed: ticked.filter((c) => c.status === 'installed').length, total: ticked.length, stopped: false }
  if (!state.result.value?.ok) {
    state.result.value = await post<GoiInstallResponse>(deps, '/admin/goi/cai', { files: deps.files })
    if (!state.result.value.ok) return out
  }
  for (const card of ticked) {
    if (card.status === 'installed') continue
    try {
      const { findings } = await post<CanvasCheckResponse>(deps, '/admin/canvas/check', { graph: card.graph, baseVersion: null })
      const errors = findings.filter((f) => f.severity === 'error')
      if (errors.length) {
        card.findings = findings
        Object.assign(card, { status: 'install-failed', message: errors.map((f) => f.message).join(' ') })
        continue
      }
      const done = await post<{ key?: string }>(deps, '/admin/canvas/deploy', { graph: card.graph, baseVersion: null })
      Object.assign(card, { status: 'installed', key: done?.key ?? card.graph!.process.key, message: undefined })
      out.installed++
    } catch (e) {
      const status = (e as { status?: number }).status
      if (status === 429) return { ...out, stopped: true }
      Object.assign(card, { status: 'install-failed', message: status === 409 ? 'Đã có trong hệ thống' : said(e) })
    }
  }
  return out
}
