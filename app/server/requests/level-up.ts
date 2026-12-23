// SPDX-License-Identifier: Apache-2.0
// What a case says about a review that went to the next level because its sender was the only approver (self-approval.ts writes it).
// Reserved for the platform by workflow/reserved.ts (last + capital). One entry per task; to: null while there is no next level.
export const LEVEL_VAR = 'lastLevelUp'
export type LevelUp = { task: string; step: string; at: string; to: string | null; name: string }

export const levelUps = (vars: Record<string, unknown>): LevelUp[] => { try { const l: unknown = JSON.parse(String(vars[LEVEL_VAR] || '[]')); return Array.isArray(l) ? l as LevelUp[] : [] } catch { return [] } }
export const levelUpOf = (vars: Record<string, unknown>, task: { id?: string } | null | undefined): LevelUp | undefined => (task?.id ? levelUps(vars).find((l) => l.task === task.id) : undefined)
// Who decides instead of the sender, said to the sender.
export const whoDecides = (l: LevelUp | undefined): string => (!l ? 'Người khác trong nhóm sẽ duyệt.' : l.to ? `${l.name} sẽ duyệt.`
  : `Chưa có ai khác duyệt được bước này. Hãy nhờ người quản trị hệ thống thêm một người vào ${l.name}.`)
