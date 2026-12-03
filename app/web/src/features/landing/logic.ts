// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the landing page: no DOM, no globals.
export type LandingRun = {
  q: string
  keys: string[]
  title: string
  hash: string
  insights: [string, string, string][]
  rows: string[]
}

export type LandingChatItem = {
  q: string
  a?: string
  src?: string[]
  by?: string
  lock?: boolean | string
}

export type LandingWords = {
  label?: string
  org: string
  hopViec: string
  deNghi: string
  vanBan: string
  donVi: string
  hoSo: string
  [key: string]: string | undefined
}

export type LandingSector = {
  label: string
  org: string
  orgShort: string
  tryLine?: string
  runs: LandingRun[]
  chips: string[]
  stats: [string, string, string][]
  processes: string[]
  chat: LandingChatItem[]
  ledger: ([string, string, string, string] | [string, string, string, string, string])[]
  ledgerEdit: string
  words: LandingWords
  roles?: [string, string, string, string][]
}

export type LandingStepVisual =
  | { type: 'form'; fields: [string, string][] }
  | { type: 'lookup'; cards: [string, [string, string][]][] }
  | { type: 'table'; head: string[]; rows: string[][]; hit: number }
  | { type: 'ai'; verdict: string; note: string }
  | { type: 'gate'; yes: string; no: string; pick: string }
  | { type: 'review'; title: string; facts: [string, string][]; verdict: string; note: string }
  | { type: 'shot'; src: string; alt: string }
  | { type: 'seal' }
  | { type: 'verify' }

export type LandingStep = {
  kind: string
  icon: string
  title: string
  who: string
  short: string
  does: string
  basis: string
  visual: LandingStepVisual
}

export type LandingStepPatch = Partial<LandingStep> & {
  hit?: number
  pick?: string
}

export type LandingProcess = {
  name: string
  steps?: LandingStep[]
  from?: string
  patch?: Record<number | string, LandingStepPatch>
  replace?: [number, Partial<LandingStep>][]
}

export type LandingGraphNode = [id: string, kind: string, label: string, x: number, y: number]
export type LandingGraphEdge = [from: string, to: string, rel: string]
export type LandingNodeBox = { id?: string; x: number; y: number; w: number; h: number }
export type LandingPositionedNode = { id: string; kind: string; label: string; x: number; y: number; w: number; h: number }
export type LandingGraph = {
  nodes: LandingGraphNode[]
  edges: LandingGraphEdge[]
  trace: string[]
  impact: { from: string; label: string; nodes: string[]; text: string }
  pos?: Record<string, LandingPositionedNode>
}

export type LandingContent = {
  sectors: Record<string, LandingSector>
  processes: Record<string, LandingProcess>
  kinds: Record<string, [string, string]>
  graph: Record<string, LandingGraph>
}

export type LandingSample = {
  sectors: { dn: Partial<LandingSector>; truong: LandingSector }
  processes: Record<string, LandingProcess>
  graph: Record<string, LandingGraph>
  overlay?: Record<string, unknown>
  markup: Record<string, string>
}

export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// A bare id or a link whose path is /v/<id> (the QR on an issued paper); anything else is null.
export function docIdFrom(input: unknown): string | null {
  const text = String(input).trim()
  if (UUID.test(text)) return text
  try {
    const id = new URL(text).pathname.match(/^\/v\/([^/]+)\/?$/)?.[1]
    return id && UUID.test(id) ? id : null
  } catch { return null }
}

// Same idea as the in-app assistant (server/tro-ly/dan-duong.ts QUESTION_END): a question gets an answer, not a draft.
const QUESTION_ANY = / (bao nhieu|bao lau|vi sao|tai sao|the nao|lam sao|ra sao|ai duyet|la gi) /
const QUESTION_END = / (chua|gi|nao|khong) $/
export function isQuestion(text: string): boolean {
  const w = ` ${wordsOf(text).join(' ')} `
  return /\?\s*$/.test(text) || QUESTION_ANY.test(w) || QUESTION_END.test(w)
}

// Index of the run whose keywords the text hits most; -1 for a question or when none hit (the caller answers instead).
export function pickRun(text: string, runs: Pick<LandingRun, 'keys'>[]): number {
  if (isQuestion(text)) return -1
  const t = fold(text)
  let best = -1
  let score = 0
  runs.forEach((run, i) => {
    const s = run.keys.filter((w) => t.includes(w)).length
    if (s > score) { score = s; best = i }
  })
  return best
}

const wordsOf = (s: string): string[] => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1)

