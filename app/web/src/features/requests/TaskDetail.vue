<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One open task: a review step (decision field), a staff step (a group member fills in data, no decision) or the
     initiator's supplement step. For a review step, the assistant's suggestion ("Gợi ý của trợ lý") sits at the top,
      then the case with the decision under it and the department data beside them, always open. -->
<script setup lang="ts">
import { ref, computed, watch, inject, h, onMounted, onBeforeUnmount, type PropType } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { HoiDapSimilarResponse, TaskImpactResponse, TaskLienThongResponse } from '../../../../server/ekg/types.ts'
import type { PasskeyStatusResponse, TaskDetailResponse, UploadFileResponse } from '../../../../server/requests/types.ts'
import type { GoiYGia } from '../../../../server/tro-ly/types.ts'
import { api, kc, type ApiOptions } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { savePending, takePending, tokenFresh } from './step-up.ts'
import DeviceValue from './device/DeviceValue.vue'
import { fileUrl } from './device/capture.ts'
import UiDialog from '../../ui/UiDialog.vue'
import { toast } from '../../ui/toast.ts'
import { DEFAULT_TERMS, capitalize, t, T } from '../../core/terms.ts'
import { RUN, REFRESH } from '../../core/run.ts'
import { VERDICT_LABEL, IMPACT_LABEL, toneOf, ruleVerdict, type Tone } from '../../ui/status.ts'
import { date, dateTime, money } from '../../core/format.ts'
import Fields from './Fields.vue'
import type { FormFieldView } from './Fields.vue'
import ImpactPanel from '../ekg/ImpactPanel.vue'
import { chuoiHeQua, chipNgoaiChuoi, fetchImpact, fetchSimilar, groupFactors, lit, stale, yeuToKhac, type ChuoiMat } from '../ekg/impact.ts'
import MiniGraph from '../ekg/MiniGraph.vue'
import LienThongPanel from '../ekg/LienThongPanel.vue'
import { isLienThong, fetchProposal, decisionValues } from '../ekg/lien-thong.ts'
import FacebookPreviewCard from '../truyen-thong/FacebookPreviewCard.vue'
import ViecTuVan from '../truyen-thong/ViecTuVan.vue'
import type { BaiTruyenThongRow, TruyenThongCauHinh } from '../truyen-thong/truyen-thong.ts'
import GoiYTroLy from '../tro-ly/GoiYTroLy.vue'
import GiaDiem from '../tro-ly/GiaDiem.vue'
import { gon } from '../tro-ly/gon.ts'
import { datTrang, roiTrang, type PageContextRef } from '../tro-ly/ngu-canh.ts'
import { openAssistant } from '../tro-ly/ask.ts'
import { dien, type ActionCardLike } from '../tro-ly/lam-giup.ts'
import { openBlob } from '../documents/pdf.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'
import ChuoiHeQua from '../../ui/ChuoiHeQua.vue'
import UiInfo from '../../ui/UiInfo.vue'
import DauAi from '../../ui/DauAi.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TaskAiOpinion = { verdict: string; review: string; aiNgoai?: boolean }
type TaskStaffView = { step: string | null; fields: Array<{ id: string; name: string | null; value: unknown; device?: DeviceKind }> }
type TaskDetailView = Omit<TaskDetailResponse, 'form' | 'ai' | 'process' | 'initiator' | 'staffData'> & {
  form: FormFieldView[]
  ai: TaskAiOpinion | null
  process?: string
  initiator?: string
  title?: string
  impact?: TaskImpactResponse | null
  staffData?: TaskStaffView[]
  assignee?: string | null
  variables?: Record<string, unknown>
}
type SimilarItemView = Omit<HoiDapSimilarResponse['items'][number], 'status' | 'amount'> & { status: string; amount: number }

const props = defineProps({
  task: { type: Object as PropType<TaskDetailView>, required: true },
  currentUser: { type: String, default: '' },
  kenhKhachQuyTrinh: { type: String, default: '' },
  busy: String,
  initialImpact: Object as PropType<TaskImpactResponse | null>,
  impact: Object as PropType<TaskImpactResponse | null>,
  callApi: { type: Function as PropType<CallApi>, default: api }
})
const emit = defineEmits(['back', 'done'])
const run = inject(RUN, null)
const refresh = inject(REFRESH, null)
const runTask = (label: string, fn: () => Promise<unknown> | unknown) => (run ? run(label, fn) : fn())

