<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One open step. A review: what to look at first (ReviewPoints), the case, beside it what to check it against, and the decision as buttons
     at the bottom (DecisionBar). A staff step: what to fill in, then the case. The sender's supplement: the question, then their form. A
     data confirmation: its proposal, then the same buttons. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useId, watch, type PropType } from 'vue'
import type { TaskImpactResponse } from '../../../../server/ekg/types.ts'
import type { UploadFileResponse } from '../../../../server/requests/types.ts'
import { isDestination } from '../../../../server/studio/presentation.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { money } from '../../core/format.ts'
import { REFRESH } from '../../core/run.ts'
import { config, t, T } from '../../core/terms.ts'
import { ruleVerdict } from '../../ui/status.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import { textarea } from '../../ui/classes.ts'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import LienThongPanel from '../ekg/LienThongPanel.vue'
import { agreeing, decisionValues, isLienThong } from '../ekg/lien-thong.ts'
import { dien } from '../tro-ly/lam-giup.ts'
import { datTrang, roiTrang, type PageContextRef } from '../tro-ly/ngu-canh.ts'
import { wireValues } from './amount.ts'
import { nounOf, useApplications } from './applications.ts'
import CaseEvidence from './CaseEvidence.vue'
import CaseFacts from './CaseFacts.vue'
import { choicesOf, decisionField, missingPick, pageFields, saidDone, type Choice } from './decision.ts'
import DecisionBar from './DecisionBar.vue'
import { sayDone, type Done } from './done.ts'
import Fields from './Fields.vue'
import { useFormSubmit } from './form-submit.ts'
import { reminded, senderName } from './inbox.ts'
import ReviewPoints from './ReviewPoints.vue'
import { reviewOf } from './review-points.ts'
import SendNotice from './SendNotice.vue'
import { givenValues } from './step-answers.ts'
import StepNotes from './StepNotes.vue'
import { caseTitleOf, type TaskDetailView } from './task-view.ts'
import { useCaseData } from './use-case-data.ts'
import { useStepAnswers } from './use-step-answers.ts'
import { useStepSend } from './use-step-send.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  task: { type: Object as PropType<TaskDetailView>, required: true },
  busy: String,
  presentation: String, // 'panel' or 'dialog': inside an application, which has its own frame
  impact: Object as PropType<TaskImpactResponse | null>,
  callApi: { type: Function as PropType<CallApi>, default: api },
  // The page puts the facts of the case after its form (features/workspace).
  factsLast: Boolean,
  // Open inside the sender's own request (RequestTrack.vue): the page around it says what was asked, of which request, and what came of it.
  inRequest: Boolean,
  // The name the case has in the list; a confirmation has it only there. Not a part of the task: what is kept of a step that closed must
  // not name a case the person may no longer see.
  listed: String,
  // The case this step belongs to, when it is open around it.
  record: Object as PropType<{ id: string; title: string }>,
})
const emit = defineEmits(['back', 'done', 'values'])
const refresh = inject(REFRESH, null)
const apps = useApplications()
// What this case is called: the subject of its application, else the organization's own word.
const noun = computed(() => nounOf(apps.value.get(props.task.processKey ?? ''), t('hoSo')))

// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => !!decisionField(props.task.form))
const mode = computed(() => props.task.mode ?? (isReview.value ? 'review' : 'supplement'))
const isStaff = computed(() => mode.value === 'staff')
const isSupplement = computed(() => !isReview.value && !isStaff.value)
const confirmation = computed(() => isLienThong(props.task))
const inline = computed(() => !!props.presentation)

const { proposal, proposalError, proposalLoading, impact, impactError, impactLoading, similar, registers, daXem } = useCaseData({ task: () => props.task, mode: () => mode.value, given: () => props.impact, callApi: props.callApi })
// The answer that agrees to a value says who corrects it: the process has one name for every way.
const agree = computed(() => agreeing(proposal.value))
const form = computed(() => (agree.value ? props.task.form.map((f) => (f.id === 'decision' ? { ...f, enumValues: f.enumValues?.map((v) => (v.id === agree.value!.id ? { ...v, name: agree.value!.fix.press } : v)) } : f)) : props.task.form))
const rule = computed(() => ruleVerdict(props.task.rule))
const review = computed(() => reviewOf({ rule: rule.value, impact: impact.value, ai: props.task.ai, changes: props.task.changes, reply: props.task.revisions?.at(-1)?.reply, revisedAt: props.task.revisions?.at(-1)?.at, approvedAt: props.task.approvedAt, escalation: props.task.escalation, issueError: props.task.issueError, empty: props.task.empty, model: config.value.ai }))

