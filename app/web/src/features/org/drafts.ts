// SPDX-License-Identifier: Apache-2.0
// The cards of step 3: each suggested process is drawn by the AI against the groups the pack will create, checked, and
// only installed at step 4. No call here writes anything before installAll.
import { toRaw, type Ref } from 'vue'
import type { GoiDeXuatResponse, GoiInstallResponse, PackFile, SuggestedProcess } from '../../../../server/goi/types.ts'
import type { RoleRow } from '../../../../server/org/types.ts'
import type { CanvasCheckResponse, CanvasFinding, CanvasFromSpecResponse } from '../../../../server/canvas/types.ts'
import type { HandoffPayload } from '../canvas/components/types.ts'
import { createRun, handoffOf } from '../canvas/model/assistant.ts'
import { autoLayout } from '../canvas/model/layout.ts'
import { defaultManager } from '../canvas/model/managers.ts'
import { applyOps, moveOps } from '../canvas/model/ops.ts'
import type { CanvasCatalogRole, CanvasGraph, GraphOp, SuggestResponse } from '../canvas/model/types.ts'
import { holdAccounts } from './pack.ts'

export type CardStatus = 'queued' | 'drawing' | 'waiting' | 'ready' | 'errors' | 'exists' | 'failed' | 'installed' | 'install-failed'
export type PackCard = {
  proposal: SuggestedProcess; status: CardStatus; edited: boolean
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

export const cardsOf = (s: GoiDeXuatResponse): PackCard[] => s.processes.map((proposal) => ({ proposal, status: 'queued', edited: false }))

// Step 3 installs every card left in the list; leaving one out means removing it. A card that was removed keeps its place for Hoàn tác.
export type RemovedCard = { card: PackCard; index: number }
export const removeCard = (cards: Ref<PackCard[]>, card: PackCard): RemovedCard | null => {
  const index = cards.value.findIndex((c) => c === card || toRaw(c) === toRaw(card))
  if (index < 0 || card.status === 'installed') return null
  const [gone] = cards.value.splice(index, 1)
  return { card: gone, index }
}
// Puts the card back where it was (or at the end if the list shrank). Returns true when it was still drawing, so the caller re-queues it.
export const restoreCard = (cards: Ref<PackCard[]>, { card, index }: RemovedCard): boolean => {
  if (cards.value.some((c) => toRaw(c) === toRaw(card))) return false
  cards.value.splice(Math.min(index, cards.value.length), 0, card)
  const mid = ['queued', 'drawing', 'waiting'].includes(card.status)
  if (mid) card.status = 'queued'
  return mid
}
// What keeps the person from going on: the first kind of card that cannot be installed yet, and how many there are.
export type Blocker = { kind: 'drawing' | 'errors' | 'exists' | 'failed'; count: number }
const BLOCK_KIND: Partial<Record<CardStatus, Blocker['kind']>> = { queued: 'drawing', drawing: 'drawing', waiting: 'drawing', errors: 'errors', exists: 'exists', failed: 'failed' }
export const blockerOf = (cards: PackCard[]): Blocker | null => {
  for (const kind of ['errors', 'exists', 'failed', 'drawing'] as const) {
    const count = cards.filter((c) => BLOCK_KIND[c.status] === kind).length
    if (count) return { kind, count }
  }
  return null
}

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
}

// An edit from the detail pane. applyOps clones the graph, and a clone of Vue's proxy throws, so it gets the plain object.
export async function editCard(card: PackCard, ops: GraphOp[], deps: DraftDeps): Promise<void> {
  card.graph = applyOps(toRaw(card.graph!), ops)
  card.edited = true
  await checkCard(card, deps)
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
    // The AI never chooses who may send (server/builder/proposal-repair.ts). In a pack it is the organisation's own staff, so
    // everyone is the default the person sees and can narrow in Sửa before installing.
    if (Array.isArray(graph.process.starters) && !graph.process.starters.length) graph = { ...graph, process: { ...graph.process, starters: null } }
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
  // Looked up fresh each time: a card removed meanwhile is simply not found, and what it was doing lands on a card outside the list.
  for (;;) {
    if (!alive()) return
    const next = cards.value.find((c) => ['queued', 'drawing', 'waiting'].includes(c.status))
    if (!next) return
    await drawCard(next, deps)
    if (['queued', 'drawing', 'waiting'].includes(next.status)) return // not settled (e.g. put back mid-draw): the next queue picks it up
  }
}

// Step 4: the org first (unless it is in), then every card in the list checked as the deploy will see it and deployed.
export async function installAll(deps: { api: DraftDeps['api']; files: PackFile[] }, state: { result: Ref<GoiInstallResponse | null>; cards: Ref<PackCard[]> }): Promise<{ installed: number; total: number; stopped: boolean }> {
  const list = [...state.cards.value]
  const out = { installed: list.filter((c) => c.status === 'installed').length, total: list.length, stopped: false }
  if (!state.result.value?.ok) {
    state.result.value = await post<GoiInstallResponse>(deps, '/admin/goi/cai', { files: deps.files })
    holdAccounts(state.result.value.accounts) // before the processes, which take a minute: a failed run made accounts too
    if (!state.result.value.ok) return out
  }
  for (const card of list) {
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
