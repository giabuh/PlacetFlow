// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The answer of POST /users/:id/enabled when the person still approves for a unit or has open tasks (409 DANG_DUYET).

export const dangDuyet = (e) => (e?.status === 409 && e.body?.code === 'DANG_DUYET' ? { units: e.body.units ?? [], openTasks: e.body.openTasks ?? null, more: !!e.body.openTasksMore } : null)

// What to tell the admin before locking; openTasks null means the count failed.
export function lockWarning({ units, openTasks, more = false }, username, unitWord = 'đơn vị', approverWord = 'người duyệt') {
  const parts = []
  if (units.length) parts.push(`là ${approverWord} của ${unitWord} ${units.map((u) => u.name).join(', ')}`)
  parts.push(openTasks === null ? 'chưa đếm được số việc đang chờ' : openTasks > 0 ? `còn ${more ? 'hơn ' : ''}${openTasks} việc đang chờ` : 'không còn việc đang chờ')
  return `${username} ${parts.join(' và ')}. Khóa xong sẽ không ai thấy các việc này. Hãy đổi ${approverWord} ở trang ${unitWord} trước, hoặc bấm Vẫn khóa nếu đã sắp xếp xong.`
}
