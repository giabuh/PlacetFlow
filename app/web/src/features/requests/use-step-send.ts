// SPDX-License-Identifier: Apache-2.0
// Sending one step: what went wrong is said beside the button, a lost answer is asked about before anybody presses again, a step that needs
// a fingerprint goes to Keycloak and back, and one that closed meanwhile is explained where the person lands.
import { inject, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import type { PasskeyStatusResponse } from '../../../../server/requests/types.ts'
import { kc } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { REFRESH, RUN } from '../../core/run.ts'
import type { CallApi } from '../workspace/live.ts'
import { caseOf, closedStep, closedText, dropAnswers, finishedHere, loseAnswers, readCase, settle } from './step-answers.ts'
import { savePending, takePending, tokenFresh, type PendingDecision, type SeenImpact } from './step-up.ts'

type TaskLike = { id: string; name: string; needsPasskey?: boolean; processKey?: string | null; processInstanceId?: string }
type Ways = {
  task: () => TaskLike
  noun: () => string
  inRecord: () => boolean // the open case around this step tells why it closed
  callApi: CallApi
  body: (seen: SeenImpact | undefined) => Record<string, unknown>
  values: () => Record<string, string>
  over: Ref<boolean> // sent, or closed: what is typed is kept no more
  seen: () => SeenImpact | undefined
  resume: (pending: PendingDecision) => void // back from Keycloak: the page takes what was decided
  sent: () => Promise<void> // received: say so and go on
  left: () => void // the step no longer waits for this person
}

export function useStepSend(ways: Ways) {
  const run = inject(RUN, null)
  const refresh = inject(REFRESH, null)
  const problem = ref('')
  // The answer to a send was lost. unknown: nobody may press again before asking. open: asked, and the step still waits.
  const unsure = ref<{ state: 'unknown' | 'open'; reason?: string } | null>(null)
  const passkeyDialog = ref(false)
  let here = true
  onBeforeUnmount(() => { here = false })
  watch(() => ways.task().id, () => { ways.over.value = false; problem.value = ''; unsure.value = null }, { flush: 'sync' })
  const same = (id: string) => here && ways.task().id === id

  const work = (label: string, fn: () => Promise<unknown> | unknown) => {
    const { id } = ways.task()
    const act = async () => {
      problem.value = ''
      try { await fn() } catch (e) {
        if (!same(id)) throw e
        problem.value = (e as Error)?.message || 'Lỗi không rõ'
      }
    }
    return run ? run(label, act) : act()
  }

  const store = () => { try { return globalThis.sessionStorage } catch { return null } }
  // The decision waits in sessionStorage while Keycloak asks for the fingerprint or the face.
  const goStepUp = () => {
    const s = store(), values = ways.values()
    const saved = s && savePending(s, { taskId: ways.task().id, sub: kc.tokenParsed?.sub, decision: values.decision, comment: values.comment, values, daXem: ways.seen() })
    if (!saved) throw new Error('Trình duyệt không lưu tạm được quyết định. Hãy bật lưu trữ của trang rồi thử lại.')
    return kc.login({ acr: { values: ['passkey'], essential: true }, redirectUri: globalThis.location.href })
  }
  const registerPasskey = () => kc.login({ action: 'webauthn-register-passwordless', redirectUri: globalThis.location.href })

  // The server says so only to somebody who could have acted on the step.
  const isWithdrawn = (e: unknown) => (e as ApiError)?.body?.code === 'CASE_WITHDRAWN'
  const isClosed = (e: unknown) => [403, 404].includes((e as ApiError)?.status) || isWithdrawn(e)
  async function leaveClosed(id: string, e: unknown) {
    ways.over.value = true
    loseAnswers(id)
    const { name } = ways.task(), word = ways.noun()
    if (isWithdrawn(e)) closedStep.value = closedText(name, 'withdrawn', null, word)
    else if (!ways.inRecord()) {
      const found = await readCase(ways.callApi, caseOf(ways.task()))
      const how = settle(id, found)
      if (!same(id)) return
      closedStep.value = closedText(name, how, found, word)
    }
    ways.left()
    await refresh?.()
  }
  // Asks whether the step still waits. Its own id cannot be completed twice, but a second press would tell a person whose first one was
  // received that it failed.
  const checkSent = () => work('Đang kiểm tra…', async () => {
    const { id } = ways.task()
    try { await ways.callApi(`/tasks/${id}`) } catch (e) {
      if (isClosed(e)) return leaveClosed(id, e)
      throw e
    }
    if (ways.task().id === id) unsure.value = { state: 'open' }
  })

  // seen: what the page showed before it left for Keycloak; it decides, not the page that came back.
  async function send(afterStepUp: boolean, seen = ways.seen()) {
    const { id, needsPasskey } = ways.task()
    unsure.value = null
    if (needsPasskey && !afterStepUp) {
      let registered: boolean
      try { registered = (await ways.callApi<PasskeyStatusResponse>('/me/passkey')).registered } catch { throw new Error('Chưa kiểm tra được vân tay hoặc khuôn mặt của bạn, hãy thử lại sau.') }
      if (!registered) { passkeyDialog.value = true; return }
      if (!tokenFresh(kc.tokenParsed)) return goStepUp()
    }
    try {
      await ways.callApi(`/tasks/${id}`, { method: 'POST', body: ways.body(seen) })
    } catch (e) {
      // A token aged out: one step-up; a second refusal after it shows the server's message.
      if ((e as ApiError).status === 401 && (e as ApiError).body?.code === 'CAN_XAC_THUC_PASSKEY' && !afterStepUp) return goStepUp()
      if (isClosed(e)) return leaveClosed(id, e)
      // The server answers 5xx also when it lost the engine halfway: the step may be done.
      if (same(id) && (isNoAnswer(e) || (e as ApiError).status >= 500)) {
        unsure.value = { state: 'unknown', reason: isNoAnswer(e) ? undefined : (e as Error).message }
        return
      }
      throw e
    }
    ways.over.value = true
    finishedHere.add(id)
    dropAnswers(id)
    await ways.sent()
  }

  // Back from Keycloak: the stored decision is sent once, only with a fresh passkey token.
  onMounted(() => {
    const s = store()
    const pending = s && takePending(s, ways.task().id, Date.now(), kc.tokenParsed?.sub)
    if (!pending || !tokenFresh(kc.tokenParsed)) return
    ways.resume(pending)
    work('Đang lưu…', () => send(true, pending.daXem ?? { tacDong: null }))
  })

  return { problem, unsure, passkeyDialog, registerPasskey, work, checkSent, submit: () => work('Đang lưu…', () => send(false)) }
}