const caseTitle = computed(() => caseTitleOf(props.task, props.record ?? (props.listed ? { title: props.listed } : undefined)))
const facts = computed(() => [caseTitle.value, props.task.amount ? money(props.task.amount) : '', props.task.initiator ? senderName(props.task) : ''].filter(Boolean).join(' · '))

const over = ref(false)
const { values, texts, chosen, assistant, reply, resumed, addAgain, all } = useStepAnswers({ task: () => props.task, record: () => props.record, over: () => over.value, changed: (now) => emit('values', now) })
const filled = computed(() => !!assistant.value && chosen.value === assistant.value.decision)
const bar = ref<InstanceType<typeof DecisionBar> | null>(null)

// The bar gets the texts with the next update; it opens a sheet on what is there.
const show = async (decision: string) => { await nextTick(); bar.value?.show(decision) }

const { problem, unsure, passkeyDialog, registerPasskey, work, checkSent, submit } = useStepSend({
  task: () => props.task, noun: () => noun.value, inRecord: () => !!props.record, callApi: props.callApi, values: () => all.value, seen: daXem, over,
  body: (seen) => ({ ...(seen && { daXem: seen }), ...(isSupplement.value && reply.value.trim() && { reply: reply.value.trim() }), values: decisionValues(wireValues(props.task.form, all.value), confirmation.value), ...(filled.value && { troLy: assistant.value!.troLy }) }),
  resume: (pending) => {
    // Only this task's writable fields, as short strings; the decision and comment are the ones the person clicked.
    const writable = new Set(props.task.form.filter((f) => f.writable).map((f) => f.id)), page = new Set(pageFields(props.task.form).map((f) => f.id))
    const kept = Object.entries({ ...pending.values, comment: pending.comment }).filter((x): x is [string, string] => writable.has(x[0]) && x[0] !== 'decision' && typeof x[1] === 'string' && x[1].length <= 2000)
    values.value = { ...values.value, ...Object.fromEntries(kept.filter(([id]) => page.has(id))) }
    if (typeof pending.decision !== 'string' || !choicesOf(props.task.form).some((c) => c.id === pending.decision)) return
    texts.value = { ...texts.value, [pending.decision]: Object.fromEntries(kept.filter(([id]) => !page.has(id))) }
    chosen.value = pending.decision // sent in this same moment, before its sheet opens
    show(pending.decision)
  },
  sent: async () => {
    const choice = choicesOf(form.value).find((c) => c.id === chosen.value), p = proposal.value as { buoc?: string; laChu?: boolean; apNgay?: boolean; phieu?: { id: number; view: string; lyDo?: { loai?: string } } } | null
    const said: Done = isReview.value && choice
      ? { ...saidDone(choice, caseTitle.value), ...(choice.id === agree.value?.id && { text: `${agree.value.fix.said.title}: “${caseTitle.value}”`, detail: agree.value.fix.said.message }), ...(['applyOwn', 'applyFile'].includes(p?.buoc ?? '') && { detail: 'Yêu cầu tự đóng khi thấy giá trị mới trong dữ liệu của phòng.' }), ...(choice.id === 'duyet' && { approved: props.task.processInstanceId }), ...(choice.id === 'ap-dung' && p?.phieu?.lyDo?.loai === 'ho-so' && p.laChu && !p.apNgay && { applyNow: { view: p.phieu.view, ticket: p.phieu.id } }) }
      : { text: isSupplement.value ? `Đã gửi bổ sung “${caseTitle.value}”` : `Đã hoàn thành “${props.task.name}”`, detail: isSupplement.value || caseTitle.value === props.task.name ? '' : caseTitle.value }
    // A successful write can unmount the step during the refresh: the page it leads to is opened while it still stands.
    const destination = props.task.page?.afterSubmit
    if (isDestination(destination)) {
      tell(said)
      emit('done', destination)
    }
    await refresh?.()
    if (isDestination(destination)) return
    tell(said)
    emit('done')
  },
  left: () => emit('back', true),
})
// The page of a request says it itself.
function tell(said: Done) { if (!props.inRequest) sayDone(said) }
const blocked = computed(() => unsure.value?.state === 'unknown')
const cannotSend = computed(() => !!props.busy || blocked.value)

