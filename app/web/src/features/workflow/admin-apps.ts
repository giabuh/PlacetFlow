// SPDX-License-Identifier: Apache-2.0
// The administration list: what the engine runs joined with the viewer's own applications (GET /api/admin/studio).
import type { AdminProcessRow } from '../../../../server/workflow/types.ts'
import { studioKey } from '../../../../server/studio/workspace.ts'
import { isStudioKey } from '../../../../server/workflow/system.ts'
import { t, T } from '../../core/terms.ts'
import type { Tone } from '../../ui/status.ts'
import type { MenuItem } from '../../ui/UiMenu.vue'

export type StudioRow = { id: string; name: string | null; kind: string; active: number | null; revision: number; pages: number; edited: boolean; way: string | null }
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
  return [...rows, ...[...own].map(([key, s]): AdminRow => ({ key, name: s.name || `${T('quyTrinh')} chưa đặt tên`, version: null, deployedAt: null, running: 0, managers: [], way: s.way, stopped: false, hasSpec: false, health: null, pages: s.pages, draft: true, studio: s }))]
}

// One state in words, the one that most needs somebody.
export function stateOf(row: AdminRow): { tone: Tone; text: string } {
  const { draft, health, refusals, stopped } = row
  if (draft) return { tone: 'neutral', text: 'Bản nháp' }
  if (health && health.deadLetters > 0) return { tone: 'bad', text: `Có việc bị kẹt (${health.deadLetters})` }
  if (refusals?.length) return { tone: 'wait', text: 'Cần sửa trước lần cập nhật sau' }
  if (stopped) return { tone: 'neutral', text: STOPPED }
  if (health && (health.oldestReviewDays ?? 0) >= 3) return { tone: 'wait', text: `Có việc chờ ${health.oldestReviewDays} ngày` }
  return { tone: 'good', text: 'Đang dùng' }
}
const STOPPED = 'Đã ngừng nhận'
// What else is worth a word beside it.
export const factsOf = (row: AdminRow): string => [
  !row.draft && (row.running ? `${row.running} ${t('hoSo')} đang xử lý` : `Không có ${t('hoSo')} nào đang xử lý`),
  row.stopped && stateOf(row).text !== STOPPED && `Đã ngừng nhận ${t('hoSo')} mới`,
  !row.draft && row.studio?.edited && 'Có sửa đổi chưa đưa vào sử dụng',
  !row.draft && !row.health && 'Chưa đọc được tình trạng',
].filter(Boolean).join(' · ')

// Also in the menu of the editor.
export const intakeItem = (stopped: boolean): MenuItem => (stopped ? { id: 'resume', label: `Nhận ${t('hoSo')} mới trở lại` } : { id: 'stop', label: `Ngừng nhận ${t('hoSo')} mới` })
// The same right as putting a version into use: an application belongs to whoever made it.
export function actionsOf(row: AdminRow): MenuItem[] {
  const own = !!row.studio || !isStudioKey(row.key)
  return [
    { id: 'flow', label: `Sửa ${t('quyTrinh')}` },
    { id: 'app', label: 'Sửa giao diện' },
    // Beside a stuck case only the button for that one stands on the row.
    ...(row.refusals?.length && row.health?.deadLetters ? [{ id: 'fix', label: 'Xem điểm cần sửa' }] : []),
    ...(row.version !== null && row.version > 1 ? [{ id: 'impact', label: 'Xem lần thay đổi gần nhất' }] : []),
    ...(!row.draft && own ? [intakeItem(row.stopped)] : []),
    ...(row.draft && row.studio ? [{ id: 'drop', label: 'Xóa bản nháp', danger: true }] : []),
  ]
}

// The administrator's own application opens from its draft, everything else from what is deployed.
export function canvasOf(row: AdminRow, view: 'flow' | 'app'): [name: string, params: Record<string, string>, query: Record<string, string>] {
  const query: Record<string, string> = view === 'app' ? { xem: 'giao-dien' } : {}
  return row.studio ? ['canvas', {}, { 'ung-dung': row.studio.id, ...query }] : ['canvasOpen', { key: row.key }, query]
}
