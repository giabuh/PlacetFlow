// SPDX-License-Identifier: Apache-2.0
// What locking an account means for the units the person approves for: known from the list of units before anything is asked, and
// completed by the answer of POST /users/:id/enabled when there is something to warn of (409 DANG_DUYET).
import type { UnitSummary, UserEnabledConflictResponse } from '../../../../server/org/types.ts'

export type LockWarningInfo = {
  units: UserEnabledConflictResponse['units']
  openTasks?: number | null // undefined: not asked yet, null: could not be counted
  more?: boolean
}

type ConflictErrorLike = {
  status?: number
  body?: (Partial<UserEnabledConflictResponse> & Record<string, unknown>) | Record<string, unknown> | null
} | null | undefined

export const dangDuyet = (e: ConflictErrorLike): LockWarningInfo | null => (e?.status === 409 && e.body?.code === 'DANG_DUYET' ? { units: (e.body as Partial<UserEnabledConflictResponse>).units ?? [], openTasks: (e.body as Partial<UserEnabledConflictResponse>).openTasks ?? null, more: !!(e.body as Partial<UserEnabledConflictResponse>).openTasksMore } : null)

export const approvesFor = (id: string, units: UnitSummary[]): LockWarningInfo['units'] => units.filter((u) => u.approvers.some((a) => a.id === id)).map((u) => ({ id: u.ma, name: u.ten }))
// Who else can still approve for a unit.
export const othersOf = (id: string, unit: string, units: UnitSummary[]): string[] => (units.find((u) => u.ma === unit)?.approvers ?? []).filter((a) => a.id !== id && a.enabled).map((a) => a.name)

// What to tell the admin before locking. others: the names that remain for a unit; without any, nobody sees what is sent there.
export function lockWarning({ units, openTasks, more = false }: LockWarningInfo, name: string, { unitWord = 'đơn vị', approverWord = 'người duyệt', requestWord = 'đề nghị', others = () => [] }: { unitWord?: string; approverWord?: string; requestWord?: string; others?: (unit: string) => string[] } = {}): string {
  const parts: string[] = []
  if (units.length) parts.push(`là ${approverWord} của ${unitWord} ${units.map((u) => u.name).join(', ')}`)
  if (openTasks === null) parts.push('chưa đếm được số việc đang chờ')
  else if (openTasks !== undefined && (openTasks > 0 || !units.length)) parts.push(openTasks > 0 ? `còn ${more ? 'hơn ' : ''}${openTasks} việc đang chờ` : 'không còn việc đang chờ')
  const alone = units.filter((u) => !others(u.id).length)
  return [`${name} ${parts.join(' và ')}.`,
    openTasks && 'Khóa xong sẽ không ai thấy các việc này.',
    alone.length && `Khóa xong, ${requestWord} mới của ${units.length > 1 ? alone.map((u) => u.name).join(', ') : `${unitWord} này`} sẽ không có ai duyệt.`,
    ...units.filter((u) => !alone.includes(u)).map((u) => `${u.name} vẫn còn ${others(u.id).join(', ')} duyệt.`),
    (alone.length || openTasks) && `Hãy đổi ${approverWord} trước.`].filter(Boolean).join(' ')
}
