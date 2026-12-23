<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One open task: a review step (decision field), a staff step (a group member fills in data, no decision) or the
     initiator's supplement step. For a review step, the suggestion of the rules ("Gợi ý theo quy tắc") sits at the top,
      then the case with the decision under it and the department data beside them, always open. -->
<script setup lang="ts">
import { ref, computed, watch, inject, h, nextTick, onMounted, onBeforeUnmount, useId, type PropType } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { HoiDapSimilarResponse, TaskImpactResponse, TaskLienThongResponse } from '../../../../server/ekg/types.ts'
import type { PasskeyStatusResponse, TaskDetailResponse, UploadFileResponse, VerdictBy } from '../../../../server/requests/types.ts'
import type { GoiYGia } from '../../../../server/tro-ly/types.ts'
import { api, kc, type ApiOptions } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { savePending, takePending, tokenFresh, type SeenImpact } from './step-up.ts'
import DeviceValue from './device/DeviceValue.vue'
import { fileUrl } from './device/capture.ts'
import UiDialog from '../../ui/UiDialog.vue'
import { textarea } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import { DEFAULT_TERMS, capitalize, config, t, T } from '../../core/terms.ts'
import { isDestination } from '../../../../server/studio/presentation.ts'
import { RUN, REFRESH } from '../../core/run.ts'
import { verdictLabel, IMPACT_LABEL, toneOf, ruleVerdict, type Tone } from '../../ui/status.ts'
import { date, dateTime, money } from '../../core/format.ts'
import StepNotes from './StepNotes.vue'
import { wireValues } from './amount.ts'
import { nounOf, useApplications } from './applications.ts'
import Fields from './Fields.vue'
import { useFormSubmit } from './form-submit.ts'
import { answersOf, caseOf, closedStep, closedText, dropAnswers, givenValues, keepAnswers, loseAnswers, readCase, settle } from './step-answers.ts'
import type { FormFieldView } from './Fields.vue'
import ImpactPanel from '../ekg/ImpactPanel.vue'
import { chuoiHeQua, chipNgoaiChuoi, fetchImpact, fetchSimilar, fetchSummary, groupFactors, lit, stale, yeuToKhac, type ChuoiMat } from '../ekg/impact.ts'
import MiniGraph from '../ekg/MiniGraph.vue'
import LienThongPanel from '../ekg/LienThongPanel.vue'
import { isLienThong, fetchProposal, decisionValues } from '../ekg/lien-thong.ts'
import GoiYTroLy from '../tro-ly/GoiYTroLy.vue'
import GiaDiem from '../tro-ly/GiaDiem.vue'
import { gon } from '../tro-ly/gon.ts'
import { datTrang, roiTrang, type PageContextRef } from '../tro-ly/ngu-canh.ts'
import { openAssistant } from '../tro-ly/ask.ts'
import { dien, type ActionCardLike } from '../tro-ly/lam-giup.ts'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton, { type ButtonVariant } from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'
import ChuoiHeQua from '../../ui/ChuoiHeQua.vue'
import UiField from '../../ui/UiField.vue'
import UiInfo from '../../ui/UiInfo.vue'
import DauAi from '../../ui/DauAi.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TaskAiOpinion = { verdict: string; review: string; by: VerdictBy; aiNgoai?: boolean }
type TaskStaffView = { step: string | null; fields: Array<{ id: string; name: string | null; value: unknown; device?: DeviceKind }> }
type TaskDetailView = Omit<TaskDetailResponse, 'form' | 'ai' | 'process' | 'initiator' | 'staffData'> & {
  form: FormFieldView[]
  ai: TaskAiOpinion | null
  process?: string
  initiator?: string
  title?: string
  impact?: TaskImpactResponse | null
  staffData?: TaskStaffView[]
}
type SimilarItemView = Omit<HoiDapSimilarResponse['items'][number], 'status' | 'amount'> & { status: string; amount: number }

const props = defineProps({
  task: { type: Object as PropType<TaskDetailView>, required: true },
  busy: String,
  presentation: String,
  initialImpact: Object as PropType<TaskImpactResponse | null>,
  impact: Object as PropType<TaskImpactResponse | null>,
  callApi: { type: Function as PropType<CallApi>, default: api },
  // The page puts the facts of the case after its form (features/workspace).
  factsLast: Boolean,
  // Open inside the sender's own request (RequestTrack.vue): the page around it says what was asked, of which request, and what came of it.
  inRequest: Boolean,
  // The case this step belongs to, when it is open around it.
  record: Object as PropType<{ id: string; title: string }>,
})
const emit = defineEmits(['back', 'done', 'values'])
const apps = useApplications()
// What this case is called: the subject of its application, else the organization's own word.
const noun = computed(() => nounOf(apps.value.get(props.task.processKey ?? ''), t('hoSo')))
const run = inject(RUN, null)
const refresh = inject(REFRESH, null)
// What went wrong is said beside the button, where the person is, and not above the page. A step left or gone has no such place.
const problem = ref('')
// A supplement sent as it was gives the reviewer the same case again: asked once before.
const unchanged = ref(false)
// The answer to a send was lost. unknown: nobody may press again before asking. open: asked, and the step still waits.
const unsure = ref<{ state: 'unknown' | 'open'; reason?: string } | null>(null)
const notice = ref<HTMLElement | null>(null)
let here = true
onBeforeUnmount(() => { here = false })
const runTask = (label: string, fn: () => Promise<unknown> | unknown) => {
  const { id } = props.task
  const work = async () => {
    problem.value = ''
    try { await fn() } catch (e) {
      if (!here || props.task.id !== id) throw e
      problem.value = (e as Error)?.message || 'Lỗi không rõ'
    }
    if (closed || (!problem.value && !unsure.value)) return
    await nextTick()
    notice.value?.scrollIntoView?.({ block: 'center' })
  }
  return run ? run(label, work) : work()
}