// Two presses can arrive before the shared busy state is drawn.
let sending = false
async function decide() {
  if (sending || cannotSend.value) return
  sending = true
  try { await submit() } finally { sending = false }
}
// A supplement sent as it was gives the reviewer the same case again: asked once before.
const unchanged = ref(false), notice = ref<HTMLElement | null>(null)
const sameAsBefore = () => { const wire = (of: Record<string, unknown>) => Object.values(wireValues(props.task.form.filter((f) => f.writable), of)).map(String).join('\n'); return wire(values.value) === wire(givenValues(props.task)) }
let agreed = false
const { fields, submit: send } = useFormSubmit(() => cannotSend.value || props.task.ownRequest, () => {
  const asked = agreed
  agreed = false
  unchanged.value = isSupplement.value && !asked && !reply.value.trim() && sameAsBefore()
  return unchanged.value ? nextTick(() => notice.value?.scrollIntoView?.({ block: 'center' })) : decide()
})
watch([values, reply], () => { unchanged.value = false }, { deep: true })
const sendUnchanged = () => { agreed = true; send() }

// What the page itself still asks for before a decision can be taken.
const pickError = ref('')
function ready(choice: Choice): boolean {
  pickError.value = missingPick(choice, proposal.value, values.value)
  return (!pageForm.value.length || !!fields.value?.validate()) && !pickError.value
}
watch(() => [values.value.ungVien, values.value.giaTriDung], () => { pickError.value = '' })

// The assistant's card filled this decision (TheLamGiup.vue): its sheet opens with it, and the person sends it. A drafted text goes after
// what they wrote; drafting again replaces only the draft.
let drafted = ''
function withTyped(id: string, text: string) {
  const now = (texts.value[id]?.comment ?? '').trim()
  const own = drafted && now.endsWith(drafted) ? now.slice(0, -drafted.length).trim() : now
  drafted = text.trim()
  texts.value = { ...texts.value, [id]: { ...texts.value[id], comment: own && own !== drafted ? own + '\n' + text : text } }
}
function take() {
  const d = dien.value
  if (!d || d.taskId !== props.task.id || !isReview.value) return
  dien.value = null
  assistant.value = { decision: d.decision, troLy: d.troLy }
  withTyped(d.decision, d.comment)
  show(d.decision)
}
onMounted(take)
watch([() => props.task.id, dien], take, { flush: 'post' })
const draft = () => work('Đang soạn câu hỏi…', async () => {
  const { id } = props.task, before = JSON.stringify(texts.value)
  const { comment } = await props.callApi<{ comment: string }>(`/tasks/${id}/clarification`, { method: 'POST', body: {} })
  if (props.task.id !== id) return
  if (JSON.stringify(texts.value) !== before) throw new Error('Bạn vừa sửa nội dung. Hãy bấm soạn lại nếu vẫn cần câu hỏi gợi ý.')
  withTyped(chosen.value, comment)
})

// The assistant answers about this case while it is open: review and staff steps only.
const pageCtx = computed<PageContextRef | null>(() => (!isSupplement.value && !confirmation.value ? { loai: 'ho-so', id: props.task.id, ten: caseTitle.value } : null))
watch(pageCtx, (now, before) => { if (before) roiTrang(before); if (now) datTrang(now) }, { immediate: true })
onBeforeUnmount(() => { if (pageCtx.value) roiTrang(pageCtx.value) })

