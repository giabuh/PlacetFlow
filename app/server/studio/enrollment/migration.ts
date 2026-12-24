// SPDX-License-Identifier: Apache-2.0
import type { Draft } from './application.ts'
import type { MigrationPreview } from '../generic.ts'
import { audience } from './selection.ts'
import { checkName, isCheck, resultKey } from './parallel.ts'

function contract(source:Draft, step:string) {
  const groups = audience(source.graph)
  if (step === 'payment' && source.payment)
    return { name:source.payment.heading, fields:['receipt'], group:groups.accounting }
  if (step === 'placement')
    return { name:source.page.heading, fields:[...source.page.order].sort(), group:groups.placement }
  if (isCheck(step) && source.payment?.parallel)
    return { name:checkName(step), fields:[resultKey(step)], group:source.reviewers?.[step === 'reviewOne' ? 0 : 1] }
}

// Compare only validated releases of the closed enrollment schema. Never guess a replacement by label.
export function migrationPreview(before:Draft, after:Draft, tasks:string[]): MigrationPreview {
  const counts = new Map<string,number>()
  for (const step of tasks) counts.set(step,(counts.get(step) ?? 0)+1)
  const rows = [...counts].map(([step,count]) => {
    const from = contract(before,step)
    const to = contract(after,step)
    const reason = !from || !to ? 'Không có bước tương ứng'
      : before.payment?.child !== after.payment?.child ? 'Thay đổi quy trình con'
      : before.payment?.parallel !== after.payment?.parallel ? 'Thay đổi cách xét duyệt'
      : !!before.payment !== !!after.payment ? 'Thay đổi bước thu học phí'
      : !to.group || from.group !== to.group ? 'Thay đổi nhóm xử lý'
      : from.fields.join() !== to.fields.join() ? 'Thay đổi dữ liệu cần nhập'
      : null
    return { name:from?.name ?? 'Bước chưa hỗ trợ', target:to?.name, count, reason, fields:from?.fields ?? [] }
  })
  return { total:tasks.length, blocked:rows.some(r => r.reason), rows }
}