const taskValues = ref<Record<string, string>>({})
watch(() => props.task, (t) => {
  taskValues.value = Object.fromEntries(t.form.filter((f) => f.writable).map((f) => [f.id, f.value as string ?? '']))
}, { immediate: true })

// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => props.task.form.some((f) => f.id === 'decision' && f.writable))
// Reviewers get the department data, the rule result and the AI opinion beside the case; the requester's supplement
// step (linked [], rule null) keeps one column.
const linked = computed(() => props.task.linked ?? [])
const verdict = computed(() => ruleVerdict(props.task.rule))
const mode = computed(() => props.task.mode ?? (isReview.value ? 'review' : 'supplement'))
const isStaff = computed(() => mode.value === 'staff')
const isSupplement = computed(() => !isReview.value && !isStaff.value)
// A confirmation of the knowledge graph (spec 2): its proposal replaces the impact of approving.
const lienThong = computed(() => isLienThong(props.task))
const isTruyenThong = computed(() => props.task.processKey === 'duyet-truyen-thong')
const senderIdOfTask = computed(() => {
  const fromDetails = props.task.details?.find((d) => d.id === 'senderId')?.value
  if (fromDetails != null && String(fromDetails).trim() && fromDetails !== '—') return String(fromDetails).trim()
  const fromVars = props.task.variables?.senderId
  return fromVars != null && String(fromVars).trim() ? String(fromVars).trim() : ''
})
const isViecTuVan = computed(() =>
  isReview.value
  && Boolean(senderIdOfTask.value)
  && Boolean(props.kenhKhachQuyTrinh)
  && props.task.processKey === props.kenhKhachQuyTrinh,
)
const ttData = ref<{ bai: BaiTruyenThongRow; cauHinh: TruyenThongCauHinh } | null>(null)
const selectedVariant = ref<'A' | 'B' | ''>('')
const ttCompliance = ref<{ blocked: boolean; count: number; variant: string }>({ blocked: false, count: 0, variant: 'A' })
const ttApproveBlocked = computed(() => isTruyenThong.value && isReview.value && taskValues.value.decision === 'duyet' && ttCompliance.value.blocked)
function onTtLoaded(data: { bai: BaiTruyenThongRow; cauHinh: TruyenThongCauHinh } | null) {
  ttData.value = data
  if (!selectedVariant.value && (data?.bai.phuong_an_chon === 'A' || data?.bai.phuong_an_chon === 'B')) {
    selectedVariant.value = data.bai.phuong_an_chon
  }
}
const hasSummary = computed(() => !isSupplement.value && !lienThong.value && !isTruyenThong.value)
const linkedShown = computed(() => (isTruyenThong.value ? linked.value.filter((c) => c.name !== 'cb') : linked.value))
const verdictShown = computed(() => {
  const v = verdict.value
  if (!v || !isTruyenThong.value) return v
  const cleanReasons = v.reasons.filter((r) => !/danh sách nhân sự/i.test(r))
  if (cleanReasons.length === v.reasons.length) return v
  return {
    ...v,
    tone: (cleanReasons.length ? 'bad' : 'good') as Tone,
    label: cleanReasons.length ? 'Không đạt' : 'Đạt',
    reasons: cleanReasons,
  }
})
const aiShown = computed(() => {
  const a = props.task.ai
  if (!a) return null
  if (isTruyenThong.value && /danh sách nhân sự/i.test(a.review || '')) return null
  return a
})
const showRawCasePanel = computed(() => !isTruyenThong.value || Boolean(
  props.task.issueError || props.task.escalation || (!isSupplement.value && props.task.lastComment)
  || (isReview.value && props.task.changes?.length) || props.task.revisions?.length,
))
watch(() => props.task.id, () => {
  ttData.value = null
  selectedVariant.value = ''
  ttCompliance.value = { blocked: false, count: 0, variant: 'A' }
})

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
  impactLoading.value = !lienThong.value && !isViecTuVan.value && (mode.value === 'review' || mode.value === 'staff')
  if (!impactLoading.value) return
  const found = await fetchImpact(props.callApi, { id, mode: mode.value })
  if (props.task.id !== id) return
  impact.value = found.impact as TaskImpactResponse | null
  impactError.value = found.error
  impactLoading.value = false
  if (!found.impact) return
  const near = await fetchSimilar(props.callApi, id)
  if (props.task.id === id) similar.value = near as HoiDapSimilarResponse | null
}
onMounted(loadImpact)
watch(() => [props.task.id, props.impact, props.initialImpact, isViecTuVan.value], loadImpact)
const showImpact = computed(() => impactLoading.value || !!impact.value || !!impactError.value)
// With a suggestion its card carries the impact; the panel is only for a step without one.
const hasAside = computed(() => (isReview.value || isStaff.value) && !!(isTruyenThong.value || lienThong.value || verdictShown.value || linkedShown.value.length || aiShown.value
  || (showImpact.value && !impact.value?.goiY)))