const taskValues = ref<Record<string, string>>({})
// The assistant's card filled this task's decision (TheLamGiup.vue): the fields take it, framed so the reviewer sees what was
// filled; it is sent only by their own Xác nhận, with the assistant's mark kept only while the decision is still the one filled.
const troLyDien = ref<{ decision: string; troLy?: ActionCardLike['troLy'] } | null>(null)
// Another task opens its own answers, as they were left (step-answers.ts). A refresh of the same one changes no value.
const resumed = ref(false)
const again = ref<string[]>([])
// The sender's answer to the reviewer, beside the fields of a supplement.
const reply = ref('')
let sent = false
let closed = false // the step no longer waits for this person
watch(() => props.task.id, (id) => {
  const kept = answersOf(id), given = givenValues(props.task)
  const fits = ([key, value]: [string, string]) => { const f = props.task.form.find((x) => x.id === key && x.writable); return !!f && (f.type !== 'enum' || !value || !!f.enumValues?.some((v) => v.id === value)) }
  sent = closed = false
  problem.value = ''
  unsure.value = null
  resumed.value = !!kept
  again.value = [...kept?.again ?? []]
  reply.value = kept?.reply ?? ''
  unchanged.value = false
  troLyDien.value = kept?.assistant ?? null
  taskValues.value = { ...given, ...Object.fromEntries(Object.entries(kept?.values ?? {}).filter(fits)) }
}, { immediate: true })
// At once, so leaving in the same moment loses nothing.
watch([taskValues, reply], ([now]) => {
  unchanged.value = false
  if (!sent && !closed) keepAnswers(props.task, now, { record: props.record?.id, title: props.record?.title, assistant: troLyDien.value ?? undefined, reply: reply.value })
}, { deep: true, immediate: true, flush: 'sync' })
const addAgain = computed(() => { const given = givenValues(props.task); return props.task.form.filter((f) => again.value.includes(f.id) && f.writable && (taskValues.value[f.id] ?? '') === given[f.id]).map((f) => f.name).join(', ') })
watch(taskValues, (now) => emit('values', { ...now }), { deep: true, immediate: true })

// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => props.task.form.some((f) => f.id === 'decision' && f.writable))
// Reviewers get the department data, the rule result and the AI opinion beside the case; the requester's supplement
// step (linked [], rule null) keeps one column.
const linked = computed(() => props.task.linked ?? [])
const verdict = computed(() => ruleVerdict(props.task.rule))
// Rules that found nothing are already told by their own card.
const opinion = computed(() => { const ai = props.task.ai; return ai && !(verdict.value && ai.by !== 'ai' && ai.verdict === 'hop-le') ? ai : null })
const mode = computed(() => props.task.mode ?? (isReview.value ? 'review' : 'supplement'))
const lastReply = computed(() => props.task.revisions?.at(-1)?.reply)
const isStaff = computed(() => mode.value === 'staff')
const isSupplement = computed(() => !isReview.value && !isStaff.value)
// A confirmation of the knowledge graph (spec 2): its proposal replaces the impact of approving.
const lienThong = computed(() => isLienThong(props.task))
const hasSummary = computed(() => isReview.value && !lienThong.value)

const proposal = ref<TaskLienThongResponse | null>(null)
const proposalError = ref('')
const proposalLoading = ref(lienThong.value)
async function loadProposal() {
  const id = props.task.id
  proposal.value = null
  proposalError.value = ''
  proposalLoading.value = lienThong.value
  if (!proposalLoading.value) return
  const found = await fetchProposal(props.callApi, { id })
  if (props.task.id !== id) return
  proposal.value = found.proposal as TaskLienThongResponse | null
  proposalError.value = found.error
  proposalLoading.value = false
}
onMounted(loadProposal)
watch(() => props.task.id, loadProposal)

// The impact of approving, first beside the case of a review or staff step. Loaded after the task itself; an answer for a
// task the reviewer has left meanwhile is dropped.
const seededImpact = (): TaskImpactResponse | null => props.impact ?? props.initialImpact ?? props.task.impact ?? null
const impact = ref<TaskImpactResponse | null>(seededImpact())
const impactError = ref('')
const impactLoading = ref(false)
const similar = ref<HoiDapSimilarResponse | null>(null)
async function loadImpact() {
  const id = props.task.id
  const seeded = seededImpact()
  if (seeded) {
    impact.value = seeded
    similar.value = null
    impactError.value = ''
    impactLoading.value = false
    return
  }
  impact.value = null
  similar.value = null
  impactError.value = ''
  impactLoading.value = !lienThong.value && (mode.value === 'review' || mode.value === 'staff')
  if (!impactLoading.value) return
  const found = await fetchImpact(props.callApi, { id, mode: mode.value, expense: props.task.expense })
  if (props.task.id !== id) return
  impact.value = found.impact as TaskImpactResponse | null
  impactError.value = found.error
  impactLoading.value = false
  if (!found.impact) return
  // The figures stand; only the sentence changes when a model has written it.
  const { dau, dangViet } = found.impact as TaskImpactResponse
  if (dangViet) fetchSummary(props.callApi, id, dau).then((summary) => { if (summary && impact.value?.dau === dau) impact.value.summary = summary })
  const near = await fetchSimilar(props.callApi, id)
  if (props.task.id === id) similar.value = near as HoiDapSimilarResponse | null
}
onMounted(loadImpact)
watch(() => [props.task.id, props.impact, props.initialImpact], loadImpact)
// What of the impact this page holds as the decision is made, for the decision log: the figures by name, or null when they were not
// here yet. Nothing for a step that has none. The server checks it against its own.
const daXem = () => (impact.value?.dau ? { tacDong: impact.value.dau } : impactLoading.value || impactError.value ? { tacDong: null } : undefined)
const showImpact = computed(() => impactLoading.value || !!impact.value || !!impactError.value)
// With a suggestion its card carries the impact; the panel is only for a step without one.
const hasAside = computed(() => (isReview.value || isStaff.value) && !!(lienThong.value || verdict.value || linked.value.length || opinion.value
  || (showImpact.value && !impact.value?.goiY)))
// The assistant answers about this case while it is open (spec trợ lý theo trang): review and staff steps only.
const pageCtx = computed<PageContextRef | null>(() => ((isReview.value || isStaff.value) && !lienThong.value
  ? { loai: 'ho-so', id: props.task.id, ten: props.task.details?.find((d) => d.id === 'title')?.value as string | undefined ?? props.task.name } : null))
watch(pageCtx, (now, before) => { if (before) roiTrang(before); if (now) datTrang(now) }, { immediate: true })
onBeforeUnmount(() => { if (pageCtx.value) roiTrang(pageCtx.value) })

// A list of outcomes or recent titles is unreadable in half a card at 390 px.
const isLong = (field: { value: unknown }) => String(field.value).length > 60

