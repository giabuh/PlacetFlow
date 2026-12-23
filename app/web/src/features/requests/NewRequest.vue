<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request for the process `processKey` (route #/quy-trinh/:key, and the create page of its application); its form comes from
     the BPMN file. What is typed lives in start.ts, so a half-filled form survives a visit to another page until it is sent. -->
<script setup lang="ts">
import { ref, shallowRef, computed, watch, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, type PropType } from 'vue'
import type { BaiHocCanhBaoResponse } from '../../../../server/ekg/types.ts'
import type { PreflightResponse, ProcessCatalogItem, SentResponse, UploadFileResponse } from '../../../../server/requests/types.ts'
import { api, kc, type ApiOptions } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { capitalize, t, T } from '../../core/terms.ts'
import { newId } from '../../core/id.ts'
import { diVaoSo } from './cong-khai.ts'
import { mergeDraft } from './assistance.ts'
import { useApplications } from './applications.ts'
import { answerOffer, draftOf, newDraft, offerDraft, openDraft } from './start.ts'
import RegisterMatch from './RegisterMatch.vue'
import type { WorkspaceView } from '../../../../server/workspaces/types.ts'
import { layNhap, nhapMoi, type KeptDraft } from '../tro-ly/nhap.ts'
import { RUN, REFRESH, NAVIGATE } from '../../core/run.ts'
import { VERDICT_LABEL, toneOf } from '../../ui/status.ts'
import { textarea } from '../../ui/classes.ts'
import { processTitle } from '../../layout/nav.ts'
import { inline } from '../workspace/view.ts'
import { toast } from '../../ui/toast.ts'
import { matchingWarnings } from '../bai-hoc/lessons.ts'
import Fields from './Fields.vue'
import { useFormSubmit } from './form-submit.ts'
import type { FormFieldView } from './Fields.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

type ProcessOption = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

// `loaded`: the process list has arrived, so a key missing from it means the user may not start that process.
// record: the register row a new case belongs to, when it has one. send and subject: inside an application, its own words for
// sending a new case and for what a case is.
const props = defineProps({ send: String, subject: String, record: Object as PropType<WorkspaceView['record']>, origin: String, fromWorkflow: Boolean, processKey: { type: String, required: true }, processes: { type: Array as PropType<ProcessOption[]>, required: true }, loaded: Boolean, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits<{ values: [values: Record<string, string>] }>()
// A missing field's link: the app routes on the hash, so a plain #f-<id> would read as an unknown page and leave the form.
function toField(id: string) {
  const el = document.getElementById(`f-${id}`)
  el?.scrollIntoView({ block: 'center' })
  el?.focus({ preventScroll: true })
}
const runShared = inject(RUN)!
// What went wrong is said beside the buttons, where the person is, and not above the page. A form left meanwhile has no such place.
const problem = ref('')
const notice = ref<HTMLElement | null>(null)
let here = true
onActivated(() => { here = true })
onDeactivated(() => { here = false })
onBeforeUnmount(() => { here = false })
const run = (label: string, fn: () => Promise<unknown>) => runShared(label, async () => {
  const form = kept.value
  problem.value = ''
  try { await fn() } catch (e) {
    if (!here || kept.value !== form) throw e
    problem.value = (e as Error)?.message || 'Lỗi không rõ'
  }
  if (!problem.value && !earlier.value) return
  await nextTick()
  notice.value?.scrollIntoView?.({ block: 'center' })
})
const refresh = inject(REFRESH)!
const navigate = inject(NAVIGATE)!
const backToWorkflow = () => navigate('workbench', {}, { mot: props.processKey, tu: props.origin })

const selected = ref<ProcessOption | null>(null)
// A public service has one way in, its number page: an old link or the quick search lands there, not on a form the server refuses.
// KeepAlive: Back to a cached instance changes no prop, so the check also runs on activation.
const diVao = (): boolean => diVaoSo(selected.value, (h) => location.replace(h))
watch(selected, diVao, { immediate: true })
onActivated(diVao)
const kept = computed(() => selected.value ? draftOf(selected.value.key) : undefined)
const values = computed<Record<string, string>>({ get: () => kept.value?.values ?? {}, set: (next) => { if (kept.value) kept.value.values = next } })
const prompt = computed({ get: () => kept.value?.prompt ?? '', set: (next) => { if (kept.value) kept.value.prompt = next } })
const preflight = ref<PreflightResponse | null>(null)
const filled = computed(() => selected.value?.fields.filter((f) => f.writable && kept.value?.from?.filled.includes(f.id)).map((f) => f.name).join(', '))
watch(values, (now) => emit('values', { ...now }), { deep: true, immediate: true })

watch(values, () => { preflight.value = null }, { deep: true, flush: 'sync' })

// "Lưu ý từ các lần trước": loaded once when the form opens; a failed load shows nothing, and nothing blocks sending.
const lessons = ref<BaiHocCanhBaoResponse | null>(null)
const warnings = computed(() => (lessons.value ? matchingWarnings(lessons.value.items, values.value, lessons.value.fields) : []))
async function loadLessons(processId: string, key: string) {
  lessons.value = null
  try {
    const answer = await api<BaiHocCanhBaoResponse>(`/bai-hoc/canh-bao?processId=${encodeURIComponent(processId)}`)
    if (selected.value?.key === key && Array.isArray(answer?.items)) lessons.value = answer
  } catch { /* advisory only */ }
}

// The notice is the assistant's (a draft it filled), not a version change: it carries the AI mark.
const applyNhap = (p: ProcessOption, nhap: KeptDraft) => offerDraft(p, { values: mergeDraft({}, nhap.values) as Record<string, string>, prompt: nhap.cau ?? '', ...(nhap.requestId && { requestId: nhap.requestId }),
  notice: 'Trợ lý đã điền sẵn từ bản nháp. Hãy kiểm tra từng ô trước khi gửi.', ai: true, aiExternal: !!nhap.aiNgoai })

function pick(p: ProcessOption) {
  loadLessons(p.id, p.key)
  // A draft the assistant made for this process opens filled once; the person checks it before Gửi.
  const nhap = layNhap(p.key, kc.tokenParsed?.sub)
  openDraft(p)
  if (nhap) applyNhap(p, nhap)
  selected.value = p
}

// Re-apply when the user edits the draft in chat and presses "Mở bản nháp" while this form is already open or kept alive.
function loadPendingNhap() {
  if (!selected.value) return
  const nhap = layNhap(selected.value.key, kc.tokenParsed?.sub)
  if (nhap) applyNhap(selected.value, nhap)
}
watch(nhapMoi, loadPendingNhap)
onActivated(loadPendingNhap)

// Every refresh brings new process objects: compare by key so the form is kept unless another process is opened.
watch(() => [props.processKey, props.processes] as const, ([key, list]) => {
  const found = list.find((p) => p.key === key)
  if (selected.value?.key === key) {
    // A new version keeps what was typed (start.ts), and says so.
    if (found && found.id !== selected.value.id) { openDraft(found); selected.value = found }
    return
  }
  if (found) pick(found)
  else selected.value = null
}, { immediate: true })

// A 409 reloads the list, and the watch above adopts the new version. The request is not resent: the person reads the
// form first. If the list still has the old id, the refusal shows as it is.
async function onStale(e: unknown, processId: string) {
  if ((e as ApiError).status !== 409) throw e
  await refresh()
  await nextTick()
  if (selected.value?.id === processId) throw e
  document.getElementById('start-notice')?.scrollIntoView({ block: 'center' })
}

function sendValues(fields: FormFieldView[] | undefined, raw: Record<string, unknown>) {
  // Only what this form shows: the same draft may hold a field that another page of the process left out.
  const out: Record<string, unknown> = Object.fromEntries(Object.entries(raw).filter(([id]) => fields?.some((f) => f.id === id)))
  for (const f of fields ?? []) {
    if (f.type !== 'long' || typeof out[f.id] !== 'string') continue
    const s = (out[f.id] as string).trim().replace(/\s*(?:đ|₫|vnđ|vnd)\s*$/i, '').trim()
    out[f.id] = /^-?\d{1,3}([.,\s]\d{3})+$/.test(s) ? s.replace(/[.,\s]/g, '') : s
  }
  return out
}

async function checkDraft() {
  const processId = selected.value!.id
  const snapshot = JSON.stringify(values.value)
  let result: PreflightResponse
  try {
    result = await api<PreflightResponse>('/agent/preflight', { method: 'POST', body: { processId, values: sendValues(selected.value!.fields, JSON.parse(snapshot)) } })
  } catch (e) {
    await onStale(e, processId)
    return
  }
  if (selected.value?.id === processId && JSON.stringify(values.value) === snapshot) preflight.value = result
}

const check = () => run(`Đang kiểm tra ${t('hoSo')}…`, checkDraft)

const draft = () => run('Trợ lý AI đang điền…', async () => {
  const processId = selected.value!.id
  const filled = await api<Record<string, unknown>>('/agent/draft', { method: 'POST', body: { processId, text: prompt.value } })
  if (selected.value?.id !== processId) return
  values.value = mergeDraft(values.value, filled) as Record<string, string>
  await checkDraft()
})

const upload = (event: Event, id: string) => run('Đang tải tệp…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0], form = kept.value
  target.value = ''
  if (!file) return
  const { key } = await api<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  // The form the file was picked on, also when another one is open by now.
  if (form) form.values = { ...form.values, [id]: key }
})

// The id of this form was already used by an earlier try, whose answer was lost: sending it again is refused for good. run: the
// request that try became, when the server knows it.
type Earlier = SentResponse['state'] | 'unknown' | 'old'
const earlier = ref<{ state: Earlier; run?: string } | null>(null)
const EARLIER: Record<Earlier, string> = {
  unknown: 'Biểu mẫu này đã được gửi một lần và chưa rõ lần đó có được nhận không.',
  waiting: 'Vẫn chưa rõ lần gửi trước có được nhận không.',
  received: 'Lần gửi trước của biểu mẫu này đã được nhận.',
  gone: 'Lần gửi trước của biểu mẫu này đã được xử lý và không còn trong danh sách của bạn.',
  none: 'Lần gửi trước không được nhận.',
  old: 'Biểu mẫu này đã được gửi một lần từ gần một tháng trước hoặc lâu hơn, nên không còn kiểm tra được lần đó có được nhận không.',
}
// The server forgets a submission after 30 days, also one that became a case (SQL 049): "none" proves nothing from then on.
const KNOWN_FOR = 29 * 864e5
const isOld = (form: { tried?: number }) => !!form.tried && Date.now() - form.tried > KNOWN_FOR
const unsure = computed(() => earlier.value?.state === 'unknown' || earlier.value?.state === 'waiting')
// What the first try of this id held, when this page sent it: the same values need no second look once it is known.
const first = shallowRef<{ id: string; held: string } | null>(null)
const holds = () => JSON.stringify(sendValues(selected.value?.fields, values.value))
const same = computed(() => !!first.value && first.value.id === kept.value?.requestId ? first.value.held === holds() : undefined)
watch(selected, () => { earlier.value = null; problem.value = '' })
const apps = useApplications()
const noun = computed(() => props.subject ? inline(props.subject) : t('deNghi'))
function openEarlier(id: string) {
  const { key } = selected.value!
  if (props.subject || apps.value.get(key)?.open) navigate('appCase', { key, id })
  else navigate('track', { id })
}
// Asks what became of the first try. Sending the form again could start it with the values it holds now.
async function askEarlier() {
  const form = kept.value!, { requestId } = form
  const found = await props.callApi<SentResponse>('/requests/sent', { method: 'POST', body: { requestId } })
  if (kept.value !== form || form.requestId !== requestId) return
  if (found.state === 'received' && same.value) return accepted(selected.value!, requestId, String(values.value.title ?? '').trim())
  const old = found.state === 'none' && isOld(form)
  earlier.value = { state: old ? 'old' : found.state, run: found.state === 'received' ? found.process_instance_id : undefined }
  // Let go: the next send of this id is its first.
  if (found.state === 'none' && !old) form.tried = undefined
}
const checkEarlier = () => run('Đang kiểm tra lần gửi trước…', askEarlier)
async function sendAsNew() {
  const form = kept.value!
  if (unsure.value) {
    await checkEarlier()
    if (kept.value !== form || earlier.value?.state !== 'none') return
    // The server let the first try go: the same id is free again, and two presses still make one case.
    await nextTick()
  } else Object.assign(form, { requestId: newId(), tried: undefined })
  earlier.value = null
  return submit()
}
// The send became a case: its form is done, and the person goes on to the list.
async function accepted(sent: ProcessOption, requestId: string, title: string) {
  const { subject, fromWorkflow } = props
  const open = () => here && selected.value?.key === sent.key
  if (open()) earlier.value = null
  // Only the form that was sent: by now another one may be open, or this one started again.
  if (draftOf(sent.key)?.requestId === requestId) newDraft(sent)
  if (open()) {
    preflight.value = null
    loadLessons(sent.id, sent.key)
  }
  await refresh()
  if (open()) {
    if (fromWorkflow) backToWorkflow()
    else navigate('mine')
  }
  if (subject) toast({ title: `Đã gửi ${inline(subject)}${title && ` “${title}”`}`, message: 'Bạn theo dõi ở danh sách.' })
  else toast({ title: `Đã gửi ${t('deNghi')} ${processTitle(sent)}`, message: `Hệ thống đang kiểm tra ${t('hoSo')}, bạn theo dõi ở danh sách.` })
}
const { fields, submit } = useFormSubmit(() => !!props.busy || !selected.value, () => run('Đang gửi…', async () => {
  const sent = selected.value!, { requestId } = kept.value!
  const name = processTitle(sent), title = String(values.value.title ?? '').trim()
  const open = () => here && selected.value?.key === sent.key
  earlier.value = null
  // Sending it again would start a second case if the server has forgotten the first.
  if (isOld(kept.value!)) return askEarlier()
  const form = kept.value!, held = holds(), fresh = !form.tried
  if (fresh) { form.tried = Date.now(); first.value = { id: requestId, held } }
  try {
    await props.callApi('/requests', { method: 'POST', body: { processId: sent.id, requestId, values: sendValues(sent.fields, values.value) } })
  } catch (e) {
    const { code, process_instance_id: run } = (e as ApiError).body ?? {}
    const unclear = isNoAnswer(e) || code === 'start-uncertain' || code === 'start-pending'
    if (!open()) throw new Error(`${unclear ? `Chưa rõ “${name}” đã được nhận chưa` : `Chưa gửi được “${name}”`}, nội dung vẫn còn trong biểu mẫu đó: ${(e as Error)?.message || 'Lỗi không rõ'}`)
    if (unclear) {
      // Two different tries without an answer: either may be the one that arrived.
      if (first.value?.held !== held) first.value = null
      earlier.value = { state: 'unknown' }
      return
    }
    if (code !== 'record-conflict' && code !== 'record-gone') {
      // A first try that was refused holds nothing.
      if (fresh) { form.tried = undefined; first.value = null }
      return onStale(e, sent.id)
    }
    // Refused because the first try held something else.
    if (code === 'record-conflict') first.value = { id: requestId, held: '' }
    earlier.value = typeof run === 'string' ? { state: 'received', run } : { state: code === 'record-gone' ? 'gone' : 'unknown' }
    // The panel says what the refusal says.
    await onStale(e, sent.id).catch(() => {})
    return
  }
  await accepted(sent, requestId, title)
}))

const match = ref<{ ask(): Promise<void> } | null>(null)
const left = (id: string) => { if (id === props.record?.code) match.value?.ask() }
const toCode = () => nextTick(() => toField(props.record!.code))
function fillFrom(row: Record<string, string>) {
  values.value = { ...values.value, ...row }
  toCode()
}
// Files and captures a reload could not keep, until they are added again.
const addAgain = computed(() => selected.value?.fields.filter((f) => f.writable && kept.value?.again?.includes(f.id) && !values.value[f.id]).map((f) => f.name).join(', '))
function leave() {
  const back = (kept.value?.offer?.from ?? kept.value?.from)?.back
  if (kept.value?.offer) answerOffer(selected.value!, false)
  if (back) navigate(back.name, back.params, back.query)
  else if (props.fromWorkflow) backToWorkflow()
  else navigate('catalog')
}
</script>

<template>
  <!-- The floating assistant stands in the corner: the last button must be able to scroll clear of it. -->
  <section :aria-label="send || `Tạo ${t('deNghi')}`" :class="!subject && 'sm:pb-16'">
    <UiPanel v-if="!selected && loaded" :title="`Bạn không được gửi ${t('quyTrinh')} này`">
      <p class="text-fog">{{ T('quyTrinh') }} không có trong danh sách bạn được gửi, hoặc đã ngừng triển khai.</p>
      <template #footer>
        <UiButton @click="navigate('catalog')">Về danh mục {{ t('quyTrinh') }}</UiButton>
      </template>
    </UiPanel>

    <UiPanel v-else-if="selected && kept?.offer" title="Biểu mẫu này đang có nội dung bạn điền dở">
      <p class="max-w-prose text-body text-steel wrap-anywhere">{{ kept.from ? `Nội dung đang điền được tạo từ “${kept.from.title}”. ` : '' }}Nếu {{ kept.offer.from ? `tạo từ “${kept.offer.from.title}”` : 'dùng bản nháp của trợ lý' }}, nội dung đang điền sẽ bị bỏ.</p>
      <div class="mt-4 flex flex-wrap gap-2">
        <UiButton variant="primary" wrap @click="answerOffer(selected, false)">Tiếp tục nội dung đang điền</UiButton>
        <UiButton wrap @click="answerOffer(selected, true)">{{ kept.offer.from ? `Tạo từ “${kept.offer.from.title}”` : 'Dùng bản nháp của trợ lý' }}</UiButton>
      </div>
      <template #footer><UiButton variant="link" @click="leave">Quay lại</UiButton></template>
    </UiPanel>

    <form v-else-if="selected" novalidate @submit.prevent="submit">
      <UiAlert v-if="kept?.notice" id="start-notice" class="mb-4"><DauAi v-if="kept.ai" nhan="AI điền sẵn" class="mr-2" /><NhanAiNgoai v-if="kept.ai && kept.aiExternal" class="mr-2" />{{ kept.notice }}</UiAlert>
      <UiAlert v-if="kept?.from" class="mb-4 wrap-anywhere">
        <p>Tạo từ “{{ kept.from.title }}”. {{ filled ? `Đã điền sẵn: ${filled}. Bạn sửa được trước khi gửi.` : 'Không có mục nào điền sẵn được.' }}</p>
        <UiButton size="sm" class="mt-2" @click="newDraft(selected)">Bỏ và điền từ đầu</UiButton>
      </UiAlert>
      <UiAlert v-if="addAgain" tone="wait" class="mb-4"><p class="wrap-anywhere">Tệp, ảnh, chữ ký và vị trí không giữ được khi tải lại trang. Bạn cần thêm lại: {{ addAgain }}.</p></UiAlert>
      <UiPanel>
        <div class="grid gap-4 md:grid-cols-2"><Fields ref="fields" :key="selected.id" v-model="values" :fields="selected.fields" @upload="upload" @leave="left">
          <template #after="{ field }"><RegisterMatch v-if="record && field.id === record.code" ref="match" :record="record" :definition="selected.id" :fields="selected.fields" :values="values" :call-api="callApi" @choose="fillFrom" @close="toCode" /></template>
        </Fields></div>

        <details class="mt-4 text-small">
          <summary class="w-fit cursor-pointer font-medium text-blue">Nhờ trợ lý AI điền trước</summary>
          <div class="mt-3 flex flex-col gap-2">
          <label for="assist" class="text-small font-medium">Mô tả bằng lời, trợ lý AI điền giúp — bạn kiểm tra lại trước khi gửi</label>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start">
            <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" :class="textarea" class="flex-1"
              placeholder="Mô tả ngắn gọn việc cần xử lý và thời hạn cần có kết quả"></textarea>
            <UiButton :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</UiButton>
          </div>
          <small class="text-micro text-fog">Trợ lý chỉ điền các mục còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
          </div>
        </details>

        <UiAlert v-if="warnings.length" tone="wait" class="mt-5" aria-label="Lưu ý từ các lần trước">
          <h4 class="text-title font-semibold">Lưu ý từ các lần trước</h4>
          <ul class="mt-1.5 list-disc pl-5">
            <li v-for="w in warnings" :key="w.text" class="wrap-anywhere">{{ w.text }} <span class="text-fog">({{ w.count }} lần bị trả về)</span></li>
          </ul>
          <small class="mt-1.5 block text-micro text-steel">Chỉ để bạn tham khảo, {{ t('nguoiDuyet') }} sẽ quyết định.</small>
        </UiAlert>

        <div class="mt-5 flex flex-wrap items-center gap-3">
          <UiButton :disabled="!!busy" @click="check">Kiểm tra trước khi gửi</UiButton>

        </div>
        <aside v-if="preflight" class="mt-4 flex flex-col gap-2 rounded-card border border-ash p-4" aria-live="polite" aria-label="Kết quả kiểm tra bản nháp">
          <h4 class="flex flex-wrap items-center gap-2 text-title font-semibold">
            <UiBadge :tone="toneOf('preflight', preflight)">
              {{ preflight.missing.length ? 'Cần bổ sung thông tin' : (VERDICT_LABEL[preflight.verdict] ?? 'Kết quả kiểm tra') }}
            </UiBadge>
            <NhanAiNgoai v-if="preflight.ai?.aiNgoai" />
          </h4>
          <p v-if="preflight.missing.length">Bạn bổ sung <a class="text-blue underline" :href="`#f-${preflight.missing[0].id}`" @click.prevent="toField(preflight.missing[0].id)">{{ preflight.missing[0].name }}</a> trước nhé.</p>
          <ul v-if="preflight.missing.length > 1" class="list-disc pl-5">
            <li v-for="field in preflight.missing.slice(1)" :key="field.id">Còn thiếu: <a class="text-blue underline" :href="`#f-${field.id}`" @click.prevent="toField(field.id)">{{ field.name }}</a></li>
          </ul>
          <p>{{ preflight.review }}</p>
          <ul v-if="preflight.nextSteps.length" class="list-disc pl-5"><li v-for="step in preflight.nextSteps" :key="step">{{ step }}</li></ul>
          <small class="text-micro text-fog">Kết quả áp dụng cho bản nháp hiện tại. {{ T('hoSo') }} được kiểm tra lại sau khi gửi và do {{ t('nguoiDuyet') }} quyết định.</small>
        </aside>
        <div ref="notice">
        <UiAlert v-if="problem" tone="error" class="mt-4"><p class="max-w-prose wrap-anywhere">{{ problem }}</p></UiAlert>
        <UiAlert v-if="earlier" tone="wait" role="alert" class="mt-4">
          <p class="max-w-prose">{{ EARLIER[earlier.state] }} {{ earlier.state === 'none' || same === false ? 'Nội dung đang hiện chưa được gửi.' : 'Nội dung vẫn còn trong biểu mẫu.' }}</p>
          <p v-if="unsure" class="mt-1 max-w-prose">Chậm nhất 10 phút sau lần gửi đó, bấm Kiểm tra lại sẽ biết chắc. {{ capitalize(noun) }} mới chỉ được gửi khi lần trước không được nhận.</p>
          <p v-else-if="earlier.run" class="mt-1 max-w-prose">Gửi mới sẽ có hai {{ noun }}.</p>
          <p v-else-if="earlier.state === 'old'" class="mt-1 max-w-prose">Hãy xem danh sách trước: nếu lần đó đã được nhận, gửi mới sẽ có hai {{ noun }}.</p>
          <div v-if="earlier.state !== 'none'" class="mt-3 flex flex-wrap items-center gap-2">
            <UiButton v-if="unsure" variant="primary" :disabled="!!busy" @click="checkEarlier">Kiểm tra lại</UiButton>
            <UiButton v-if="earlier.run" variant="primary" wrap @click="openEarlier(earlier.run)">Mở {{ noun }} đã gửi</UiButton>
            <UiButton v-if="earlier.state === 'old'" variant="primary" wrap @click="navigate('mine')">Xem danh sách đã gửi</UiButton>
            <UiButton wrap :disabled="!!busy" @click="sendAsNew">Gửi thành {{ noun }} mới</UiButton>
          </div>
        </UiAlert>
        </div>

        <template #footer>
          <UiButton variant="link" class="min-h-10" @click="leave">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy" wrap>{{ send || `Gửi ${t('deNghi')}` }}</UiButton>
        </template>
      </UiPanel>
    </form>
  </section>
</template>