// The assistant answers about this case while it is open (spec trợ lý theo trang): review and staff steps only.
const pageCtx = computed<PageContextRef | null>(() => ((isReview.value || isStaff.value) && !lienThong.value
  ? { loai: 'ho-so', id: props.task.id, ten: props.task.details?.find((d) => d.id === 'title')?.value as string | undefined ?? props.task.name, ...(isViecTuVan.value && { kenhKhach: true }) } : null))
watch(pageCtx, (now, before) => { if (before) roiTrang(before); if (now) datTrang(now) }, { immediate: true })
onBeforeUnmount(() => { if (pageCtx.value) roiTrang(pageCtx.value) })

// A list of outcomes or recent titles is unreadable in half a card at 390 px.
const isLong = (field: { value: unknown }) => String(field.value).length > 60

// The AI opinion: a card like the others beside the case for a reviewer. Inside the case card (`inset`, the requester's
// supplement step) it is a tinted block with the same heading and badge, so there is no card in a card.
const AiOpinion = (p: { ai: TaskAiOpinion; inset?: boolean }) => {
  const title = 'Trợ lý AI thẩm định'
  const badges = () => [
    h(UiBadge, { tone: toneOf('verdict', p.ai.verdict) }, () => VERDICT_LABEL[p.ai.verdict] ?? p.ai.verdict),
    ...(p.ai.aiNgoai ? [h(NhanAiNgoai)] : []),
  ]
  const body = () => [h('p', p.ai.review), h('small', { class: 'mt-2 block text-micro text-fog' }, 'AI chỉ góp ý. Quyết định thuộc về bạn.')]
  if (!p.inset) return h(UiPanel, { title, class: stripe(toneOf('verdict', p.ai.verdict)) }, { actions: badges, default: body })
  return h('section', { class: 'rounded-card bg-paper-soft p-4', 'aria-labelledby': 'h-ai' }, [
    h('div', { class: 'mb-2 flex flex-wrap items-start justify-between gap-3' }, [
      h('h4', { id: 'h-ai', class: 'text-title font-semibold' }, title),
      h('div', { class: 'flex flex-wrap items-center gap-2' }, badges()),
    ]),
    ...body(),
  ])
}
AiOpinion.props = { ai: { type: Object as PropType<TaskAiOpinion>, required: true }, inset: Boolean }
// V2: each card beside the case carries a left stripe in the colour of its result.
const STRIPE: Record<string, string> = { good: 'border-l-green', wait: 'border-l-amber', bad: 'border-l-red', current: 'border-l-blue', system: 'border-l-smoke', neutral: 'border-l-smoke' }
const stripe = (tone: Tone) => `border-l-3 ${STRIPE[tone] ?? STRIPE.neutral}`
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
  impact.value?.summary?.by === 'ai' ? 'AI viết từ các yếu tố của đồ thị; mọi con số đã được đối chiếu.' : 'Gợi ý theo luật, từ các yếu tố của đồ thị.',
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
const scrollToDecision = () => {
  decisionBox.value?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  globalThis.document?.getElementById?.('f-decision')?.focus?.()
}

