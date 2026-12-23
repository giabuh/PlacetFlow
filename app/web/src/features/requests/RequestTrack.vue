<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tracking of one request (`id` is its processInstanceId): steps done, the current one and those left, and the
     milestones so far. Loads its own timeline; a refusal (403) or an unknown id (404) shows in the shared error. -->
<script setup lang="ts">
import { computed, ref, inject, nextTick, watch, onBeforeUnmount, type PropType } from 'vue'
import type { ProcessCatalogItem, RequestTimelineResponse, TimelineSeal } from '../../../../server/requests/types.ts'
import type { PlannedStep, StepProgress } from '../../../../server/workflow/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import { toneOf, requestStatus } from '../../ui/status.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiStepCards from '../../ui/UiStepCards.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import DeviceValue from './device/DeviceValue.vue'
import { fileUrl } from './device/capture.ts'
import { sendAgain } from './start.ts'
import type { FormFieldView } from './Fields.vue'
import { waitingLine } from './waiting.ts'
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
const props = defineProps({ processes: { type: Array as PropType<Startable[]>, default: () => [] }, processKey: String, origin: String, workflow: String, id: { type: String, required: true }, busy: String, leader: Boolean, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const apps = useApplications()
const app = computed(() => apps.value.get(props.processKey || props.workflow || ''))
const noun = computed(() => nounOf(app.value, t('hoSo')))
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

// A new id clears the page; "Làm mới" keeps the last good timeline on screen, also when the reload fails. A failure
// for an id the route has already left (or after the page closed) is dropped, so its error never shows on another page.
function load(fresh: boolean) {
  const id = props.id
  if (fresh) timeline.value = null
  return run('Đang tải…', async () => {
    try {
      const found = await props.callApi<RequestTimelineResponse>(`/requests/${encodeURIComponent(id)}/timeline`) as TimelineView
      if (props.id === id) timeline.value = found
    } catch (e) {
      if (mounted && props.id === id) throw e
    }
  })
}
watch(() => props.id, () => { load(true) }, { immediate: true })
watch(inject(RELOAD)!, () => { load(false) })

// The button that was pressed goes with the withdrawal: the reader lands on what is true now.
const withdrawn = ref<HTMLElement | null>(null)
async function afterWithdrawal() {
  await load(false)
  await nextTick()
  withdrawn.value?.focus?.()
}

// The way back to the list. App.vue clears the shared error on the route change, so a 403/404 of this request does not
// follow the user; the run keeps the busy lock while the page changes (the button is disabled while busy).
const back = () => run('Đang mở…', async () => props.workflow ? navigate('workbench', {}, { mot: props.workflow, tu: props.origin }) : navigate('mine'))
const supplement = (id: string) => navigate('task', { id }, { tu: 'track', hoSo: props.id, mot: props.workflow, via: props.origin })

// While an automated step runs, progress may come with no position yet.
const hasProgress = (p: StepProgress | null | undefined): p is StepProgress => p?.at != null && p?.of != null
// The seals sit beside the done steps they belong to (hop-den.ts sealsByStep), as a line of badges under the steps.
const sealed = (found: TimelineView) => sealsByStep(found.steps, found.seals).map((seal, i) => seal && { seal, step: found.steps[i] }).filter(Boolean) as { seal: TimelineSeal; step: TrackStep }[]
const orphans = (found: TimelineView): TimelineSeal[] => unmatchedSeals(found.steps, found.seals)
const hasStepSupplement = (found: TimelineView) => Boolean(found.taskId && found.steps.some((s) => s.state === 'current'))
</script>

<template>
  <div class="flex flex-col gap-4">
    <template v-if="timeline">
      <UiPanel :title="timeline.title || timeline.process || T('deNghi')" :description="timeline.title ? timeline.process : undefined">
        <template #actions>
          <UiBadge :tone="toneOf('request', timeline)">{{ requestStatus(timeline) }}</UiBadge>
          <span v-if="hasProgress(timeline.progress) && timeline.progress.of === timeline.steps.length" class="text-small text-fog">Bước {{ timeline.progress.at }}/{{ timeline.progress.of }}</span>
        </template>
        <p v-if="waitingLine(timeline, undefined, noun)" class="mb-3 flex flex-wrap items-center gap-2 text-small">
          <span class="min-w-0 wrap-anywhere">{{ waitingLine(timeline, undefined, noun) }}</span>
          <UiBadge v-if="timeline.overdue" tone="bad">Quá hạn</UiBadge>
        </p>
        <p v-if="timeline.status === 'Đã rút lại'" ref="withdrawn" tabindex="-1" class="max-w-prose focus:outline-none">Bạn đã rút lại {{ noun }} này. Không ai phải xử lý nữa.</p>
        <UiAlert v-if="timeline.paper" id="paper-news" :tone="timeline.paper.revoked ? 'error' : 'info'" class="mb-3">{{ timeline.paper.note }}</UiAlert>
        <UiStepCards v-if="timeline.steps.length" :steps="timeline.steps" :task-id="timeline.taskId" :busy="busy" @supplement="supplement($event)" />
        <UiAlert v-for="o in orphans(timeline)" :key="o.seq" tone="error" class="mt-3">Bản ghi quyết định không khớp: {{ decisionLabel(o.decision) }} lúc {{ dateTime(o.at) }}</UiAlert>
        <ul v-if="sealed(timeline).length" class="mt-3 flex flex-col gap-1.5" aria-label="Bản ghi quyết định">
          <li v-for="x in sealed(timeline)" :key="x.seal.seq" class="flex flex-wrap items-center gap-2 text-small">
            <span class="min-w-0 wrap-anywhere">{{ x.step.name }} · {{ decisionLabel(x.seal.decision) }}</span>
            <UiBadge :tone="sealBadge(x.seal).tone">{{ sealBadge(x.seal).text }}</UiBadge>
            <a v-if="leader" class="text-blue-deep underline" :href="routeOf('hopDenChiTiet', { seq: x.seal.seq })">Xem trong nhật ký quyết định<span class="sr-only">: {{ x.step.name }}</span></a>
          </li>
        </ul>
        <template #footer>
          <div class="flex min-w-0 flex-wrap items-center gap-2">
            <UiButton :disabled="!!busy" @click="back">Quay lại</UiButton>
            <UiButton v-if="app?.open" id="track-open-app" :disabled="!!busy" @click="navigate('appCase', { key: app.key, id })">Mở trong {{ app.name }}</UiButton>
          </div>
          <div v-if="(timeline.taskId && !hasStepSupplement(timeline)) || timeline.documentId || startable || timeline.canWithdraw" class="flex flex-wrap items-center gap-2">
            <WithdrawRequest v-if="timeline.canWithdraw" :id="id" :title="timeline.title || timeline.process || T('deNghi')" :disabled="!!busy" :call-api="callApi" @changed="afterWithdrawal" />
            <UiButton v-if="startable" id="send-again" variant="primary" :disabled="!!busy" @click="correct">{{ timeline.status === 'Đã rút lại' ? `Tạo ${t('deNghi')} mới` : 'Sửa và gửi lại' }}</UiButton>
            <UiButton v-if="timeline.taskId && !hasStepSupplement(timeline)" variant="primary" :disabled="!!busy" @click="supplement(timeline.taskId)">Xử lý</UiButton>
            <template v-if="timeline.documentId">
              <UiButton :disabled="!!busy" @click="downloadPaper">{{ revoked ? 'Tải bản đã thu hồi' : 'Tải PDF' }}</UiButton>
              <UiButton :variant="timeline.taskId || revoked ? 'secondary' : 'primary'" :disabled="!!busy" @click="openPaper">{{ revoked ? 'Xem bản đã thu hồi' : `Xem ${t('vanBan')}` }}</UiButton>
              <BlockedTab v-if="blocked?.id === timeline.documentId" :url="blocked.url" />
            </template>
          </div>
        </template>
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

    <!-- Loading, or the timeline could not be loaded (the reason is in the shared error): the way back stays. -->
    <UiPanel v-else>
      <p class="text-fog">{{ busy ? 'Đang tải…' : `Không hiển thị được ${noun} này.` }}</p>
      <UiButton class="mt-4" :disabled="!!busy" @click="back">Quay lại</UiButton>
    </UiPanel>
  </div>
</template>