// The check of the content, by a model or without one, which its title says: a card like the others beside the case for a reviewer. Inside the case card (`inset`, the requester's
// supplement step) it is a tinted block with the same heading and badge, so there is no card in a card.
const AiOpinion = (p: { ai: TaskAiOpinion; inset?: boolean }) => {
  const read = p.ai.by === 'ai'
  const title = read ? 'Nhận xét của trợ lý AI' : 'Kiểm tra tự động'
  const badges = () => [
    h(UiBadge, { tone: toneOf('verdict', p.ai.verdict) }, () => verdictLabel(p.ai.verdict, p.ai.by)),
    ...(p.ai.aiNgoai ? [h(NhanAiNgoai)] : []),
  ]
  const body = () => [h('p', p.ai.review), h('small', { class: 'mt-2 block text-micro text-fog' }, `${read ? 'AI chỉ góp ý' : 'Kết quả chỉ để tham khảo'}. Quyết định thuộc về bạn.`)]
  if (!p.inset) return h(UiPanel, { title }, { actions: badges, default: body })
  return h('section', { class: 'rounded-card bg-paper-soft p-4', 'aria-labelledby': 'h-ai' }, [
    h('div', { class: 'mb-2 flex flex-wrap items-start justify-between gap-3' }, [
      h('h4', { id: 'h-ai', class: 'text-title font-semibold' }, title),
      h('div', { class: 'flex flex-wrap items-center gap-2' }, badges()),
    ]),
    ...body(),
  ])
}
AiOpinion.props = { ai: { type: Object as PropType<TaskAiOpinion>, required: true }, inset: Boolean }
// The bar with the buttons stands outside the form (UiActionBar), so its submit button names the form.
const formId = useId()
const sendLabel = computed(() => (isReview.value ? 'Xác nhận' : isStaff.value ? (props.task.page?.button || 'Hoàn thành') : 'Gửi bổ sung'))
const cannotSend = computed(() => !!props.busy || props.task.ownRequest || unsure.value?.state === 'unknown')
const decisionField = computed(() => props.task.form.find((f) => f.id === 'decision' && f.writable))
const canAskBack = computed(() => isReview.value && Boolean(decisionField.value?.enumValues?.some((v) => v.id === 'bo-sung')))
const approveChoice = computed(() => {
  const ids = (decisionField.value?.enumValues ?? []).map((v) => v.id)
  if (ids.includes('duyet')) return 'duyet'
  if (ids.includes('dong-y')) return 'dong-y'
  return ''
})

const detailOf = (id: string) => {
  const val = props.task.details?.find((d) => d.id === id)?.value
  return val != null && String(val).trim() && val !== '—' ? String(val).trim() : ''
}
const caseTitle = computed(() => detailOf('title') || props.task.title || props.task.name)
const showCaseTitle = computed(() => props.task.title && props.task.title !== props.task.name
  && !['panel', 'dialog'].includes(props.presentation ?? '')
  && !props.task.details?.some(d => d.value === props.task.title))
const mat = computed(() => chuoiHeQua(impact.value, caseTitle.value))
const goiYGon = computed(() => chipNgoaiChuoi(impact.value?.goiY, mat.value))
const chonMat = ref<ChuoiMat | null>(null)
const moAi = ref(false)
const moDoThi = ref(false)
const moGanGiong = ref(false)
const moKhac = ref(false)
watch(() => props.task.id, () => { chonMat.value = null; moAi.value = false; moDoThi.value = false; moGanGiong.value = false; moKhac.value = false })
// What the chain and the chips leave out, with the price strip, so no factor of the impact is lost from the page.
const khac = computed(() => yeuToKhac(impact.value, mat.value, goiYGon.value?.chips ?? []))
const nhomKhac = computed(() => groupFactors(khac.value))
const soKhac = computed(() => khac.value.length + (impact.value?.goiY?.gia ? 1 : 0))
const levelTone = (level: string | null | undefined) => (level ? toneOf('impact', level) : 'neutral')
const levelText = (level: string | null | undefined) => (level ? IMPACT_LABEL[level] : 'Chưa đủ dữ liệu')
const SIMILAR_TONE: Record<string, Tone> = { approved: 'good', rejected: 'bad', pending: 'wait', returned: 'wait', other: 'neutral' }
// Only a search by meaning is shown, as the impact panel did and the assistant's page facts expect.
const ganGiong = computed<SimilarItemView[]>(() => (similar.value?.search === 'semantic' ? similar.value.items as SimilarItemView[] ?? [] : []))
const doThiCu = computed(() => !!impact.value && (stale(impact.value.syncedAt) || impact.value.syncError))
const ghiChu = computed(() => [
  impact.value?.summary?.by === 'ai' ? 'AI viết từ các yếu tố của đồ thị; mọi con số đã được đối chiếu.' : 'Gợi ý theo quy tắc, từ các yếu tố của đồ thị.',
  'Mức tác động chỉ để tham khảo, quyết định thuộc về bạn.',
  impact.value?.syncedAt ? `Đồ thị tri thức cập nhật lúc ${dateTime(impact.value.syncedAt)}.` : 'Đồ thị tri thức chưa đồng bộ lần nào.',
])
const linkedOf = (labels: string[], preferName = '') => {
  const cards = props.task.linked ?? []
  const ordered = preferName ? [...cards.filter((c) => c.name === preferName), ...cards.filter((c) => c.name !== preferName)] : cards
  for (const card of ordered) {
    const f = card.fields?.find((x) => labels.includes(x.label!))
    if (f?.value != null && String(f.value).trim() && f.value !== '—') return String(f.value).trim()
  }
  return ''
}
function parseMoney(raw: unknown) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  const clean = raw.replace(/\./g, '').replace(',', '.').trim()
  if (!clean) return null
  const n = Number(clean)
  return Number.isFinite(n) ? n : null
}
const caseSummary = computed(() => {
  const title = detailOf('title') || (props.task.title ? String(props.task.title).trim() : '')
  const money = parseMoney(detailOf('soTien'))
  const amount = money != null ? gon(money) : ''
  const sender = linkedOf(['Họ tên', 'Họ và tên']) || (props.task.initiator ? String(props.task.initiator).trim() : '')
  const unit = linkedOf([capitalize(DEFAULT_TERMS.donVi), T('donVi')], 'dm') || detailOf('donVi')
  return [title, amount, sender, unit].filter(Boolean).join(' · ')
})