// The assistant's card filled this task's decision (TheLamGiup.vue): the fields take it, framed so the reviewer sees what was
// filled; it is sent only by their own Xác nhận, with the assistant's mark kept only while the decision is still the one filled.
const troLyDien = ref<{ decision: string; troLy?: ActionCardLike['troLy'] } | null>(null)
watch(() => props.task.id, () => { troLyDien.value = null })
watch([() => props.task.id, dien], ([id, d]) => {
  if (!d || d.taskId !== id || !isReview.value) return
  taskValues.value = { ...taskValues.value, decision: d.decision, comment: d.comment }
  troLyDien.value = { decision: d.decision, troLy: d.troLy }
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
  taskValues.value = { ...taskValues.value, decision: 'bo-sung', comment }
})

// The candidates of a knowledge-graph confirmation come from its panel; the exception note matters only when approving.
const formShown = computed(() => props.task.form.filter((f) => !(lienThong.value && (f.id === 'ungVien' || f.id === 'giaTriDung'))
  && !(isTruyenThong.value && f.id === 'phuongAnChon')
  && !(f.id === 'exceptionNote' && approveChoice.value && taskValues.value.decision !== approveChoice.value)))

const pickApprove = () => {
  if (approveChoice.value) taskValues.value = { ...taskValues.value, decision: approveChoice.value }
  scrollToDecision()
}

const pickReturn = async () => {
  await clarify()
  scrollToDecision()
}

const goiYButtons = computed(() => {
  const approve = { key: 'duyet', label: 'Duyệt', act: pickApprove }
  if (impact.value?.goiY?.nut === 'tra-lai') {
    const first = canAskBack.value
      ? { key: 'tra-lai', label: 'Trả lại kèm câu hỏi đã soạn', act: pickReturn }
      : { key: 'xem-quyet-dinh', label: 'Xem khung quyết định', act: scrollToDecision }
    return [
      { ...first, variant: 'primary' },
      { ...approve, variant: 'secondary' },
    ]
  }
  const list = [{ ...approve, variant: 'primary' }]
  if (canAskBack.value) list.push({ key: 'tra-lai', label: 'Trả lại kèm câu hỏi đã soạn', act: pickReturn, variant: 'secondary' })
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
  const saved = s && savePending(s, {
    taskId: props.task.id,
    sub: kc.tokenParsed?.sub,
    decision: taskValues.value.decision,
    comment: taskValues.value.comment,
    values: taskValues.value,
    ...(isTruyenThong.value && isReview.value && selectedVariant.value ? { phuongAnChon: selectedVariant.value } : {}),
  })
  if (!saved) throw new Error('Trình duyệt không lưu tạm được quyết định. Hãy bật lưu trữ của trang rồi thử lại.')
  return kc.login({ acr: { values: ['passkey'], essential: true }, redirectUri: globalThis.location.href })
}
const registerPasskey = () => kc.login({ action: 'webauthn-register-passwordless', redirectUri: globalThis.location.href })
const post = () => props.callApi(`/tasks/${props.task.id}`, { method: 'POST', body: { values: decisionValues(sentValues(), lienThong.value),
  ...(daTroLyDien.value && { troLy: troLyDien.value!.troLy }),
  ...(isTruyenThong.value && isReview.value && selectedVariant.value ? { phuongAnChon: selectedVariant.value } : {}) } })

// Returns false when the page left for Keycloak or a dialog opened: the decision is sent after the way back.
async function send(afterStepUp: boolean) {
  if (props.task.needsPasskey && !afterStepUp) {
    let registered: boolean
    try { registered = (await props.callApi<PasskeyStatusResponse>('/me/passkey')).registered } catch { throw new Error('Chưa kiểm tra được passkey, thử lại sau.') }
    if (!registered) { passkeyDialog.value = true; return false }
    if (!tokenFresh(kc.tokenParsed)) { await goStepUp(); return false }
  }
  try {
    await post()
  } catch (e) {
    // A token aged out: one step-up; a second refusal after it shows the server's message.
    if ((e as ApiError).status === 401 && (e as ApiError).body?.code === 'CAN_XAC_THUC_PASSKEY' && !afterStepUp) { await goStepUp(); return false }
    throw e
  }
  if (props.task.needsPasskey) toast({ title: 'Đã xác nhận bằng passkey' })
  await refresh?.()
  if (isSupplement.value) toast({ title: `Đã gửi bổ sung ${t('hoSo')} ${caseTitle.value}` })
  emit('done')
  return true
}
const decide = () => runTask('Đang lưu…', () => send(false))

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
  if (isTruyenThong.value && isReview.value && (pending.phuongAnChon === 'A' || pending.phuongAnChon === 'B')) {
    selectedVariant.value = pending.phuongAnChon
  }
  runTask('Đang lưu…', () => send(true))
})