const wideLayout = typeof matchMedia === 'function' ? matchMedia('(min-width: 760px)') : null
const wideForm = ref(wideLayout?.matches ?? true)
const resizeLayout = () => { wideForm.value = wideLayout?.matches ?? true }
onMounted(() => wideLayout?.addEventListener('change', resizeLayout))
onBeforeUnmount(() => wideLayout?.removeEventListener('change', resizeLayout))
const pageForm = computed(() => {
  const { page, form } = props.task
  const order: readonly string[] | undefined = (!wideForm.value && page?.mobileOrder) || page?.order
  const shown = isReview.value ? pageFields(form) : form
  return order ? [...shown].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : shown
})
const upload = (event: Event, id: string) => work('Đang tải tệp…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0], task = props.task.id
  target.value = ''
  if (!file) return
  const { key } = await props.callApi<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  if (props.task.id === task) values.value = { ...values.value, [id]: key }
})

// The bar with the buttons stands outside the form (UiActionBar), so its submit button names the form.
const formId = useId()
const hasFacts = computed(() => !isSupplement.value && !confirmation.value && !!(props.task.details?.length || props.task.empty?.length || props.task.staffData?.length || props.task.page?.layout))
// Whoever decides reads the request right after what is grave about it; the lighter points follow it.
const split = computed(() => hasFacts.value && isReview.value)
// In an application its page says what comes first; elsewhere whoever fills something in starts with that.
const formFirst = computed(() => props.factsLast || (isStaff.value && !props.record))
// Beside an open case stand its steps, so what to check against follows in the same column there.
const wide = computed(() => hasAside.value && !inline.value && !props.record)
const hasAside = computed(() => !isSupplement.value && !confirmation.value && !!(props.task.linked?.length || registers.value || impact.value || similar.value || props.task.revisions?.length || props.task.lastComment))
const question = computed(() => (isSupplement.value && props.task.lastComment ? String(props.task.lastComment) : ''))
</script>