const decisionBox = ref<HTMLElement | null>(null)
const jumpToForm = () => {
  const panel = decisionBox.value
  const first = panel?.querySelector<HTMLElement>('fieldset :is(input, textarea, button):not(:disabled, [tabindex="-1"], [type="hidden"])')
  const target = first ?? panel
  target?.scrollIntoView({ block: 'center' })
  first?.focus({ preventScroll: true })
}
const scrollToDecision = () => {
  decisionBox.value?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  globalThis.document?.getElementById?.('f-decision')?.focus?.()
}

// A drafted opinion goes after what the person wrote; drafting again replaces only the drafted part.
let drafted = ''
function withTyped(text: string): string {
  const now = String(taskValues.value.comment ?? '').trim()
  const own = drafted && now.endsWith(drafted) ? now.slice(0, -drafted.length).trim() : now
  drafted = text.trim()
  return own && own !== drafted ? own + '\n' + text : text
}
watch([() => props.task.id, dien], ([id, d]) => {
  if (!d || d.taskId !== id || !isReview.value) return
  troLyDien.value = { decision: d.decision, troLy: d.troLy }
  taskValues.value = { ...taskValues.value, decision: d.decision, comment: withTyped(d.comment) }
  dien.value = null
  scrollToDecision()
}, { immediate: true })
const daTroLyDien = computed(() => Boolean(troLyDien.value && taskValues.value.decision === troLyDien.value.decision))

const clarify = () => runTask('Đang soạn câu hỏi…', async () => {
  const id = props.task.id
  const snapshot = JSON.stringify(taskValues.value)
  const { comment } = await props.callApi<{ comment: string }>(`/tasks/${id}/clarification`, { method: 'POST', body: {} })
  if (props.task.id !== id) return
  if (JSON.stringify(taskValues.value) !== snapshot) throw new Error('Bạn vừa sửa biểu mẫu. Hãy bấm soạn lại nếu vẫn cần câu hỏi gợi ý.')
  taskValues.value = { ...taskValues.value, decision: 'bo-sung', comment: withTyped(comment) }
})

// The candidates of a knowledge-graph confirmation come from its panel; the exception note matters only when approving.
const visibleFields = computed(() => props.task.form.filter((f) => !(lienThong.value && (f.id === 'ungVien' || f.id === 'giaTriDung'))
  && !(f.id === 'exceptionNote' && approveChoice.value && taskValues.value.decision !== approveChoice.value)))

const wideLayout = typeof matchMedia === 'function' ? matchMedia('(min-width: 760px)') : null
const wideForm = ref(wideLayout?.matches ?? true)
const resizeLayout = () => { wideForm.value = wideLayout?.matches ?? true }
onMounted(() => wideLayout?.addEventListener('change', resizeLayout))
onBeforeUnmount(() => wideLayout?.removeEventListener('change', resizeLayout))

// A refusal or a call for a supplement goes to the sender with its reason (the server asks for it too).
const needsReason = computed(() => isReview.value && ['tu-choi', 'bo-sung'].includes(taskValues.value.decision ?? ''))
const formShown = computed(() => {
  const page = props.task.page
  const order: readonly string[] | undefined = (!wideForm.value && page?.mobileOrder) || page?.order
  const fields = visibleFields.value.map((f) => (needsReason.value && f.id === 'comment' ? { ...f, required: true, hint: `${T('nguoiGui')} sẽ đọc lý do này.` } : f))
  return order ? fields.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : fields
})
const pickApprove = () => {
  if (approveChoice.value) taskValues.value = { ...taskValues.value, decision: approveChoice.value }
  scrollToDecision()
}

// With a model the question is drafted too; without one the reviewer writes it.
const pickReturn = async () => {
  if (config.value.ai) await clarify()
  else taskValues.value = { ...taskValues.value, decision: 'bo-sung' }
  scrollToDecision()
}
const returnLabel = computed(() => (config.value.ai ? 'Trả lại kèm câu hỏi đã soạn' : 'Trả lại để bổ sung'))

type GoiYButton = { key: string; label: string; act: () => void; variant: ButtonVariant }
const goiYButtons = computed((): GoiYButton[] => {
  const approve = { key: 'duyet', label: 'Duyệt', act: pickApprove }
  if (impact.value?.goiY?.nut === 'tra-lai') {
    const first = canAskBack.value
      ? { key: 'tra-lai', label: returnLabel.value, act: pickReturn }
      : { key: 'xem-quyet-dinh', label: 'Xem khung quyết định', act: scrollToDecision }
    return [
      { ...first, variant: 'primary' },
      { ...approve, variant: 'secondary' },
    ]
  }
  const list: GoiYButton[] = [{ ...approve, variant: 'primary' }]
  if (canAskBack.value) list.push({ key: 'tra-lai', label: returnLabel.value, act: pickReturn, variant: 'secondary' })
  return list
})

// The exception note goes only with an approval: one typed before another decision was chosen stays behind.
const sentValues = () => (approveChoice.value && taskValues.value.decision !== approveChoice.value
  ? Object.fromEntries(Object.entries(taskValues.value).filter(([k]) => k !== 'exceptionNote')) : taskValues.value)

// A step that needs a passkey (spec §4.4): the decision waits in sessionStorage while Keycloak asks for the fingerprint / Face ID.
const passkeyDialog = ref(false)
const store = () => { try { return globalThis.sessionStorage } catch { return null } }
const goStepUp = () => {
  const s = store()
  const saved = s && savePending(s, { taskId: props.task.id, sub: kc.tokenParsed?.sub, decision: taskValues.value.decision, comment: taskValues.value.comment, values: taskValues.value, daXem: daXem() })
  if (!saved) throw new Error('Trình duyệt không lưu tạm được quyết định. Hãy bật lưu trữ của trang rồi thử lại.')
  return kc.login({ acr: { values: ['passkey'], essential: true }, redirectUri: globalThis.location.href })
}
const registerPasskey = () => kc.login({ action: 'webauthn-register-passwordless', redirectUri: globalThis.location.href })
const post = (seen = daXem()) => props.callApi(`/tasks/${props.task.id}`, { method: 'POST', body: { ...(seen && { daXem: seen }), ...(isSupplement.value && reply.value.trim() && { reply: reply.value.trim() }), values: decisionValues(wireValues(props.task.form, sentValues()) as Record<string, string>, lienThong.value),
  ...(daTroLyDien.value && { troLy: troLyDien.value!.troLy }) } })

