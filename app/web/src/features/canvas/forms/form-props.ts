// SPDX-License-Identifier: Apache-2.0
// The props every block form takes; a form emits `ops` and nothing else.
import type { PropType } from 'vue'
import type {
  CanvasCatalog,
  CanvasCatalogColumn,
  CanvasCatalogRole,
  CanvasCatalogSource,
  CanvasCatalogTemplate,
  CanvasDataMap,
  CanvasFinding,
  CanvasGraph,
  CanvasNode,
} from '../model/types.ts'

export type UiCatalog = CanvasCatalog & { roles: CanvasCatalogRole[] }

export type FocusSuggestion = {
  value: string
  label: string
  source: string
  exact: boolean
}

export type FocusTarget = {
  kind?: string
  nodeId?: string
  section?: string
  control?: string
  lookupName?: string
  missingLookup?: boolean
  sharedCount?: number
  suggestions?: FocusSuggestion[]
  missingHint?: string
  sharedNote?: string
  fieldId?: string
  focusPart?: string
  tableKey?: string
  rowId?: string
  varName?: string
  fieldName?: string
  input?: string
  config?: string
  entryId?: string
  edgeId?: string
  port?: string
  title?: string
  detail?: string
  _seq?: number
}

export type FocusableEl = {
  focus?: () => unknown
  scrollIntoView?: (arg?: boolean | ScrollIntoViewOptions) => unknown
  $el?: HTMLElement | null
}

export type FormProps<N extends CanvasNode = CanvasNode> = {
  graph: { type: PropType<CanvasGraph>; required: true }
  node: { type: PropType<N>; required: true }
  catalog: { type: PropType<UiCatalog>; default: () => UiCatalog }
  findings: { type: PropType<CanvasFinding[]>; default: () => CanvasFinding[] }
  dataMap: { type: PropType<CanvasDataMap>; default: () => CanvasDataMap }
  userRoles: { type: PropType<string[]>; default: () => string[] }
}

export const formProps = {
  graph: { type: Object as PropType<CanvasGraph>, required: true as const },
  node: { type: Object as PropType<CanvasNode>, required: true as const },
  catalog: { type: Object as PropType<UiCatalog>, default: (): UiCatalog => ({ roles: [], sources: [] }) },
  findings: { type: Array as PropType<CanvasFinding[]>, default: (): CanvasFinding[] => [] },
  dataMap: { type: Object as PropType<CanvasDataMap>, default: (): CanvasDataMap => ({}) },
  userRoles: { type: Array as PropType<string[]>, default: (): string[] => [] },
}

export type { CanvasCatalogColumn, CanvasCatalogRole, CanvasCatalogSource, CanvasCatalogTemplate }
