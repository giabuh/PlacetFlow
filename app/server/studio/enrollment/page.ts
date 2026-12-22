// SPDX-License-Identifier: Apache-2.0
import type { Ctx } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import { enc, notFound } from '../http.ts'
import { isApp, type AnyDraft } from '../kind.ts'
import type { Draft } from './application.ts'
import { pageProblem, STEP, validPayment, type TaskPage } from './manifest.ts'
import { checkName, isCheck } from './parallel.ts'

type Release<S = AnyDraft> = { source: S; definition: string }
// The page of an enrollment step. Undefined for any other application: its steps complete like those of an ordinary workflow.
export async function releasedPage(gw: Ctx['gw'], svc: string, definition: string, step: string, roles:readonly string[] = []): Promise<TaskPage | undefined> {
  const child = definition.startsWith('pfsub-')
  let query = 'definition=eq.' + enc(definition)
  if (child) {
    const def = await gw<{deploymentId:string;id:string}>(svc,'/workflow/repository/process-definitions/'+enc(definition))
    if (!def.deploymentId || def.id !== definition) throw notFound()
    query = 'deployment=eq.'+enc(def.deploymentId)
  }
  const [found] = await gw<Release[]>(svc, '/data/studio_release?select=source,definition&' + query)
  if (found?.source && isApp(found.source)) {
    if (child) throw notFound()
    return
  }
  const row = found as Release<Draft>
  if (child && (!row?.source.payment?.child || row.definition.split(':')[0] !== definition.split(':')[0].replace('pfsub-','pfapp-')))
    throw notFound()
  const payment = row?.source?.payment
  if (!child && payment?.parallel && isCheck(step)) {
    const pair = row.source.reviewers
    // A member of both groups may only act on the first branch.
    if (!pair || !roles.includes(pair[step === 'reviewOne' ? 0 : 1]) || (step === 'reviewTwo' && roles.includes(pair[0])))
      throw new HttpError(403,'Hai nhóm cần hai người xét duyệt độc lập.')
    return {step,context:'Thông tin học viên',heading:checkName(step),action:'task.complete',button:'Gửi kết quả'}
  }
  if (!child && payment?.child) throw notFound()
  if (step === 'payment' && validPayment(payment)) return { ...payment, context: 'Thông tin thu học phí' }
  const page = row?.source?.page
  if (!page || step !== STEP || pageProblem(page)) throw new HttpError(409, pageProblem(page) || 'Không mở được trang của phiên bản này.')
  return page
}

// The two reviews of one case are independent: neither the sender nor the other reviewer may decide.
export function requireIndependent(page: TaskPage, username: string, previous: Record<string, unknown>): void {
  if (!isCheck(page.step)) return
  const other = page.step === 'reviewOne' ? 'reviewTwo_by' : 'reviewOne_by'
  if (!username || previous.initiator === username || previous[other] === username)
    throw new HttpError(403,'Cần người khác xét duyệt độc lập.')
}