// The place the person lands on says why (closedStep): the open case around this step, or the inbox.
async function leaveClosed(id: string, e: unknown) {
  closed = true
  loseAnswers(id)
  if (isWithdrawn(e)) closedStep.value = closedText(props.task.name, 'withdrawn', null, noun.value)
  else if (!props.record) {
    const { name } = props.task, word = noun.value
    const found = await readCase(props.callApi, caseOf(props.task))
    const how = settle(id, found)
    if (!here || props.task.id !== id) return
    closedStep.value = closedText(name, how, found, word)
  }
  emit('back', true)
  await refresh?.()
}
// The server says so only to somebody who could have acted on the step.
const isWithdrawn = (e: unknown) => (e as ApiError)?.body?.code === 'CASE_WITHDRAWN'
const isClosed = (e: unknown) => [403, 404].includes((e as ApiError)?.status) || isWithdrawn(e)
// Asks whether the step still waits. Its own id cannot be completed twice, but a second press would tell a person whose first one
// was received that it failed.
const checkSent = () => runTask('Đang kiểm tra…', async () => {
  const { id } = props.task
  try { await props.callApi(`/tasks/${id}`) } catch (e) {
    if (isClosed(e)) return leaveClosed(id, e)
    throw e
  }
  if (props.task.id === id) unsure.value = { state: 'open' }
})

// Returns false when the page left for Keycloak or a dialog opened: the decision is sent after the way back.
// seen: what the page showed before it left for Keycloak; it decides, not the page that came back.
async function send(afterStepUp: boolean, seen?: SeenImpact) {
  const { id } = props.task
  unsure.value = null
  if (props.task.needsPasskey && !afterStepUp) {
    let registered: boolean
    try { registered = (await props.callApi<PasskeyStatusResponse>('/me/passkey')).registered } catch { throw new Error('Chưa kiểm tra được passkey, thử lại sau.') }
    if (!registered) { passkeyDialog.value = true; return false }
    if (!tokenFresh(kc.tokenParsed)) { await goStepUp(); return false }
  }
  try {
    await post(seen)
  } catch (e) {
    // A token aged out: one step-up; a second refusal after it shows the server's message.
    if ((e as ApiError).status === 401 && (e as ApiError).body?.code === 'CAN_XAC_THUC_PASSKEY' && !afterStepUp) { await goStepUp(); return false }
    if (isClosed(e)) { await leaveClosed(id, e); return false }
    // The server answers 5xx also when it lost the engine halfway: the step may be done.
    if (here && props.task.id === id && (isNoAnswer(e) || (e as ApiError).status >= 500)) {
      unsure.value = { state: 'unknown', reason: isNoAnswer(e) ? undefined : (e as Error).message }
      return false
    }
    throw e
  }
  sent = true
  dropAnswers(id)
  // A successful write can unmount the task during refresh. Dispatch once while still mounted.
  const destination = props.task.page?.afterSubmit
  if (isDestination(destination)) emit('done', destination)
  if (props.task.needsPasskey) toast({ title: 'Đã xác nhận bằng passkey' })
  await refresh?.()
  if (isStaff.value && !props.task.needsPasskey) toast({ title: `Đã hoàn thành ${props.task.name}`, message: caseTitle.value === props.task.name ? '' : caseTitle.value })
  if (isSupplement.value && !props.inRequest) toast({ title: `Đã gửi bổ sung ${noun.value} ${caseTitle.value}` })
  if (!isDestination(destination)) emit('done')
  return true
}
const sameAsBefore = () => { const wire = (values: Record<string, unknown>) => Object.values(wireValues(props.task.form.filter((f) => f.writable), values)).map(String).join('\n'); return wire(taskValues.value) === wire(givenValues(props.task)) }
let agreed = false
const { fields, submit: decide } = useFormSubmit(() => !!props.busy || !!props.task.ownRequest || unsure.value?.state === 'unknown', () => {
  const asked = agreed
  agreed = false
  if (isSupplement.value && !asked && !reply.value.trim() && sameAsBefore()) {
    unchanged.value = true
    return nextTick(() => notice.value?.scrollIntoView?.({ block: 'center' }))
  }
  unchanged.value = false
  return runTask('Đang lưu…', () => send(false))
})
function sendUnchanged() {
  agreed = true
  decide()
}

// Back from Keycloak: the stored decision is sent once, only with a fresh passkey token.
onMounted(() => {
  const s = store()
  const pending = s && takePending(s, props.task.id, Date.now(), kc.tokenParsed?.sub)
  if (!pending || !tokenFresh(kc.tokenParsed)) return
  // Only this task's writable fields, as short strings; the decision and comment are the ones the person clicked.
  const writable = new Set(props.task.form.filter((f) => f.writable).map((f) => f.id))
  const kept = Object.fromEntries(Object.entries(pending.values ?? {}).filter(([k, v]) => writable.has(k) && typeof v === 'string' && v.length <= 2000)) as Record<string, string>
  for (const k of ['decision', 'comment'] as const) if (writable.has(k) && typeof pending[k] === 'string') kept[k] = pending[k] as string
  taskValues.value = { ...taskValues.value, ...kept }
  runTask('Đang lưu…', () => send(true, pending.daXem ?? { tacDong: null }))
})

const upload = (event: Event, id: string) => runTask('Đang tải tệp…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0], task = props.task.id
  target.value = ''
  if (!file) return
  const { key } = await props.callApi<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  if (props.task.id === task) taskValues.value = { ...taskValues.value, [id]: key }
})

const { blocked, open } = useOpenFile()
// Said where every page says it: the notice beside the decision would take the person away from the file.
const download = (key: string) => {
  const work = () => open(key, key.split('/').pop()!, () => props.callApi<Blob>(fileUrl(key, props.task.id)))
  return run ? run('Đang tải…', work) : work()
}
</script>