const upload = (event: Event, id: string) => runTask('Đang tải tệp…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  const { key } = await props.callApi<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  taskValues.value = { ...taskValues.value, [id]: key }
})

const download = (key: string) => runTask('Đang tải…', async () => {
  openBlob(await props.callApi<Blob>(fileUrl(key, props.task.id)))
})
</script>

<template>
  <ViecTuVan v-if="isViecTuVan" :task="task" :current-user="currentUser" :busy="busy" :call-api="props.callApi"
    @back="emit('back')" @done="emit('done')" />
  <form v-else class="flex flex-col gap-4 max-md:pb-20" @submit.prevent="decide">
    <UiAlert v-if="isSupplement && task.lastComment" tone="wait">
      <p class="font-semibold text-amber">Yêu cầu bổ sung</p>
      <p class="mt-0.5 wrap-anywhere">{{ task.lastComment }}</p>
    </UiAlert>

    <p v-if="hasSummary && caseSummary" class="text-title font-medium text-charcoal wrap-anywhere">{{ caseSummary }}</p>

    <div v-if="impactLoading || impact?.goiY" id="goi-y-tro-ly">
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
        <UiButton variant="link" @click="openAssistant">Hỏi thêm về {{ t('hoSo') }} này</UiButton>
        <UiButton v-if="impact?.summary?.by === 'ai'" id="mo-ai-tom-tat" variant="link" :aria-expanded="moAi" @click="moAi = !moAi">✦ AI tóm tắt</UiButton>
        <UiButton v-if="impact?.graph" id="mo-do-thi" variant="link" :aria-expanded="moDoThi" @click="moDoThi = !moDoThi">{{ moDoThi ? 'Ẩn đồ thị' : 'Xem đồ thị' }}</UiButton>
        <UiButton v-if="soKhac" id="mo-yeu-to-khac" variant="link" :aria-expanded="moKhac" @click="moKhac = !moKhac">Yếu tố khác ({{ soKhac }})</UiButton>
        <UiButton v-if="ganGiong.length" id="mo-gan-giong" variant="link" :aria-expanded="moGanGiong" @click="moGanGiong = !moGanGiong">{{ ganGiong.length }} {{ t('hoSo') }} gần giống</UiButton>
        <UiInfo id="goi-y-ghi-chu" :lines="ghiChu" />
      </template>
    </GoiYTroLy>
    </div>

    <!-- From lg: the case with the decision right under it (two thirds), the department data beside them, so
         a long right column never leaves a hole under the case. On a phone: case, department data, then the decision. -->
    <div class="flex flex-col gap-4" :class="hasAside && 'lg:grid lg:grid-cols-3 lg:items-start'">
    <div class="contents" :class="hasAside && 'lg:col-span-2 lg:flex lg:min-w-0 lg:flex-col lg:gap-4'">
    <FacebookPreviewCard v-if="isTruyenThong && task.processInstanceId" :key="task.id"
      :variant="selectedVariant || 'A'" @update:variant="selectedVariant = $event"
      :task-id="task.id" :process-instance-id="task.processInstanceId" :mode="isSupplement ? 'supplement' : 'review'"
      :busy="busy" :call-api="props.callApi" @compliance="ttCompliance = $event" @loaded="onTtLoaded" />
    <div v-if="showRawCasePanel" id="case-details" class="flex flex-col gap-4">
      <UiPanel :title="task.name" :description="lienThong ? task.process : `${task.process} · ${t('nguoiGui')}: ${task.initiator}`">
        <div class="flex flex-col gap-4">
          <dl v-if="!isTruyenThong && (isReview || isStaff)" class="flex flex-wrap gap-x-5 gap-y-1.5">
            <div v-for="d in task.details" :key="d.id" class="flex min-w-0 items-baseline gap-1.5" :class="isLong(d) && 'basis-full'">
              <dt class="shrink-0 text-small text-fog">{{ d.name }}</dt>
              <dd class="font-medium wrap-anywhere">
                <UiButton v-if="d.id === 'attachment'" variant="link" @click="download(d.value as string)">{{ (d.value as string).split('/').pop() }}</UiButton>
                <DeviceValue v-else-if="d.device" :kind="d.device" :value="String(d.value ?? '')" :task="task.id" />
                <template v-else>{{ d.value }}</template>
              </dd>
            </div>
          </dl>

          <section v-for="(entry, index) in task.staffData ?? []" :key="index" class="rounded-card border border-ash p-4" :aria-labelledby="`h-staff-${index}`">
            <h4 :id="`h-staff-${index}`" class="text-title font-semibold">Thông tin đã nhập ở bước “{{ entry.step }}”</h4>
            <dl class="mt-2 grid gap-2 sm:grid-cols-2">
              <div v-for="f in entry.fields" :key="f.id"><dt class="text-small text-fog">{{ f.name }}</dt><dd class="font-medium wrap-anywhere"><DeviceValue v-if="f.device" :kind="f.device" :value="String(f.value ?? '')" :task="task.id" /><template v-else>{{ f.value }}</template></dd></div>
            </dl>
          </section>

          <AiOpinion v-if="!isSupplement && aiShown && !hasAside" id="ai-tham-dinh" :ai="aiShown" inset />
          <UiAlert v-if="task.issueError" tone="error">Chưa cấp được {{ t('vanBan') }}: {{ task.issueError }}</UiAlert>
          <p v-if="task.escalation" class="text-amber">Tự động chuyển cấp: {{ task.escalation }}</p>
          <p v-if="task.ruleReasons && !verdict" class="text-steel">Luật kiểm tra điều kiện: {{ task.ruleReasons }}</p>
          <p v-if="!isSupplement && task.lastComment" class="text-steel">Ý kiến trước: {{ task.lastComment }}</p>

          <section v-if="isReview && task.changes?.length" class="rounded-card border border-amber-tint bg-amber-tint p-4" aria-labelledby="h-changes">
            <h4 id="h-changes" class="text-title font-semibold text-amber">{{ T('nguoiGui') }} đã bổ sung</h4>
            <dl class="mt-2 flex flex-col gap-2">
              <div v-for="change in task.changes" :key="change.id">
                <dt class="font-medium">{{ change.name }}</dt>
                <dd class="wrap-anywhere"><span class="text-fog">Trước: {{ change.before || '(trống)' }}</span><br />Sau: {{ change.after || '(trống)' }}</dd>
              </div>
            </dl>
          </section>
          <details v-if="task.revisions?.length" class="rounded-card border border-ash p-4">
            <summary class="cursor-pointer font-medium">Lịch sử bổ sung ({{ task.revisions.length }} lượt)</summary>
            <article v-for="(revision, index) in task.revisions" :key="index" class="mt-3 border-l-2 border-ash pl-3 wrap-anywhere">
              <p><b class="font-medium">Lượt {{ index + 1 }}</b><span v-if="revision.at" class="text-fog"> · {{ dateTime(revision.at) }}</span></p>
              <p v-if="revision.question || revision.comment">Yêu cầu: {{ revision.question || revision.comment }}</p>
              <p v-for="change in revision.changes ?? []" :key="change.id">{{ change.name }}: {{ change.before || '(trống)' }} → {{ change.after || '(trống)' }}</p>
            </article>
          </details>
        </div>
      </UiPanel>
    </div>

    <div ref="decisionBox" class="max-lg:order-last">
      <UiPanel :title="isReview ? 'Quyết định' : isStaff ? 'Thông tin cần điền' : 'Nội dung cần bổ sung'" sticky-footer>
        <div class="flex flex-col gap-4">
          <!-- The suggestion card already offers "Trả lại kèm câu hỏi đã soạn" (same clarify): one button, not two. -->
          <div v-if="canAskBack && !task.ownRequest && !impactLoading && !impact?.goiY" class="flex flex-wrap items-center gap-3">
            <UiButton :disabled="!!busy" title="Trợ lý điền ý kiến và chọn “Yêu cầu bổ sung”. Bạn chỉnh lại trước khi xác nhận." @click="clarify">Soạn câu hỏi bổ sung</UiButton>
          </div>
          <UiAlert v-if="task.ownRequest" id="tu-duyet-bi-chan" tone="wait">Bạn là {{ t('nguoiGui') }} {{ t('hoSo') }} này nên không tự duyệt được. Người khác trong nhóm sẽ duyệt.</UiAlert>
          <p v-if="daTroLyDien" id="tro-ly-da-dien" class="text-small text-violet">✦ Trợ lý đã điền theo lời anh/chị. Xem lại, sửa nếu cần, rồi tự bấm Xác nhận.</p>
          <fieldset class="m-0 grid min-w-0 gap-4 border-0 p-0 md:grid-cols-2" :disabled="task.ownRequest || undefined" :class="{ 'rounded-input border-2 border-violet bg-paper-soft p-3': daTroLyDien }"><Fields v-model="taskValues" :fields="formShown" :task="task.id" @upload="upload" /></fieldset>
          <p v-if="isReview && taskValues.decision === 'bo-sung'" class="text-steel">Nêu rõ thông tin {{ t('nguoiGui') }} cần bổ sung trong ô Ý kiến. {{ T('hoSo') }} sẽ được trả về để {{ t('nguoiGui') }} cập nhật.</p>
          <UiAlert v-if="ttApproveBlocked" id="tt-duyet-bi-chan" tone="error">
            Phương án {{ ttCompliance.variant }} còn {{ ttCompliance.count }} lỗi quy chế/EKG — hãy dùng AI sửa nhanh, đổi phương án hoặc trả về chỉnh sửa trước khi duyệt đăng.
          </UiAlert>
          <UiAlert v-if="isReview && !lienThong && task.ghi?.length" tone="info">
            <p v-for="(w, i) in task.ghi" :key="i">Duyệt xong, {{ t('hoSo') }} sẽ {{ w.thaoTac === 'sua' ? 'sửa một dòng trong' : 'thêm một dòng vào' }} dữ liệu {{ w.nguon }}{{ w.phongBan ? ` của ${w.phongBan}` : '' }}.</p>
          </UiAlert>
        </div>

        <!-- Below 760px the decision bar stays at the bottom of the screen while the case scrolls (the form keeps room for it). -->
        <template #footer>
          <UiButton variant="link" @click="emit('back')">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy || task.ownRequest || ttApproveBlocked">{{ isReview ? 'Xác nhận' : isStaff ? 'Hoàn thành' : 'Gửi bổ sung' }}</UiButton>
        </template>
      </UiPanel>
    </div>
    </div>

      <aside v-if="hasAside" id="case-aside" class="flex min-w-0 flex-col gap-4" aria-label="Dữ liệu liên thông">
        <UiPanel v-if="isTruyenThong && ttData" id="doi-chieu-ekg-tt" title="Đối chiếu dữ liệu EKG"
          :description="`${ttData.cauHinh.page_name || 'Fanpage'} · ${t('nguoiGui')}: ${task.initiator || ttData.bai.tao_boi}`"
          :class="stripe(ttCompliance.blocked ? 'bad' : 'good')">
          <template #actions>
            <UiBadge :tone="ttCompliance.blocked ? 'bad' : 'good'">
              {{ ttCompliance.blocked ? `${ttCompliance.count} lỗi quy chế` : 'Khớp EKG' }}
            </UiBadge>
          </template>
          <div v-if="ttData.bai.san_pham_snapshot?.length" class="flex flex-col gap-2.5">
            <div v-for="sp in ttData.bai.san_pham_snapshot" :key="sp.id"
              class="rounded-button border border-ash bg-paper-soft p-2.5 text-small">
              <p class="font-semibold text-charcoal">{{ sp.ten }}</p>
              <dl class="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-micro">
                <div v-if="sp.giaHienThi">
                  <dt class="text-fog">Giá chính thức</dt>
                  <dd class="font-semibold text-blue-deep">{{ sp.giaHienThi }}</dd>
                </div>
                <div v-if="sp.hotline">
                  <dt class="text-fog">Hotline</dt>
                  <dd class="font-medium text-charcoal">{{ sp.hotline }}</dd>
                </div>
                <div v-if="sp.uuDai" class="col-span-2">
                  <dt class="text-fog">Ưu đãi EKG</dt>
                  <dd class="font-medium text-charcoal">{{ sp.uuDai }}</dd>
                </div>
                <div v-if="sp.chiNhanh" class="col-span-2">
                  <dt class="text-fog">Chi nhánh / Khu vực</dt>
                  <dd class="font-medium text-charcoal">{{ sp.chiNhanh }}</dd>
                </div>
              </dl>
            </div>
          </div>
          <p v-else class="text-small text-fog">Chưa gắn mục cụ thể từ EKG; AI đối chiếu theo quy chế chung.</p>
        </UiPanel>
        <LienThongPanel v-if="lienThong" v-model:choice="taskValues.ungVien" v-model:pick="taskValues.giaTriDung" :proposal="proposal" :error="proposalError" :loading="proposalLoading" :call-api="props.callApi" />
        <ImpactPanel v-if="showImpact && !lienThong && !impact?.goiY" :impact="impact" :error="impactError" :loading="impactLoading" :similar="similar" />
        <UiPanel v-if="verdictShown" id="kiem-tra-luat" :title="isTruyenThong ? 'Tiền kiểm điều kiện (DMN)' : 'Kiểm tra theo luật'" :class="stripe(verdictShown.tone)">
          <template #actions><UiBadge :tone="verdictShown.tone">{{ verdictShown.label }}</UiBadge></template>
          <ul v-if="verdictShown.reasons.length" class="flex list-disc flex-col gap-1 pl-5">
            <li v-for="(reason, index) in verdictShown.reasons" :key="index">{{ reason }}</li>
          </ul>
          <p v-else-if="verdictShown.tone === 'good'" class="text-steel">{{ isTruyenThong ? 'Nội dung, số liệu EKG và ảnh poster đạt đầy đủ điều kiện đăng tải.' : `${T('hoSo')} thỏa các điều kiện của ${t('quyTrinh')}.` }}</p>
          <p v-else class="text-steel">Bước kiểm tra chưa trả về kết quả.</p>
        </UiPanel>
        <UiPanel v-for="card in linkedShown" :id="`doi-chieu-${card.name}`" :key="card.name" :title="`${card.department} · ${card.source}`" :class="stripe(toneOf('lookup', card.found))">
          <template #actions><UiBadge :tone="toneOf('lookup', card.found)">{{ card.found ? 'Đã đối chiếu' : 'Không tìm thấy' }}</UiBadge></template>
          <p v-if="!card.found" class="text-steel">Không tìm thấy dữ liệu</p>
          <p v-else-if="!card.fields?.length" class="text-steel">Có dữ liệu nhưng nguồn chưa khai báo cột nào để hiển thị.</p>
          <dl v-else class="grid grid-cols-2 gap-x-3 gap-y-2">
            <template v-for="(field, index) in card.fields" :key="index">
              <dt class="text-small text-fog" :class="isLong(field) && 'col-span-2'">{{ field.label }}</dt>
              <dd class="font-medium wrap-anywhere" :class="isLong(field) && 'col-span-2'">{{ field.value }}</dd>
            </template>
          </dl>
        </UiPanel>
        <AiOpinion v-if="aiShown" id="ai-tham-dinh" :ai="aiShown" />
      </aside>
    </div>

    <UiDialog :open="passkeyDialog" title="Cần xác nhận bằng vân tay / Face ID" confirm-label="Đăng ký passkey"
      description="Bước này cần xác nhận bằng vân tay / Face ID. Thiết bị của bạn chưa đăng ký passkey." @close="passkeyDialog = false" @confirm="registerPasskey" />
  </form>
</template>
