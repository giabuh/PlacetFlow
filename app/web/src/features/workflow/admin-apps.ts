// SPDX-License-Identifier: Apache-2.0
// The administration list: what the engine runs joined with the viewer's own applications (GET /api/admin/studio).
import type { AdminProcessRow } from '../../../../server/workflow/types.ts'
import { studioKey } from '../../../../server/studio/workspace.ts'

export type StudioRow = { id: string; name: string | null; kind: string; active: number | null; revision: number; pages: number }
// pages: arranged by hand, null when the row is a plain process. draft: nobody can use it yet.
export type AdminRow = Omit<AdminProcessRow, 'name' | 'version' | 'deployedAt'> & {
  name?: string; version: number | null; deployedAt: string | null; pages: number | null; draft: boolean; studio?: StudioRow
}

export function adminRows(deployed: AdminProcessRow[], studio: StudioRow[]): AdminRow[] {
  const own = new Map(studio.filter((s) => s.kind === 'app').map((s) => [studioKey(s.id), s]))
  const rows = deployed.map((p): AdminRow => {
    const mine = own.get(p.key)
    own.delete(p.key)
    return { ...p, name: p.name ?? undefined, pages: p.app?.pages ?? mine?.pages ?? null, draft: mine?.active === null, ...(mine && { studio: mine }) }
  })
  return [...rows, ...[...own].map(([key, s]): AdminRow => ({ key, name: s.name || 'Ứng dụng chưa đặt tên', version: null, deployedAt: null, running: 0, managers: [], hasSpec: false, health: null, pages: s.pages, draft: true, studio: s }))]
}

export function releaseOf({ draft, studio, version }: AdminRow): string {
  if (draft) return 'Bản nháp, chưa xuất bản'
  if (!studio) return `Bản ${version}`
  return `Bản ${studio.active}` + (studio.active === studio.revision ? '' : ' · có bản nháp mới hơn')
}

// The administrator's own application opens from its draft, everything else from what is deployed.
export function canvasOf(row: AdminRow, view: 'flow' | 'app'): [name: string, params: Record<string, string>, query: Record<string, string>] {
  const query: Record<string, string> = view === 'app' ? { xem: 'giao-dien' } : {}
  return row.studio ? ['canvas', {}, { 'ung-dung': row.studio.id, ...query }] : ['canvasOpen', { key: row.key }, query]
}