// The scripted answer sharing the most words with the question, or {} (the caller shows its fallback).
export function matchAnswer(text: string, chat: LandingChatItem[]): Partial<LandingChatItem> {
  const words = new Set(wordsOf(text))
  let best: LandingChatItem | null = null
  let score = 1
  chat.forEach((c) => {
    const s = wordsOf(c.q).filter((w) => words.has(w)).length
    if (s > score) { score = s; best = c }
  })
  return best ?? {}
}

// A process is its own steps, or a base process with some steps patched or replaced.
export function stepsOf(key: string, processes: Record<string, LandingProcess>): LandingStep[] {
  const p = processes[key]
  if (!p.from) return p.steps!
  const steps: LandingStep[] = structuredClone(stepsOf(p.from, processes))
  for (const [i, part] of Object.entries(p.patch ?? {})) {
    const { hit, pick, visual, ...rest } = part
    steps[i as unknown as number] = { ...steps[i as unknown as number], ...rest }
    if (visual) steps[i as unknown as number].visual = visual
    if (hit !== undefined) steps[i as unknown as number].visual = { ...steps[i as unknown as number].visual, hit } as LandingStepVisual
    if (pick !== undefined) steps[i as unknown as number].visual = { ...steps[i as unknown as number].visual, pick } as LandingStepVisual
  }
  for (const [i, part] of p.replace ?? []) steps[i] = { ...(steps[i] ?? {}), ...part } as LandingStep
  return steps
}

export const sizeOf = (label: string): { w: number; h: number } => ({ w: Math.max(124, label.length * 7.6 + 30), h: 52 })

// Cubic curves like the canvas: horizontal tangents; an edge along one column bows out when a node sits in between.
// The label sits on the stretch no node box covers; an edge with too little of it shows its relation only in the panel.
export function curveOf(A: LandingNodeBox, B: LandingNodeBox, all: LandingNodeBox[]): { d: string; label: { mx: number; my: number } | null } {
  let c1: [number, number] = [A.x, A.y]
  let c2: [number, number] = [B.x, B.y]
  if (Math.abs(A.x - B.x) < 10) {
    const lo = Math.min(A.y, B.y)
    const hi = Math.max(A.y, B.y)
    const blocked = all.some((n) => n !== A && n !== B && Math.abs(n.x - A.x) < 10 && n.y > lo && n.y < hi)
    const off = A.x < 300 ? -110 : 125
    if (blocked) { c1 = [A.x + off, A.y]; c2 = [B.x + off, B.y] }
  } else {
    const dx = (B.x - A.x) / 2
    c1 = [A.x + dx, A.y]; c2 = [B.x - dx, B.y]
  }
  const at = (t: number): [number, number] => [0, 1].map((k) => (1 - t) ** 3 * [A.x, A.y][k] + 3 * (1 - t) ** 2 * t * c1[k] + 3 * (1 - t) * t * t * c2[k] + t ** 3 * [B.x, B.y][k]) as [number, number]
  const covered = ([x, y]: [number, number]) => all.some((n) => Math.abs(x - n.x) <= n.w / 2 + 4 && Math.abs(y - n.y) <= n.h / 2 + 4)
  const free: number[] = []
  for (let t = 0; t <= 1.0001; t += 0.02) if (!covered(at(t))) free.push(t)
  let label: { mx: number; my: number } | null = null
  if (free.length) {
    const [x0, y0] = at(free[0])
    const [x1, y1] = at(free[free.length - 1])
    if (Math.hypot(x1 - x0, y1 - y0) > 70) { const [mx, my] = at(free[Math.floor(free.length / 2)]); label = { mx, my } }
  }
  return { d: `M${A.x},${A.y} C${c1} ${c2} ${B.x},${B.y}`, label }
}

// Mutates `target` by `patch` key by key; arrays take their index as a key. Used for the sample's overlay on the bundled content.
export function deepMerge<T extends Record<string, unknown>>(target: T, patch: Record<string, unknown>): T {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && target[k] && typeof target[k] === 'object') deepMerge(target[k] as Record<string, unknown>, v as Record<string, unknown>)
    else (target as Record<string, unknown>)[k] = v
  }
  return target
}

// Bundled content plus what a demo deployment adds: accounts, the second sector and its processes and graph.
export function withSample(base: LandingContent, mau: LandingSample): LandingContent {
  const all = structuredClone(base)
  deepMerge(all, mau.overlay ?? {})
  Object.assign(all.sectors.dn, mau.sectors.dn)
  all.sectors.truong = mau.sectors.truong
  Object.assign(all.processes, mau.processes)
  Object.assign(all.graph, mau.graph)
  return all
}

// Without demo accounts a question that needs a login has nothing to offer.
export function enterpriseOnly(base: LandingContent): LandingContent {
  const all = structuredClone(base)
  all.sectors.dn.chat = all.sectors.dn.chat.filter((c) => !c.lock)
  return all
}
