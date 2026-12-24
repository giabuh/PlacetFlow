<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request for the process `processKey` (route #/quy-trinh/:key, and the create page of its application); its form comes from
     the BPMN file. What is typed lives in start.ts, so a half-filled form survives a visit to another page until it is sent. -->
<script setup lang="ts">
import { ref, shallowRef, computed, watch, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, useId, type PropType } from 'vue'
import type { BaiHocCanhBaoResponse } from '../../../../server/ekg/types.ts'
import type { CreateRequestResponse, PreflightResponse, ProcessCatalogItem, SentResponse, UploadFileResponse } from '../../../../server/requests/types.ts'
import { api, kc, type ApiOptions } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { capitalize, config, t, T } from '../../core/terms.ts'
import { newId } from '../../core/id.ts'
import { routeOf } from '../../core/router.ts'
import { diVaoSo } from './cong-khai.ts'
import { wireValues } from './amount.ts'
import { mergeDraft } from './assistance.ts'
import { pathOf, useApplications } from './applications.ts'
import { answerOffer, draftOf, newDraft, offerDraft, openDraft, unfinished, type StartDraft } from './start.ts'
import { justSent } from './state.ts'
import RegisterMatch from './RegisterMatch.vue'
import type { WorkspaceView } from '../../../../server/workspaces/types.ts'
import { layNhap, nhapMoi, type KeptDraft } from '../tro-ly/nhap.ts'
import { RUN, REFRESH, NAVIGATE } from '../../core/run.ts'
import { card, textarea } from '../../ui/classes.ts'
import { processTitle } from '../../layout/nav.ts'
import { inline } from '../workspace/view.ts'
import { toast } from '../../ui/toast.ts'
import { matchingWarnings } from '../bai-hoc/lessons.ts'
import ListProblem from '../../layout/ListProblem.vue'
import Fields from './Fields.vue'
import { useFormSubmit } from './form-submit.ts'
import type { FormFieldView } from './Fields.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'

type ProcessOption = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

// `loaded`: the process list has arrived, so a key missing from it means the user may not start that process.
// record: the register row a new case belongs to, when it has one. send and subject: inside an application, its own words for
// sending a new case and for what a case is.
const props = defineProps({ subject: String, record: Object as PropType<WorkspaceView['record']>, origin: String, fromWorkflow: Boolean, processKey: { type: String, required: true }, processes: { type: Array as PropType<ProcessOption[]>, required: true }, loaded: Boolean, failed: { type: String, default: '' }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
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
const here = ref(true)
onActivated(() => { here.value = true })
onDeactivated(() => { here.value = false })
onBeforeUnmount(() => { here.value = false })
const run = (label: string, fn: () => Promise<unknown>) => runShared(label, async () => {
  const form = kept.value
  problem.value = ''
  try { await fn() } catch (e) {
    if (!here.value || kept.value !== form) throw e
    problem.value = (e as Error)?.message || 'Lỗi không rõ'
  }
  if (!problem.value && !earlier.value && !unmet.value) return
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
// Each new form starts with untouched boxes, also the next one of the same process.
const round = ref(0)
watch(kept, (now, was) => { if (now && was) round.value++ })
const values = computed<Record<string, string>>({ get: () => kept.value?.values ?? {}, set: (next) => { if (kept.value) kept.value.values = next } })
const prompt = computed({ get: () => kept.value?.prompt ?? '', set: (next) => { if (kept.value) kept.value.prompt = next } })
// The conditions of the process that this form does not meet. The person corrects it, or sends it as it is.
const unmet = ref<PreflightResponse | null>(null)
let agreed = false
const filled = computed(() => selected.value?.fields.filter((f) => f.writable && kept.value?.from?.filled.includes(f.id)).map((f) => f.name).join(', '))
watch(values, (now) => emit('values', { ...now }), { deep: true, immediate: true })

watch(values, () => { unmet.value = null; agreed = false }, { deep: true, flush: 'sync' })
const path = computed(() => pathOf(selected.value ?? {}))
// A field is the assistant's until the person changes it.
const byAi = computed(() => Object.entries(kept.value?.byAi ?? {}).filter(([id, value]) => values.value[id] === value).map(([id]) => id))

// "Trước đây hay bị trả lại vì": loaded once when the form opens; a failed load shows nothing, and nothing blocks sending.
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
const textOf = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([id, v]) => [id, String(v)]))
const applyNhap = (p: ProcessOption, nhap: KeptDraft) => offerDraft(p, { values: textOf(nhap.values), prompt: nhap.cau ?? '', ...(nhap.requestId && { requestId: nhap.requestId }),
  notice: 'Trợ lý đã điền sẵn từ bản nháp. Hãy kiểm tra từng ô trước khi gửi.', ai: true, byAi: textOf(nhap.values), aiExternal: !!nhap.aiNgoai })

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

// A form that is missing may be of a process put into use since the list was read: it is read once more before the person is refused.
const looked = ref('')
const looking = ref(false)
watch(() => props.loaded && !props.failed && !props.processes.some((p) => p.key === props.processKey) && looked.value !== props.processKey, async (again) => {
  if (!again) return
  looked.value = props.processKey
  looking.value = true
  try { await refresh() } finally { looking.value = false }
}, { immediate: true })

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

// The rules of the process, asked as part of sending. False: they are not met, or the form changed under the person, and the page says
// so. A check that cannot answer stops nobody: whoever approves looks at the same conditions.
async function meetsRules(form: StartDraft, processId: string): Promise<boolean> {
  if (agreed) return true
  let found: PreflightResponse | null
  try {
    found = await props.callApi<PreflightResponse | null>('/agent/preflight', { method: 'POST', body: { processId, values: wireValues(selected.value!.fields, form.values), rulesOnly: true } })
  } catch (e) {
    if ((e as ApiError).status !== 409) return true
    await onStale(e, processId)
    return false
  }
  // Nobody but the sender could approve it: sending would be refused, so it is not offered either.
  if (found?.blocked) throw new Error(here.value && kept.value === form ? found.blocked : `Chưa gửi “${processTitle(selected.value)}”, nội dung vẫn còn trong biểu mẫu đó: ${found.blocked}`)
  // A supplier who is not in the list is what the sender has just said: the approver reads it, and it stops nobody.
  const known = (reason: string) => { const id = found?.about?.[reason]; return !!id && !form.values[id] && selected.value!.fields.some((f) => f.id === id && f.supplier) }
  if (!found?.rule || found.rule.reasons.every(known)) return true
  found.rule.reasons = found.rule.reasons.filter((r) => !known(r))
  if (!here.value || kept.value !== form) throw new Error(`Chưa gửi “${processTitle(selected.value)}”, nội dung vẫn còn trong biểu mẫu đó: ${found.rule.reasons.join('; ')}`)
  unmet.value = found
  return false
}
function sendAnyway() {
  agreed = true
  unmet.value = null
  submit()
}
// What the rules said about a field stays beside it until its value changes.
const said = ref<{ id: string; value: string; reason: string }[]>([])
const notes = computed(() => {
  const by: Record<string, string> = {}
  for (const s of said.value) if ((values.value[s.id] ?? '') === s.value) by[s.id] = by[s.id] ? `${by[s.id]}. ${s.reason}` : s.reason
  return by
})
watch(kept, (now, was) => { if (now !== was) said.value = [] })
function correct() {
  const { rule, about = {} } = unmet.value!
  const order = selected.value!.fields.map((f) => f.id)
  said.value = rule!.reasons.filter((r) => about[r]).map((r) => ({ id: about[r]!, value: values.value[about[r]!] ?? '', reason: r })).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  if (said.value.length === rule!.reasons.length) unmet.value = null
  const first = said.value[0]?.id ?? selected.value!.fields.find((f) => f.writable)?.id
  if (first) nextTick(() => toField(first))
}

const aiSaid = ref('')
const draft = () => run('Trợ lý AI đang điền…', async () => {
  const p = selected.value!, form = kept.value!
  aiSaid.value = ''
  const filled = await api<Record<string, unknown>>('/agent/draft', { method: 'POST', body: { processId: p.id, text: prompt.value } })
  if (kept.value !== form) return
  const before = form.values
  const written = Object.fromEntries(Object.entries(textOf(filled)).filter(([id]) => !String(before[id] ?? '').trim()))
  form.values = mergeDraft(before, written) as Record<string, string>
  form.byAi = { ...form.byAi, ...written }
  const names = p.fields.filter((f) => f.id in written).map((f) => f.name).join(', ')
  aiSaid.value = names ? `Trợ lý đã điền: ${names}. Bạn kiểm tra lại từng ô.` : 'Trợ lý chưa điền thêm được mục nào. Hãy mô tả rõ hơn hoặc tự điền.'
})

const upload = (event: Event, id: string) => run('Đang tải tệp…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0], form = kept.value
  target.value = ''
  if (!file) return
  let key: string
  try {
    ;({ key } = await api<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } }))
  } catch (e) {
    // Beside the file, when its form is still open.
    if (!here.value || kept.value !== form || !fields.value) throw e
    return fields.value.refuse(id, (e as Error)?.message || 'Chưa tải được tệp. Hãy thử lại.')
  }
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
const holds = () => JSON.stringify(wireValues(selected.value?.fields, values.value))
const same = computed(() => !!first.value && first.value.id === kept.value?.requestId ? first.value.held === holds() : undefined)
watch(selected, () => { earlier.value = null; problem.value = aiSaid.value = '' })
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
  if (found.state === 'received' && same.value) return accepted(selected.value!, requestId, String(values.value.title ?? '').trim(), found.process_instance_id)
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
// The send became a case: its form is done, and the person goes on to its page.
async function accepted(sent: ProcessOption, requestId: string, title: string, id?: string) {
  const { subject, fromWorkflow, origin } = props
  const open = () => here.value && selected.value?.key === sent.key
  if (open()) earlier.value = null
  // Only the form that was sent: by now another one may be open, or this one started again.
  if (draftOf(sent.key)?.requestId === requestId) newDraft(sent)
  if (open()) {
    agreed = false
    aiSaid.value = ''
    loadLessons(sent.id, sent.key)
    if (id) {
      justSent.value = id
      if (!subject && apps.value.get(sent.key)?.open) navigate('appCase', { key: sent.key, id })
      else navigate('track', { id }, fromWorkflow ? { mot: sent.key, tu: origin } : {})
      return refresh()
    }
  }
  await refresh()
  if (open()) navigate('mine')
  if (subject) toast({ title: `Đã gửi ${inline(subject)}${title && ` “${title}”`}`, message: 'Bạn theo dõi ở danh sách.' })
  else toast({ title: `Đã gửi ${t('deNghi')} ${processTitle(sent)}`, message: 'Bạn theo dõi ở danh sách.' })
}
const formId = useId()
const { fields, submit } = useFormSubmit(() => !!props.busy || !selected.value, () => run('Đang gửi…', async () => {
  const sent = selected.value!, form = kept.value!, { requestId } = form
  const name = processTitle(sent)
  const open = () => here.value && selected.value?.key === sent.key
  earlier.value = null
  // Sending it again would start a second case if the server has forgotten the first.
  if (isOld(form)) return askEarlier()
  // A form that was already sent once has passed here.
  if (!form.tried && !await meetsRules(form, sent.id)) return
  const body = wireValues(sent.fields, form.values), held = JSON.stringify(body), fresh = !form.tried
  const title = String(form.values.title ?? '').trim()
  if (fresh) { form.tried = Date.now(); first.value = { id: requestId, held } }
  let made: CreateRequestResponse | null
  try {
    made = await props.callApi<CreateRequestResponse | null>('/requests', { method: 'POST', body: { processId: sent.id, requestId, values: body } })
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
  await accepted(sent, requestId, title, made?.process_instance_id)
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
// The file of the request this form was made from, while nobody changed it.
const oldFile = computed(() => !!kept.value?.from && !!values.value.attachment && kept.value.given.values.attachment === values.value.attachment)
const typing = computed(() => !!selected.value && unfinished().includes(selected.value.key))
function leave() {
  const back = (kept.value?.offer?.from ?? kept.value?.from)?.back
  if (kept.value?.offer) answerOffer(selected.value!, false)
  if (back) navigate(back.name, back.params, back.query)
  else if (props.fromWorkflow) backToWorkflow()
  else navigate('catalog')
}
</script>

<template>
  <section :aria-label="`Tạo ${noun}`" class="max-w-chat-wide">
    <ListProblem v-if="!selected && !loaded && failed" what="biểu mẫu" :failed="failed" :busy="busy" />
    <UiPanel v-else-if="!selected && loaded && !looking">
      <UiEmpty icon="file-text" :title="`Bạn không gửi được ${t('deNghi')} này`" :text="`${T('quyTrinh')} đã ngừng nhận, hoặc không dành cho nhóm của bạn.`">
        <template #action><UiButton :href="routeOf('catalog')">Xem những gì bạn gửi được</UiButton></template>
      </UiEmpty>
    </UiPanel>
    <div v-else-if="!selected" role="status" class="flex flex-col gap-5 p-4.5" :class="card">
      <span class="sr-only">Đang tải biểu mẫu…</span>
      <div v-for="n in 4" :key="n" class="flex flex-col gap-2"><div class="h-4 w-1/3 rounded-input bg-paper"></div><div class="h-10 rounded-input bg-paper"></div></div>
    </div>

    <UiPanel v-else-if="kept?.offer" title="Biểu mẫu này đang có nội dung bạn điền dở">
      <p class="max-w-prose text-body text-steel wrap-anywhere">{{ kept.from ? `Nội dung đang điền được tạo từ “${kept.from.title}”. ` : '' }}Nếu {{ kept.offer.from ? `tạo từ “${kept.offer.from.title}”` : 'dùng bản nháp của trợ lý' }}, nội dung đang điền sẽ bị bỏ.</p>
      <div class="mt-4 flex flex-wrap gap-2">
        <UiButton variant="primary" wrap @click="answerOffer(selected, false)">Tiếp tục nội dung đang điền</UiButton>
        <UiButton wrap @click="answerOffer(selected, true)">{{ kept.offer.from ? `Tạo từ “${kept.offer.from.title}”` : 'Dùng bản nháp của trợ lý' }}</UiButton>
      </div>
      <template #footer><UiButton variant="quiet" @click="leave">Quay lại</UiButton></template>
    </UiPanel>

    <form v-else :id="formId" novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <p v-if="path.people || path.paper" class="text-body text-steel wrap-anywhere">Sau khi gửi: {{ path.people }}{{ path.paper ? `${path.people ? '. Khi được duyệt, bạn' : 'bạn'} nhận ${path.paper}` : '' }}.</p>
      <UiAlert v-if="kept?.notice" id="start-notice"><DauAi v-if="kept.ai" nhan="AI điền sẵn" class="mr-2" /><NhanAiNgoai v-if="kept.ai && kept.aiExternal" class="mr-2" />{{ kept.notice }}</UiAlert>
      <UiAlert v-if="kept?.from" class="wrap-anywhere">
        <p>Tạo từ “{{ kept.from.title }}”. {{ filled ? `Đã điền sẵn: ${filled}. Bạn sửa được trước khi gửi.` : 'Không có mục nào điền sẵn được.' }}</p>
        <UiButton size="sm" class="mt-2" @click="newDraft(selected)">Bỏ và điền từ đầu</UiButton>
      </UiAlert>
      <UiAlert v-if="addAgain" tone="wait"><p class="wrap-anywhere">Tệp, ảnh, chữ ký và vị trí không giữ được khi tải lại trang. Bạn cần thêm lại: {{ addAgain }}.</p></UiAlert>

      <UiDisclosure v-if="config.ai" framed summary="Mô tả bằng lời để AI điền giúp">
        <div class="flex flex-col gap-2">
          <label for="assist" class="text-small text-steel">Viết như nói với đồng nghiệp. Trợ lý chỉ điền ô còn trống, bạn kiểm tra lại trước khi gửi.</label>
          <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" :class="textarea" placeholder="Bạn cần gì, vì sao, số tiền, thời hạn…"></textarea>
          <UiButton class="self-start" :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</UiButton>
        </div>
      </UiDisclosure>
      <p role="status" class="text-small text-steel wrap-anywhere" :class="!aiSaid && 'sr-only'">{{ aiSaid }}</p>

      <UiPanel>
        <div class="flex flex-col gap-5"><Fields ref="fields" :key="`${selected.id} ${round}`" v-model="values" :fields="selected.fields" :definition="selected.id" :call-api="callApi" :by-ai="byAi" :notes="notes" :old-file="oldFile" @upload="upload" @leave="left">
          <template #after="{ field }"><RegisterMatch v-if="record && field.id === record.code" ref="match" :record="record" :definition="selected.id" :fields="selected.fields" :values="values" :call-api="callApi" @choose="fillFrom" @close="toCode" /></template>
        </Fields></div>
      </UiPanel>

      <!-- Under the form: it comes and goes with what is chosen, and must not move a box somebody is about to press. -->
      <UiAlert v-if="warnings.length" tone="wait" aria-label="Trước đây hay bị trả lại vì">
        <p class="font-semibold">Trước đây hay bị trả lại vì:</p>
        <ul class="list-disc pl-5">
          <li v-for="w in warnings" :key="w.text" class="wrap-anywhere">{{ w.text }} <span class="text-steel">({{ w.count }} lần)</span></li>
        </ul>
        <p class="mt-1">Đây không phải điều bắt buộc: bạn vẫn gửi được, nhưng có thể bị trả lại.</p>
      </UiAlert>

      <div v-if="problem || earlier || unmet" ref="notice" class="flex flex-col gap-4">
        <UiAlert v-if="problem" tone="error"><p class="max-w-prose wrap-anywhere">{{ problem }}</p></UiAlert>
        <UiAlert v-if="unmet" id="unmet" tone="wait" role="alert">
          <p class="font-semibold">Chưa gửi: nội dung này chưa đạt điều kiện.</p>
          <ul class="list-disc pl-5"><li v-for="reason in unmet.rule!.reasons" :key="reason" class="wrap-anywhere">{{ reason }}</li></ul>
          <p v-for="step in unmet.nextSteps" :key="step" class="mt-1 max-w-prose wrap-anywhere">{{ step }}</p>
          <p class="mt-1 max-w-prose">Bạn vẫn gửi được, nhưng dễ bị trả lại hoặc từ chối.</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <UiButton id="unmet-correct" variant="primary" @click="correct">Sửa lại</UiButton>
            <UiButton id="unmet-send" :disabled="!!busy" @click="sendAnyway">Vẫn gửi</UiButton>
          </div>
        </UiAlert>
        <UiAlert v-if="earlier" tone="wait" role="alert">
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

      <UiActionBar narrow :label="`Gửi ${noun}`">
        <template #info>
          <span v-if="fields?.left" class="font-semibold text-red-deep" role="status">Còn {{ fields.left }} mục cần điền hoặc sửa.</span>
          <span v-else-if="typing">Phần đang điền được giữ khi bạn chưa đóng trang.</span>
        </template>
        <UiButton @click="leave">Quay lại</UiButton>
        <UiButton type="submit" :form="formId" variant="primary" :disabled="!!busy" wrap>{{ subject ? 'Gửi' : `Gửi ${t('deNghi')}` }}</UiButton>
      </UiActionBar>
    </form>
  </section>
</template>