<template>
  <form :id="formId" class="flex flex-col gap-4" novalidate @submit.prevent="decide">
    <UiAlert v-if="isSupplement && !inRequest && task.lastComment" tone="wait">
      <p class="font-semibold text-amber">Yêu cầu bổ sung</p>
      <p class="mt-0.5 wrap-anywhere">{{ task.lastComment }}</p>
    </UiAlert>

    <p v-if="hasSummary && caseSummary" class="text-title font-semibold text-charcoal wrap-anywhere">{{ caseSummary }}</p>
    <p v-else-if="showCaseTitle && !inRequest" class="text-title font-semibold text-charcoal wrap-anywhere">{{ task.title }}</p>

    <UiDisclosure v-if="impactLoading || impact?.goiY" id="goi-y-tro-ly" framed
      :open="impact?.level === 'cao' || impact?.level === 'nghiem-trong'">
      <template #summary>{{ impactLoading ? 'Đang kiểm tra tác động…' : 'Phân tích và gợi ý' }}
        <UiBadge v-if="impact?.level" class="ml-2" :tone="levelTone(impact.level)">Tác động {{ levelText(impact.level) }}</UiBadge></template>
      <GoiYTroLy :goi-y="goiYGon" :loading="impactLoading">
        <template v-if="mat.length || moAi || moDoThi || moGanGiong || moKhac || doThiCu" #hinh>
          <ChuoiHeQua v-if="mat.length" :mat="mat" @chon="chonMat = $event" />
          <div v-if="moAi && impact?.summary" id="goi-y-ai" class="flex flex-col gap-1 rounded-md bg-paper-soft p-3">
            <div class="flex flex-wrap items-center gap-1.5"><DauAi nhan="AI tóm tắt" /><NhanAiNgoai v-if="impact.summary.aiNgoai" /></div>
            <p class="wrap-anywhere">{{ impact.summary.text }}</p>
          </div>
          <div v-if="moDoThi && impact?.graph" id="goi-y-do-thi"><MiniGraph :graph="impact.graph" :lit="[...lit(chonMat ? { path: chonMat.canCu, related: chonMat.related } : null)]" /></div>
          <div v-if="moKhac && soKhac" id="goi-y-yeu-to-khac" class="flex flex-col gap-3">
            <GiaDiem v-if="(impact as TaskImpactResponse).goiY?.gia" :gia="(impact as TaskImpactResponse).goiY!.gia as GoiYGia" />
            <div v-for="g in nhomKhac" :key="g.dimension" class="flex flex-col gap-1.5">
              <h4 v-if="nhomKhac.length > 1" class="text-small font-medium">{{ g.title }}</h4>
              <ul class="flex flex-col gap-1.5">
                <li v-for="(f, k) in g.factors" :key="`${f.code}-${k}`" class="flex items-start gap-2 text-small">
                  <UiBadge class="shrink-0 whitespace-nowrap" :tone="levelTone(f.level)">{{ levelText(f.level) }}</UiBadge>
                  <span class="min-w-0 wrap-anywhere">{{ f.text }}</span>
                </li>
              </ul>
            </div>
          </div>
          <ul v-if="moGanGiong && ganGiong.length" id="goi-y-gan-giong" class="flex flex-col gap-1.5">
            <li v-for="s in ganGiong" :id="`tien-le-${s.key}`" :key="s.key" class="flex flex-wrap items-center gap-2 text-small">
              <span class="min-w-0 wrap-anywhere">{{ s.label }}</span>
              <UiBadge :tone="SIMILAR_TONE[s.status] ?? 'neutral'">{{ s.statusLabel }}</UiBadge>
              <span class="text-fog" :title="money(s.amount)">{{ gon(s.amount) }}</span>
              <span v-if="s.submittedAt" class="text-fog">{{ date(s.submittedAt) }}</span>
              <span class="text-fog">giống {{ Math.round(s.similarity * 100) }}%</span>
            </li>
          </ul>
          <p v-if="doThiCu" class="text-micro text-amber">Đồ thị tri thức có thể chưa mới{{ (impact as TaskImpactResponse).syncError ? ' (lần đồng bộ gần nhất bị lỗi)' : '' }}.</p>
        </template>
        <template v-if="impact" #nut>
          <template v-if="isReview && !task.ownRequest"><UiButton v-for="b in goiYButtons" :key="b.key" :variant="b.variant" :disabled="!!busy" @click="b.act">{{ b.label }}</UiButton></template>
          <UiButton v-if="presentation !== 'dialog'" variant="quiet" @click="openAssistant">Hỏi thêm về {{ noun }} này</UiButton>
          <UiButton v-if="impact?.summary?.by === 'ai'" id="mo-ai-tom-tat" icon="sparkles" variant="quiet" :aria-expanded="moAi" @click="moAi = !moAi">AI tóm tắt</UiButton>
          <UiButton v-if="impact?.graph" id="mo-do-thi" variant="quiet" :aria-expanded="moDoThi" @click="moDoThi = !moDoThi">{{ moDoThi ? 'Ẩn đồ thị' : 'Xem đồ thị' }}</UiButton>
          <UiButton v-if="soKhac" id="mo-yeu-to-khac" variant="quiet" :aria-expanded="moKhac" @click="moKhac = !moKhac">Yếu tố khác ({{ soKhac }})</UiButton>
          <UiButton v-if="ganGiong.length" id="mo-gan-giong" variant="quiet" :aria-expanded="moGanGiong" @click="moGanGiong = !moGanGiong">{{ ganGiong.length }} {{ noun }} gần giống</UiButton>
          <UiInfo id="goi-y-ghi-chu" :lines="ghiChu" />
        </template>
      </GoiYTroLy>
    </UiDisclosure>

    <!-- From lg: the case with the decision right under it (two thirds), the department data beside them, so
         a long right column never leaves a hole under the case. On a phone: case, department data, then the decision. -->
    <div class="flex flex-col gap-4" :class="hasAside && presentation !== 'panel' && 'lg:grid lg:grid-cols-3 lg:items-start'">
    <div class="contents" :class="hasAside && presentation !== 'panel' && 'lg:col-span-2 lg:flex lg:min-w-0 lg:flex-col lg:gap-4'">
    <div v-if="!isSupplement || task.page?.layout || task.page?.context || task.staffData?.length || (task.revisions?.length && !inRequest) || task.issueError || task.escalation || task.ruleReasons"
      id="case-details" class="flex flex-col gap-4" :class="factsLast && 'order-last'">
      <UiPanel :data-palette="task.page?.layout?.palette" :title="task.page?.context || task.name" :description="lienThong || !task.initiator ? undefined : `${T('nguoiGui')}: ${task.initiator}`">
        <template v-if="!factsLast && !isSupplement && !task.ownRequest && (!isStaff || (task.details?.length ?? 0) > 4 || task.staffData?.length || hasAside)" #actions>
          <UiButton variant="quiet" @click="jumpToForm">{{ isStaff ? 'Đến phần nhập liệu' : 'Đến quyết định' }}</UiButton>
        </template>
        <div class="flex flex-col gap-4">
          <StepNotes v-if="task.page?.layout" :layout="task.page.layout" section="context" />
          <dl v-if="isReview || isStaff" class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <div v-for="d in task.details" :key="d.id" class="min-w-0" :class="isLong(d) && 'sm:col-span-2'">
              <dt class="mb-1 text-small text-steel">{{ d.name }}</dt>
              <dd class="font-medium wrap-anywhere">
                <UiButton v-if="d.id === 'attachment'" variant="quiet" @click="download(d.value as string)">{{ (d.value as string).split('/').pop() }}</UiButton>
                <DeviceValue v-else-if="d.device" :kind="d.device" :value="String(d.value ?? '')" :task="task.id" />
                <template v-else>{{ d.value }}</template>
                <BlockedTab v-if="d.id === 'attachment' && blocked && blocked.id === d.value" :url="blocked.url" />
              </dd>
            </div>
          </dl>

          <section v-for="(entry, index) in task.staffData ?? []" :key="index" class="border-t border-ash pt-4" :aria-labelledby="`h-staff-${index}`">
            <h4 :id="`h-staff-${index}`" class="text-title font-semibold">Thông tin đã nhập ở bước “{{ entry.step }}”</h4>
            <dl class="mt-2 grid gap-2 sm:grid-cols-2">
              <div v-for="f in entry.fields" :key="f.id"><dt class="text-small text-fog">{{ f.name }}</dt><dd class="font-medium wrap-anywhere"><DeviceValue v-if="f.device" :kind="f.device" :value="String(f.value ?? '')" :task="task.id" /><template v-else>{{ f.value }}</template></dd></div>
            </dl>
          </section>

          <AiOpinion v-if="!isSupplement && opinion && !hasAside" id="ai-tham-dinh" :ai="opinion" inset />
          <UiAlert v-if="task.issueError" tone="error">Chưa cấp được {{ t('vanBan') }}: {{ task.issueError }}</UiAlert>
          <p v-if="task.escalation" class="text-amber">Tự động chuyển cấp: {{ task.escalation }}</p>
          <p v-if="task.ruleReasons && !verdict" class="text-steel">Quy tắc kiểm tra điều kiện: {{ task.ruleReasons }}</p>
          <p v-if="!isSupplement && task.lastComment" class="text-steel">Ý kiến trước: {{ task.lastComment }}</p>

          <section v-if="isReview && (task.changes?.length || lastReply)" class="rounded-card border border-amber-tint bg-amber-tint p-4" aria-labelledby="h-changes">
            <h4 id="h-changes" class="text-title font-semibold text-amber">{{ T('nguoiGui') }} đã bổ sung</h4>
            <p v-if="lastReply" class="mt-1 whitespace-pre-line wrap-anywhere">“{{ lastReply }}”</p>
            <dl v-if="task.changes?.length" class="mt-2 flex flex-col gap-2">
              <div v-for="change in task.changes" :key="change.id">
                <dt class="font-medium">{{ change.name }}</dt>
                <dd class="wrap-anywhere"><span class="text-fog">Trước: {{ change.before || '(trống)' }}</span><br />Sau: {{ change.after || '(trống)' }}</dd>
              </div>
            </dl>
          </section>
          <UiDisclosure v-if="task.revisions?.length" framed>
            <template #summary>Lịch sử bổ sung ({{ task.revisions.length }} lượt)</template>
            <article v-for="(revision, index) in task.revisions" :key="index" class="mt-3 border-t border-ash pt-3 wrap-anywhere">
              <p><b class="font-medium">Lượt {{ index + 1 }}</b><span v-if="revision.at" class="text-fog"> · {{ dateTime(revision.at) }}</span></p>
              <p v-if="revision.question || revision.comment">Yêu cầu: {{ revision.question || revision.comment }}</p>
              <p v-if="revision.reply" class="whitespace-pre-line">Trả lời: {{ revision.reply }}</p>
              <p v-for="change in revision.changes ?? []" :key="change.id">{{ change.name }}: {{ change.before || '(trống)' }} → {{ change.after || '(trống)' }}</p>
            </article>
          </UiDisclosure>
        </div>
      </UiPanel>
    </div>

    <div ref="decisionBox" :class="!factsLast && (presentation === 'panel' ? 'order-last' : 'max-lg:order-last')">
      <UiPanel :data-palette="task.page?.layout?.palette" :title="isReview ? 'Quyết định' : isStaff ? (task.page?.heading || 'Thông tin cần điền') : 'Nội dung cần bổ sung'">
        <div class="flex flex-col gap-4">
          <!-- The suggestion card already offers "Trả lại kèm câu hỏi đã soạn" (same clarify): one button, not two. -->
          <div v-if="config.ai && canAskBack && !task.ownRequest && !impactLoading && !impact?.goiY" class="flex flex-wrap items-center gap-3">
            <UiButton :disabled="!!busy" title="Trợ lý điền ý kiến và chọn “Yêu cầu bổ sung”. Bạn chỉnh lại trước khi xác nhận." @click="clarify">Soạn câu hỏi bổ sung</UiButton>
          </div>
          <UiAlert v-if="task.ownRequest" id="tu-duyet-bi-chan" tone="wait">Bạn là {{ t('nguoiGui') }} {{ noun }} này nên không tự duyệt được. Người khác trong nhóm sẽ duyệt.</UiAlert>
          <UiAlert v-if="resumed && !task.ownRequest" id="dien-do"><p>Đây là nội dung bạn đã điền dở ở bước này.{{ addAgain ? ` Tệp, ảnh, chữ ký và vị trí không được giữ, bạn cần thêm lại: ${addAgain}.` : '' }}</p></UiAlert>
          <p v-if="daTroLyDien" id="tro-ly-da-dien" class="text-small text-violet">Trợ lý đã điền theo lời anh/chị. Xem lại, sửa nếu cần, rồi tự bấm Xác nhận.</p>
          <p v-if="isSupplement && !task.page?.layout" class="text-small text-steel">Sửa các mục được yêu cầu. Giữ nguyên thông tin đã đúng.</p>
          <StepNotes v-if="task.page?.layout" :layout="task.page.layout" section="form" />
          <fieldset class="m-0 grid min-w-0 border-0 p-0" :disabled="task.ownRequest || undefined"
            :class="[task.page?.layout?.columns !== 1 && 'md:grid-cols-2', task.page?.layout?.density === 'compact' ? 'gap-2' : 'gap-4',
              daTroLyDien && 'rounded-input border-2 border-violet bg-paper-soft p-3']"><Fields ref="fields" :key="task.id" v-model="taskValues" :fields="formShown" :task="task.id" @upload="upload" /></fieldset>
          <p v-if="isReview && taskValues.decision === 'bo-sung'" class="text-steel">Nêu rõ thông tin {{ t('nguoiGui') }} cần bổ sung trong ô Ý kiến. {{ capitalize(noun) }} sẽ được trả về để {{ t('nguoiGui') }} cập nhật.</p>
          <UiAlert v-if="isReview && !lienThong && task.ghi?.length" tone="info">
            <p v-for="(w, i) in task.ghi" :key="i">Duyệt xong, {{ noun }} sẽ {{ w.thaoTac === 'sua' ? 'sửa một dòng trong' : 'thêm một dòng vào' }} dữ liệu {{ w.nguon }}{{ w.phongBan ? ` của ${w.phongBan}` : '' }}.</p>
          </UiAlert>
          <UiField v-if="isSupplement" id="f-tra-loi" :label="`Nhắn ${t('nguoiDuyet')} (nếu cần)`" hint="Ví dụ: đã sửa mục nào, hoặc vì sao không bổ sung được.">
            <textarea id="f-tra-loi" v-model="reply" rows="2" maxlength="2000" :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
          </UiField>
          <div v-if="problem || unsure || unchanged" ref="notice" class="flex flex-col gap-4">
            <UiAlert v-if="unchanged" id="unchanged" tone="wait" role="alert">
              <p class="max-w-prose">Bạn chưa sửa mục nào và chưa nhắn gì cho {{ t('nguoiDuyet') }}. Vẫn gửi?</p>
              <template #action><UiButton size="sm" :disabled="!!busy" @click="sendUnchanged">Vẫn gửi</UiButton><UiButton size="sm" variant="quiet" @click="unchanged = false; jumpToForm()">Sửa tiếp</UiButton></template>
            </UiAlert>
            <UiAlert v-if="problem" tone="error"><p class="max-w-prose wrap-anywhere">{{ problem }}</p></UiAlert>
            <UiAlert v-if="unsure" tone="wait" role="alert">
              <template v-if="unsure.state === 'unknown'">
                <p v-if="unsure.reason" class="max-w-prose wrap-anywhere">{{ unsure.reason }}</p>
                <p class="max-w-prose">Chưa rõ lần gửi vừa rồi đã được nhận chưa. Nội dung vẫn còn ở đây. Hãy kiểm tra trước khi gửi lại.</p>
                <UiButton variant="primary" class="mt-3" :disabled="!!busy" @click="checkSent">Kiểm tra lại</UiButton>
              </template>
              <p v-else class="max-w-prose">Bước này vẫn đang chờ bạn, nên lần gửi trước chưa được nhận. Bạn có thể gửi lại.</p>
            </UiAlert>
          </div>
        </div>

        <template v-if="presentation" #footer>
          <UiButton type="submit" variant="primary" class="ml-auto" :wrap="!!task.page" :disabled="cannotSend">{{ sendLabel }}</UiButton>
        </template>
      </UiPanel>
    </div>
    </div>

      <aside v-if="hasAside" id="case-aside" class="flex min-w-0 flex-col gap-4" aria-label="Dữ liệu liên thông">
        <LienThongPanel v-if="lienThong" v-model:choice="taskValues.ungVien" v-model:pick="taskValues.giaTriDung" :proposal="proposal" :error="proposalError" :loading="proposalLoading" :call-api="props.callApi" />
        <ImpactPanel v-if="showImpact && !lienThong && !impact?.goiY" :impact="impact" :error="impactError" :loading="impactLoading" :similar="similar" />
        <UiPanel v-if="verdict" id="kiem-tra-luat" title="Kiểm tra theo quy tắc">
          <template #actions><UiBadge :tone="verdict.tone">{{ verdict.label }}</UiBadge></template>
          <ul v-if="verdict.reasons.length" class="flex list-disc flex-col gap-1 pl-5">
            <li v-for="(reason, index) in verdict.reasons" :key="index">{{ reason }}</li>
          </ul>
          <p v-else-if="verdict.tone === 'good'" class="text-steel">{{ capitalize(noun) }} thỏa các điều kiện của {{ t('quyTrinh') }}.</p>
          <p v-else class="text-steel">Bước kiểm tra chưa trả về kết quả.</p>
        </UiPanel>
        <UiPanel v-for="card in linked" :id="`doi-chieu-${card.name}`" :key="card.name" :title="`${card.department} · ${card.source}`">
          <template #actions><UiBadge :tone="toneOf('lookup', card.found)">{{ card.found ? 'Đã đối chiếu' : 'Không tìm thấy' }}</UiBadge></template>
          <p v-if="!card.found" class="text-steel">Không tìm thấy dữ liệu</p>
          <p v-else-if="!card.fields?.length" class="text-steel">Có dữ liệu nhưng nguồn chưa khai báo cột nào để hiển thị.</p>
          <UiDisclosure v-else :open="impact?.level === 'cao' || impact?.level === 'nghiem-trong' || verdict?.tone === 'bad'">
            <template #summary>Xem {{ card.fields.length }} mục đối chiếu</template>
            <dl class="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
            <template v-for="(field, index) in card.fields" :key="index">
              <dt class="text-small text-fog" :class="isLong(field) && 'col-span-2'">{{ field.label }}</dt>
              <dd class="font-medium wrap-anywhere" :class="isLong(field) && 'col-span-2'">{{ field.value }}</dd>
            </template>
            </dl>
          </UiDisclosure>
        </UiPanel>
        <AiOpinion v-if="opinion" id="ai-tham-dinh" :ai="opinion" />
      </aside>
    </div>

    <UiActionBar v-if="!presentation">
      <UiButton v-if="!inRequest" @click="emit('back')">Quay lại</UiButton>
      <UiButton type="submit" :form="formId" variant="primary" :wrap="!!task.page" :disabled="cannotSend">{{ sendLabel }}</UiButton>
    </UiActionBar>

    <UiDialog :open="passkeyDialog" title="Cần xác nhận bằng vân tay / Face ID" confirm-label="Đăng ký passkey"
      description="Bước này cần xác nhận bằng vân tay / Face ID. Thiết bị của bạn chưa đăng ký passkey." @close="passkeyDialog = false" @confirm="registerPasskey" />
  </form>
</template>