<template>
  <form :id="formId" class="flex flex-col gap-4" novalidate @submit.prevent="isReview ? undefined : send()">
    <UiAlert v-if="task.reminder" id="nhac-viec" tone="wait">{{ reminded(task.reminder) }}. Việc này đã quá hạn.</UiAlert>
    <UiAlert v-if="question && !inRequest" tone="wait">
      <p class="font-semibold text-amber">Yêu cầu bổ sung</p>
      <p class="mt-0.5 whitespace-pre-line wrap-anywhere">{{ question }}</p>
    </UiAlert>

    <div class="flex flex-col gap-4" :class="wide && 'lg:grid lg:grid-cols-3 lg:items-start'">
      <div class="flex min-w-0 flex-col gap-4" :class="wide && 'lg:col-span-2'">
        <LienThongPanel v-if="confirmation" v-model:choice="values.ungVien" v-model:pick="values.giaTriDung" :proposal="proposal" :error="proposalError" :loading="proposalLoading" :missing="pickError" />
        <ReviewPoints v-else-if="!isSupplement" :class="isStaff && 'order-last'" :part="split ? 'first' : undefined" :review="review" :loading="impactLoading" :error="impactError" />

        <CaseFacts v-if="hasFacts" :class="formFirst && 'order-last'" :task="task.id" :title="task.page?.context || (isStaff ? `Nội dung ${noun}` : `Nội dung ${t('deNghi')}`)" :details="task.details ?? []" :empty="task.empty" :changes="task.changes" :staff-data="task.staffData" :layout="task.page?.layout" :call-api="props.callApi" />
        <ReviewPoints v-if="split" part="later" :review="review" />

        <UiPanel v-if="pageForm.length" :data-palette="task.page?.layout?.palette" :title="isSupplement ? 'Nội dung cần bổ sung' : task.page?.heading || 'Bạn cần điền'">
          <div class="flex flex-col gap-4">
            <UiAlert v-if="resumed && !task.ownRequest" id="dien-do"><p>Đây là nội dung bạn đã điền dở ở bước này.{{ addAgain ? ` Tệp, ảnh, chữ ký và vị trí không được giữ, bạn cần thêm lại: ${addAgain}.` : '' }}</p></UiAlert>
            <p v-if="isSupplement && !task.page?.layout" class="text-small text-steel">Sửa các mục được yêu cầu. Giữ nguyên thông tin đã đúng.</p>
            <StepNotes v-if="task.page?.layout" :layout="task.page.layout" section="form" />
            <fieldset class="m-0 grid min-w-0 border-0 p-0" :disabled="task.ownRequest || undefined"
              :class="[task.page?.layout?.columns !== 1 && 'md:grid-cols-2', task.page?.layout?.density === 'compact' ? 'gap-2' : 'gap-4']"><Fields ref="fields" :key="task.id" v-model="values" :fields="pageForm" :task="task.id" :definition="task.processDefinitionId" :call-api="props.callApi" @upload="upload" /></fieldset>
            <!-- The question once more, where it is answered: after a long form nobody remembers it. -->
            <div v-if="question" id="cau-hoi" class="rounded-input bg-amber-tint px-3.5 py-2.5"><p class="text-small font-semibold text-amber">{{ T('nguoiDuyet') }} hỏi</p><p class="mt-0.5 whitespace-pre-line wrap-anywhere">{{ question }}</p></div>
            <UiField v-if="isSupplement" id="f-tra-loi" :label="`Trả lời ${t('nguoiDuyet')}`" hint="Viết đã sửa mục nào, hoặc vì sao không bổ sung được. Không bắt buộc nếu bạn đã sửa ở trên.">
              <textarea id="f-tra-loi" v-model="reply" rows="2" maxlength="2000" :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
            </UiField>
          </div>
        </UiPanel>
        <div v-if="unchanged" id="unchanged" ref="notice">
          <UiAlert tone="wait" role="alert">
            <p class="max-w-prose">Bạn chưa sửa mục nào và chưa trả lời {{ t('nguoiDuyet') }}. Vẫn gửi?</p>
            <template #action><UiButton size="sm" :disabled="!!busy" @click="sendUnchanged">Vẫn gửi</UiButton><UiButton size="sm" variant="quiet" @click="unchanged = false">Sửa tiếp</UiButton></template>
          </UiAlert>
        </div>
        <SendNotice v-if="!bar?.isOpen" :class="formFirst && 'order-last'" :problem="problem" :unsure="unsure" :busy="!!busy" @check="checkSent" />
      </div>
      <aside v-if="hasAside" id="case-aside" class="flex min-w-0 flex-col gap-4" aria-label="Để đối chiếu">
        <CaseEvidence :linked="task.linked ?? []" :registers="registers" :similar="similar" :revisions="task.revisions ?? []" :last-comment="task.lastComment" :impact="impact" :rest="review.rest" :noun="noun" :ask="presentation !== 'dialog'" />
      </aside>
    </div>
    <CaseEvidence v-if="isSupplement && !inRequest && task.revisions?.length" :linked="[]" :similar="null" :revisions="task.revisions" :impact="null" :rest="[]" :noun="noun" />

    <DecisionBar v-if="isReview" ref="bar" v-model:texts="texts" v-model:chosen="chosen" :form="form" :facts="facts" :noun="noun" :failed="rule?.tone === 'bad'" :confirmation="confirmation"
      :lead="impactLoading || impactError ? 'none' : review.lead" :gravest="confirmation ? undefined : review.gravest" :own="task.ownRequest ? `Bạn là ${t('nguoiGui')} ${noun} này nên không tự duyệt được. ${task.ownRequestNote ?? ''}` : undefined" :passkey="task.needsPasskey" :writes="confirmation ? [] : task.ghi"
      :draftable="config.ai && !confirmation" :filled="filled" :inline="inline" :busy="!!busy" :blocked="blocked" :problem="problem" :unsure="unsure" :ready="ready" @send="decide" @check="checkSent" @draft="draft" />
    <component :is="inline ? 'div' : UiActionBar" v-else v-bind="inline ? { class: 'flex justify-end border-t border-ash pt-4' } : {}">
      <template v-if="!inline && task.needsPasskey" #info>Bước này cần xác nhận bằng vân tay hoặc khuôn mặt.</template>
      <UiButton type="submit" :form="formId" variant="primary" :wrap="!!task.page" :disabled="cannotSend || task.ownRequest">{{ isStaff ? task.page?.button || 'Hoàn thành' : 'Gửi bổ sung' }}</UiButton>
    </component>

    <UiDialog :open="passkeyDialog" title="Cần xác nhận bằng vân tay hoặc khuôn mặt" confirm-label="Đăng ký ngay"
      description="Bước này cần vân tay hoặc khuôn mặt của bạn, mà thiết bị này chưa đăng ký." @close="passkeyDialog = false" @confirm="registerPasskey" />
  </form>
</template>
