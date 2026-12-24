// SPDX-License-Identifier: Apache-2.0
import type { ComputedRef, Ref } from 'vue'
import type {
  CanvasDiagram,
  CanvasGraph,
  CanvasPoint,
  CanvasTryResponse,
  CanvasWriteProps,
  PathView,
  PathViewStep,
  ProcessSpec,
  ProposalNote,
  ProposedWrite,
} from '../model/types.ts'
import type { NhapNote } from '../../../../../server/canvas/types.ts'
import type { CardPlace } from '../model/hover-place.ts'
import type { BlockFactRow, BlockFacts as ModelBlockFacts } from '../model/block-facts.ts'

export type { BlockFactRow as BlockFactsRow }
export type BlockFacts = Omit<ModelBlockFacts, 'tile'> & { tile: FactTile }

export type IdLookup = {
  has(id: string | undefined): boolean
}

export type BoardFlowHighlight = {
  nodes: IdLookup
  edges: IdLookup
  out: IdLookup
}

export type CanvasBoardCtx = {
  detailed?: ComputedRef<boolean>
  flow: ComputedRef<BoardFlowHighlight | null>
  originals: ComputedRef<IdLookup>
  toggleGroup: (gid: string) => void
  hoverFrame: (id: string | undefined, on: boolean) => void
  connected: ComputedRef<Set<string>>
  insertEdge: (id: string | undefined, el: HTMLElement | EventTarget | null) => void
  insertPort: (source: string | undefined, port: string, el: HTMLElement | EventTarget | null) => void
  unresolved: (id: string) => void
  noteText: (id: string | undefined, text: string) => void
  noteLink: (id: string | undefined, target: string | null) => void
  noteRemove: (id: string | undefined) => void
  linkNote: (id: string | undefined) => void
  linking: Ref<string | null>
}

export type FactTone = 'ok' | 'bad' | 'warn' | 'neutral' | 'label'
export type FactTile = 'data' | 'people' | 'system' | 'start' | 'approved' | 'rejected'

export type HoverAt = CardPlace & { hidden?: boolean }

export type DocPreviewData = {
  title: string | null | undefined
  process: string
  fields: { label: string; value: string }[]
  trail: { label: string; value: string }[]
}

export type RunState = {
  index: number
  phase: string
  progress?: number
  paused: boolean
  stepMode: boolean
  done: boolean
  speed: number
}

export type RunLine = {
  name: string
  why: string
  portLabel: string
  port: string
  children?: RunLine[]
}

export type TryPlayEvent = {
  name: string
  answer: CanvasTryResponse
  view: PathView
  ok: boolean | null
}

export type TryCoverageEvent = {
  uncovered: string[]
  note: string
}

export type BoardDragPayload = {
  kind: string
  event: PointerEvent
  card: HTMLElement | null
}

export type BoardRunHandle = {
  pause: () => void
  resume: () => void
  next: () => void
  setStep: (on: boolean) => void
  setSpeed: (n: number) => void
  restart: () => void
  stop: () => void
  focusNode: (id: string) => void
  viewPath: () => void
  focusEdge: (id: string) => void
}

export type CanvasBoardExpose = {
  startRun: (steps: PathViewStep[], opts?: { step?: boolean }) => void
  run: BoardRunHandle
  pick: (kind: string) => void
  drag: (payload: BoardDragPayload) => void
  focusNode: (id: string) => Promise<void> | void
  viewCentre: () => CanvasPoint
  showPoint: (at: CanvasPoint) => void
  revealNode: (id: string) => Promise<void> | void
  focus: () => void
  fit: () => void
  start: () => void
}

export type HandoffPayload = {
  spec: ProcessSpec
  notes?: ProposalNote[] | NhapNote[]
  aiCriteria?: string[]
  ghi?: ProposedWrite[] | CanvasWriteProps[]
  aiNgoai?: boolean
}

export type ImportAnswer = {
  graph: CanvasGraph
  diagram: CanvasDiagram | null
}
