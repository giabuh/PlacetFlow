// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the write block's panel offers: sources with columns, a source's columns, the form fields a value can come from.
import { columnsIn } from './lookup-columns.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'

export const writableSources = (catalog) => catalog.sources.filter((s) => Object.keys(s.cot ?? {}).length).map((s) => ({ value: s.view, label: s.nhan }))
export const columnChoices = (catalog, view) => columnsIn(catalog.sources.find((s) => s.view === view)).map((c) => ({ value: c.id, label: c.nhan }))
// The fields the requester and staff steps fill in; a file is no value a department's row can hold.
export const fieldChoices = (graph) => graph.nodes.filter((n) => n.kind === 'start' || n.kind === 'staff').flatMap((n) => n.props.fields)
  .filter((f) => f.type !== 'file').map((f) => ({ value: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD }))
