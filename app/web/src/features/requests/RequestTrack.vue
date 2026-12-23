<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The one page of a request for its sender (`id` is its processInstanceId): where it stands in a sentence with the one action that
     fits, the form when something is asked of them, the steps, what they sent, and the milestones. Loads its own timeline; a refusal
     (403) or an unknown id (404) shows in the shared error. -->
<script setup lang="ts">
import { computed, ref, shallowRef, inject, nextTick, watch, onBeforeUnmount, onMounted, type PropType } from 'vue'
import type { ProcessCatalogItem, RequestTimelineResponse, TaskDetailResponse, TimelineSeal } from '../../../../server/requests/types.ts'
import type { PlannedStep } from '../../../../server/workflow/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, REFRESH, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import type { Tone } from '../../ui/status.ts'
import { dateTime, shortDateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { card } from '../../ui/classes.ts'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiStepCards from '../../ui/UiStepCards.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import ClosedStep from './ClosedStep.vue'
import KeptAnswers from './KeptAnswers.vue'
import TaskDetail from './TaskDetail.vue'
import { loseAnswers } from './step-answers.ts'
import DeviceValue from './device/DeviceValue.vue'
import { fileUrl } from './device/capture.ts'
import { sendAgain } from './start.ts'
import type { FormFieldView } from './Fields.vue'
import { justSent, stateOf } from './state.ts'
import WithdrawRequest from './WithdrawRequest.vue'
import { nounOf, useApplications } from './applications.ts'
import { sealBadge, sealsByStep, unmatchedSeals, decisionLabel } from '../ekg/hop-den.ts'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import { pdfFilename, saveBlob } from '../documents/pdf.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TrackStep = Omit<PlannedStep, 'decision'> & { decision?: 'duyet' | 'tu-choi' | 'bo-sung' }
type TimelineView = Omit<RequestTimelineResponse, 'title' | 'process' | 'steps'> & {
  title?: string
  process?: string
  steps: TrackStep[]
}

// leader: the black box answers leaders and process admins only, so only they get the link to a seal.
// processKey: the case's process, when the caller knows it, for the link into its application. processes: those the person may start.
type Startable = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
const emit = defineEmits<{ title: [of: { id: string; title: string; about: string }] }>()
const props = defineProps({ processes: { type: Array as PropType<Startable[]>, default: () => [] }, processKey: String, origin: String, workflow: String, id: { type: String, required: true }, busy: String, leader: Boolean, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const apps = useApplications()
const app = computed(() => apps.value.get(props.processKey || props.workflow || ''))
const noun = computed(() => nounOf(app.value, t('deNghi')))
const paperIssuedAt = () => timeline.value?.events?.findLast?.((e) => e.text?.startsWith('Đã cấp'))?.at ?? timeline.value?.events?.at(-1)?.at
// The holder's paper opens or downloads here: the Văn bản page is for the groups that issue papers.
const { blocked, open } = useOpenFile()
const revoked = computed(() => !!timeline.value?.paper?.revoked)
const openPaper = () => {
  const id = timeline.value!.documentId!
  return run('Đang mở PDF…', () => open(id, pdfFilename(id, paperIssuedAt(), revoked.value), () => props.callApi<Blob>(`/documents/${id}/pdf`)))
}
const downloadPaper = () => run('Đang tải PDF…', async () => {
  saveBlob(await props.callApi<Blob>(`/documents/${timeline.value!.documentId}/pdf`), pdfFilename(timeline.value!.documentId, paperIssuedAt(), revoked.value))
})

// A file of the sender's own opens without a task.
const openFile = (key: string) => run('Đang mở tệp…', () => open(key, key.split('/').pop()!, () => props.callApi<Blob>(fileUrl(key))))
// The form of a refused or withdrawn request, filled as it was sent, when the person may still start the process.
const startable = computed(() => props.processes.find((p) => p.key === timeline.value?.resend?.definition.split(':')[0]))
const route = inject(ROUTE, null)
function correct() {
  const p = startable.value!, { resend, title, process } = timeline.value!
  sendAgain(p, { id: props.id, title: title || process || p.key, form: resend! }, route?.value ?? { name: 'track', params: { id: props.id }, query: {} })
  if (app.value?.open) navigate('appPage', { key: p.key, page: 'create' })
  else navigate('start', { key: p.key })
}

const timeline = ref<TimelineView | null>(null)
let mounted = true
onBeforeUnmount(() => { mounted = false })
const refresh = inject(REFRESH, null)
const read = () => props.callApi<RequestTimelineResponse>(`/requests/${encodeURIComponent(props.id)}/timeline`) as Promise<TimelineView>

// A new id clears the page; "Làm mới" keeps the last good timeline on screen, also when the reload fails. A failure
// for an id the route has already left (or after the page closed) is dropped, so its error never shows on another page.
function load(fresh: boolean) {
  const id = props.id
  if (fresh) timeline.value = null
  return run('Đang tải…', async () => {
    try {
      const found = await read()
      if (mounted && props.id === id) take(found)
    } catch (e) {
      if (mounted && props.id === id) throw e
    }
  })
}
function take(found: TimelineView) {
  timeline.value = found
  emit('title', { id: props.id, title: found.title || found.process || T('deNghi'), about: [found.title && found.process, found.events[0] && `gửi ${shortDateTime(found.events[0].at)}`].filter(Boolean).join(' · ') })
}
watch(() => props.id, () => { load(true) }, { immediate: true })
watch(inject(RELOAD)!, () => { load(false) })

// While the system works on it the page asks again by itself, for a minute; and when the person comes back to the window. Quietly: a
// failure is left for the next time. The lists elsewhere learn of a change.
let timer: ReturnType<typeof setInterval> | undefined
async function look() {
  const id = props.id, before = timeline.value
  const found = await read().catch(() => null)
  if (!found || !mounted || props.id !== id || timeline.value !== before) return
  take(found)
  if (before && (found.status !== before.status || found.done !== before.done)) refresh?.()
}
watch(() => !!timeline.value?.running, (running) => {
  clearInterval(timer)
  let left = 12
  if (running) timer = setInterval(() => { if (left-- > 0) look(); else clearInterval(timer) }, 5000)
})
const seen = () => { if (document.visibilityState === 'visible' && timeline.value && !timeline.value.done) look() }
onMounted(() => document.addEventListener('visibilitychange', seen))
onBeforeUnmount(() => { clearInterval(timer); document.removeEventListener('visibilitychange', seen) })

const state = computed(() => timeline.value && stateOf(timeline.value, noun.value))
const ICON: Record<Tone, string> = { good: 'circle-check', bad: 'circle-alert', wait: 'undo-2', current: 'hourglass', system: 'hourglass', neutral: 'info' }
const COLOR: Partial<Record<Tone, string>> = { good: 'text-green', bad: 'text-red', wait: 'text-amber', current: 'text-blue' }
// Where the reader lands when what they pressed went away with the state it belonged to.
const said = ref<HTMLElement | null>(null)
async function arrive() {
  await nextTick()
  said.value?.focus?.({ preventScroll: true })
  said.value?.scrollIntoView?.({ block: 'nearest' })
}
// What the person did last on this page, said until they leave it.
const news = ref(justSent.value === props.id ? `Đã gửi ${t('deNghi')}. Kết quả, hoặc điều cần bổ sung, sẽ hiện ở trang này và ở Trang chính.` : '')
justSent.value = ''
watch(() => props.id, () => { news.value = '' })

// What is asked of the sender is answered here.
type Task = InstanceType<typeof TaskDetail>['$props']['task']
const task = shallowRef<Task | null>(null)
const taskProblem = ref('')
async function loadTask(id: string | null) {
  taskProblem.value = ''
  if (!id) { task.value = null; return }
  try {
    const found = await props.callApi<TaskDetailResponse>(`/tasks/${encodeURIComponent(id)}`) as Task
    if (mounted && timeline.value?.taskId === id) task.value = found
  } catch (e) {
    if (mounted && timeline.value?.taskId === id) taskProblem.value = (e as Error)?.message || 'Lỗi không rõ'
  }
}
watch(() => timeline.value?.taskId ?? null, (id, before) => { task.value = null; if (before) loseAnswers(before); loadTask(id) }, { immediate: true })
async function answered() {
  await load(false)
  news.value = `Đã gửi bổ sung. ${T('nguoiDuyet')} sẽ xem lại.`
  arrive()
}

async function afterWithdrawal() {
  news.value = ''
  await load(false)
  arrive()
}
const goBack = () => (props.workflow ? navigate('workbench', {}, { mot: props.workflow, tu: props.origin }) : navigate('mine'))

// The seals belong to the done steps (hop-den.ts sealsByStep).
const sealed = (found: TimelineView) => sealsByStep(found.steps, found.seals).map((seal, i) => seal && { seal, step: found.steps[i] }).filter(Boolean) as { seal: TimelineSeal; step: TrackStep }[]
const orphans = (found: TimelineView): TimelineSeal[] => unmatchedSeals(found.steps, found.seals)
// A seal in order is for whoever audits decisions; one that does not match is for everybody.
const shownSeals = (found: TimelineView) => sealed(found).filter((x) => props.leader || !x.seal.ok)
</script>

<template>
  <div class="flex max-w-portal flex-col gap-4">
    <ClosedStep />
    <KeptAnswers />
    <template v-if="timeline && state">
      <UiAlert v-if="news" id="request-news" tone="good">{{ news }}</UiAlert>
      <UiPanel id="request-state">
        <div class="flex items-start gap-3">
          <UiIcon :name="ICON[state.tone]" class="mt-0.5 size-6" :class="COLOR[state.tone] ?? 'text-steel'" />
          <div ref="said" tabindex="-1" class="min-w-0 flex-1 focus:outline-none">
            <h2 class="font-display text-heading font-bold wrap-anywhere">{{ state.title }}</h2>
            <p v-if="state.quote" class="mt-1 max-w-prose whitespace-pre-line text-title wrap-anywhere">“{{ state.quote }}”</p>
            <p v-if="state.text" class="mt-1 max-w-prose text-steel wrap-anywhere">{{ state.text }}</p>
          </div>
        </div>
        <template v-if="timeline.documentId || startable || timeline.canWithdraw || app?.open" #footer>
          <div class="flex w-full flex-wrap items-center gap-2">
            <template v-if="timeline.documentId">
              <UiButton id="open-paper" :variant="revoked ? 'secondary' : 'primary'" :disabled="!!busy" @click="openPaper">{{ revoked ? 'Xem bản đã thu hồi' : `Xem ${t('vanBan')}` }}</UiButton>
              <UiButton :disabled="!!busy" icon="download" @click="downloadPaper">{{ revoked ? 'Tải bản đã thu hồi' : 'Tải PDF' }}</UiButton>
              <BlockedTab v-if="blocked?.id === timeline.documentId" :url="blocked.url" />
            </template>
            <UiButton v-if="startable" id="send-again" variant="primary" :disabled="!!busy" @click="correct">{{ timeline.status === 'Từ chối' || revoked ? 'Sửa và gửi lại' : `Tạo ${t('deNghi')} mới` }}</UiButton>
            <UiButton v-if="app?.open" id="track-open-app" :disabled="!!busy" @click="navigate('appCase', { key: app.key, id })">Mở trong {{ app.name }}</UiButton>
            <WithdrawRequest v-if="timeline.canWithdraw" :id="id" :title="timeline.title || timeline.process || T('deNghi')" :disabled="!!busy" :call-api="callApi" @changed="afterWithdrawal" />
          </div>
        </template>
      </UiPanel>

      <template v-if="timeline.taskId">
        <TaskDetail v-if="task" :key="task.id" :task="task" in-request :busy="busy" :call-api="callApi" @done="answered" @back="load(false)" />
        <UiAlert v-else-if="taskProblem" tone="error">
          Chưa mở được phần bổ sung: {{ taskProblem }}
          <template #action><UiButton size="sm" :disabled="!!busy" @click="loadTask(timeline.taskId)">Thử lại</UiButton></template>
        </UiAlert>
        <p v-else role="status" class="text-fog">Đang mở phần bổ sung…</p>
      </template>

      <UiPanel v-if="timeline.steps.length" title="Các bước">
        <UiStepCards :steps="timeline.steps" :mine="!!timeline.taskId" class="-mb-5" />
        <UiAlert v-for="o in orphans(timeline)" :key="o.seq" tone="error" class="mt-3">Bản ghi quyết định không khớp: {{ decisionLabel(o.decision) }} lúc {{ dateTime(o.at) }}</UiAlert>
        <ul v-if="shownSeals(timeline).length" class="mt-6 flex flex-col gap-1.5" aria-label="Bản ghi quyết định">
          <li v-for="x in shownSeals(timeline)" :key="x.seal.seq" class="flex flex-wrap items-center gap-2 text-small">
            <span class="min-w-0 wrap-anywhere">{{ x.step.name }} · {{ decisionLabel(x.seal.decision) }}</span>
            <UiBadge :tone="sealBadge(x.seal).tone">{{ sealBadge(x.seal).text }}</UiBadge>
            <a v-if="leader" class="text-blue-deep underline" :href="routeOf('hopDenChiTiet', { seq: x.seal.seq })">Xem trong nhật ký quyết định<span class="sr-only">: {{ x.step.name }}</span></a>
          </li>
        </ul>
      </UiPanel>

      <UiPanel v-if="timeline.sent?.length" id="sent" title="Nội dung đã gửi">
        <dl class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <div v-for="f in timeline.sent" :key="f.id" class="min-w-0" :class="String(f.value).length > 60 && 'sm:col-span-2'">
            <dt class="mb-1 text-small text-steel">{{ f.name }}</dt>
            <dd class="font-medium wrap-anywhere">
              <UiButton v-if="f.id === 'attachment'" variant="quiet" icon="paperclip" :disabled="!!busy" @click="openFile(String(f.value))">{{ String(f.value).split('/').pop() }}</UiButton>
              <DeviceValue v-else-if="f.device" :kind="f.device" :value="String(f.value)" />
              <span v-else class="whitespace-pre-line">{{ f.value }}</span>
              <BlockedTab v-if="blocked && blocked.id === f.value" :url="blocked.url" />
            </dd>
          </div>
        </dl>
      </UiPanel>
      <UiAlert v-else-if="timeline.sent === null" tone="error">
        Chưa đọc được nội dung đã gửi.
        <template #action><UiButton size="sm" :disabled="!!busy" @click="load(false)">Thử lại</UiButton></template>
      </UiAlert>

      <UiDisclosure framed>
        <template #summary>Lịch sử xử lý · {{ timeline.events.length }}</template>

        <ol v-if="timeline.events.length" class="mt-3 flex flex-col gap-3">
          <li v-for="(event, i) in timeline.events" :key="i" class="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
            <time :datetime="event.at" class="shrink-0 text-small text-fog tabular-nums">{{ dateTime(event.at) }}</time>
            <span class="min-w-0 wrap-anywhere">{{ event.text }}</span>
          </li>
        </ol>
        <p v-else class="text-fog">Chưa có mốc nào.</p>
      </UiDisclosure>
    </template>

    <!-- Loading, or the timeline could not be loaded (the reason is in the shared error). -->
    <div v-else-if="busy" role="status" class="flex flex-col gap-3 p-4.5" :class="card"><span class="sr-only">Đang tải…</span><div v-for="n in 3" :key="n" class="h-5 rounded-input bg-paper"></div></div>
    <UiPanel v-else>
      <UiEmpty icon="file-text" :title="`Không hiển thị được ${noun} này.`">
        <template #action><UiButton variant="primary" @click="load(true)">Thử lại</UiButton><UiButton @click="goBack">Về danh sách</UiButton></template>
      </UiEmpty>
    </UiPanel>
  </div>
</template>
