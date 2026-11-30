// SPDX-License-Identifier: Apache-2.0
// The mapping of an imported package's unresolved references (spec §5.9): what a person may pick for each, and the body to send.
import { t } from '../../../core/terms.ts'
import { roleChoices } from './managers.ts'
import { columnsIn } from '../forms/lookup-columns.ts'
import type { CanvasCatalog, CanvasCatalogColumn, CanvasGraph, CanvasUnresolved, CanvasUnresolvedKind } from './types.ts'

export type ImportChoice = { value: string; label: string }

// Same grammar as the server's FILE_PART (server/canvas/model.ts; web never imports server files), with its 20-character cap.
export const validKey = (v: unknown): boolean => typeof v === 'string' && v.length <= 20 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v)

// template and key carry an organization word, so they are functions: t() must not run at module top level.
export const KIND_LABEL: Record<CanvasUnresolvedKind, string | (() => string)> = {
  group: 'Vai trò', source: 'Nguồn dữ liệu', column: 'Cột dữ liệu',
  template: () => `Mẫu ${t('vanBan')}`, key: () => `Mã ${t('quyTrinh')}`, managers: 'Nhóm quản lý',
}
export const labelOfKind = (kind: CanvasUnresolvedKind): string => (typeof KIND_LABEL[kind] === 'function' ? (KIND_LABEL[kind] as () => string)() : KIND_LABEL[kind] as string)

const kindOf = (kieu: string | undefined): string => (kieu === 'number' || kieu === 'boolean' ? kieu : 'string')

export function choicesFor(entry: Pick<CanvasUnresolved, 'kind'> & Partial<Pick<CanvasUnresolved, 'value' | 'lookup'>>, graph: CanvasGraph, catalog: CanvasCatalog): ImportChoice[] {
  if (entry.kind === 'group' || entry.kind === 'managers') return roleChoices(catalog.roles ?? []).map((r) => ({ value: r.ma, label: r.ten }))
  if (entry.kind === 'source') return (catalog.sources ?? []).map((s) => ({ value: s.view, label: s.nhan! }))
  if (entry.kind === 'template') return (catalog.templates ?? []).map((x) => ({ value: x.code ?? x.ma as string, label: x.label as string ?? x.ten as string }))
  if (entry.kind !== 'column') return []
  const lookup = graph.lookups.find((l) => l.name === entry.lookup)
  const source = (catalog.sources ?? []).find((s) => s.view === lookup?.view)
  const old = `${entry.lookup}_${entry.value}`
  const tables = graph.tables.filter((tb) => tb.inputs.some((i) => i.var === old))
  const type = tables[0]?.inputs.find((i) => i.var === old)!.type
  // The server refuses a rename onto a variable the same table already has.
  const taken = (c: { id: string }): boolean => tables.some((tb) => tb.inputs.some((i) => i.var === `${entry.lookup}_${c.id}`))
  return (columnsIn(source) as (CanvasCatalogColumn & { id: string })[]).filter((c) => (!type || kindOf(c.kieu) === type) && !taken(c)).map((c) => ({ value: c.id, label: c.nhan! }))
}

export const mappingOf = (picks: Record<string, unknown>): Record<string, string> => Object.fromEntries(Object.entries(picks).filter(([, v]) => typeof v === 'string' && v !== '')) as Record<string, string>
