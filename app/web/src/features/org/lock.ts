// SPDX-License-Identifier: Apache-2.0
// The answer of POST /users/:id/enabled when the person still approves for a unit or has open tasks (409 DANG_DUYET).
import type { UserEnabledConflictResponse } from '../../../../server/org/types.ts'

export type LockWarningInfo = {
  units: UserEnabledConflictResponse['units']
  openTasks: number | null
  more?: boolean
}

type ConflictErrorLike = {
  status?: number
  body?: (Partial<UserEnabledConflictResponse> & Record<string, unknown>) | Record<string, unknown> | null
} | null | undefined

export const dangDuyet = (e: ConflictErrorLike): LockWarningInfo | null => (e?.status === 409 && e.body?.code === 'DANG_DUYET' ? { units: (e.body as Partial<UserEnabledConflictResponse>).units ?? [], openTasks: (e.body as Partial<UserEnabledConflictResponse>).openTasks ?? null, more: !!(e.body as Partial<UserEnabledConflictResponse>).openTasksMore } : null)

// What to tell the admin before locking; openTasks null means the count failed.
export function lockWarning({ units, openTasks, more = false }: LockWarningInfo, username: string, unitWord = 'đơn vị', approverWord = 'người duyệt'): string {
  const parts: string[] = []
  if (units.length) parts.push(`là ${approverWord} của ${unitWord} ${units.map((u) => u.name).join(', ')}`)
  parts.push(openTasks === null ? 'chưa đếm được số việc đang chờ' : openTasks > 0 ? `còn ${more ? 'hơn ' : ''}${openTasks} việc đang chờ` : 'không còn việc đang chờ')
  return `${username} ${parts.join(' và ')}. Khóa xong sẽ không ai thấy các việc này. Hãy đổi ${approverWord} ở trang ${unitWord} trước, hoặc bấm Vẫn khóa nếu đã sắp xếp xong.`
}
