// SPDX-License-Identifier: Apache-2.0
// What the write block's panel offers: sources with columns, a source's columns, the form fields a value can come from.
import type { CanvasCatalog, CanvasGraph, StaffNode, StartNode } from '../model/types.ts'
import { columnsIn } from './lookup-columns.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'

export type SelectChoice = { value: string; label: string }

export const writableSources = (catalog: CanvasCatalog): SelectChoice[] => catalog.sources!.filter((s) => Object.keys(s.cot ?? {}).length).map((s) => ({ value: s.view, label: s.nhan as string }))
export const columnChoices = (catalog: CanvasCatalog, view: string): SelectChoice[] => columnsIn(catalog.sources!.find((s) => s.view === view)).map((c) => ({ value: c.id, label: c.nhan as string }))
// The fields the requester and staff steps fill in; a file is no value a department's row can hold.
export const fieldChoices = (graph: CanvasGraph): SelectChoice[] => graph.nodes.filter((n): n is StartNode | StaffNode => n.kind === 'start' || n.kind === 'staff').flatMap((n) => n.props.fields)
  .filter((f) => f.type !== 'file').map((f) => ({ value: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD }))
