<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tracking of one request (`id` is its processInstanceId): steps done, the current one and those left, and the
     milestones so far. Loads its own timeline; a refusal (403) or an unknown id (404) shows in the shared error. -->
<script setup lang="ts">
import { ref, inject, watch, onBeforeUnmount, type PropType } from 'vue'
import type { RequestTimelineResponse, TimelineSeal } from '../../../../server/requests/types.ts'
import type { PlannedStep, StepProgress } from '../../../../server/workflow/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, RELOAD, NAVIGATE } from '../../core/run.ts'
import { toneOf, requestStatus } from '../../ui/status.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiStepCards from '../../ui/UiStepCards.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import { waitingLine } from './waiting.ts'
import { sealBadge, sealsByStep, unmatchedSeals, decisionLabel } from '../ekg/hop-den.ts'
import { openBlob, pdfFilename, saveBlob } from '../documents/pdf.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TrackStep = Omit<PlannedStep, 'decision'> & { decision?: 'duyet' | 'tu-choi' | 'bo-sung' }
type TimelineView = Omit<RequestTimelineResponse, 'title' | 'process' | 'steps'> & {
  title?: string
  process?: string
  steps: TrackStep[]
}
type VietQrInfo = {
  chuoiQr: string
  qrDataUrl: string
  tenNcc: string
  stk: string
  maNganHang: string
  soTien: number
  noiDung: string
}

// leader: the black box answers leaders and process admins only, so only they get the link to a seal.
const props = defineProps({ id: { type: String, required: true }, busy: String, leader: Boolean, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const paperIssuedAt = () => timeline.value?.events?.findLast?.((e) => e.text?.startsWith('Đã cấp'))?.at ?? timeline.value?.events?.at(-1)?.at
// The holder's paper opens or downloads here: the Văn bản page is for the groups that issue papers.
const openPaper = () => run('Đang mở PDF…', async () => {
  openBlob(await props.callApi<Blob>(`/documents/${timeline.value!.documentId}/pdf`))
})
const downloadPaper = () => run('Đang tải PDF…', async () => {
  saveBlob(await props.callApi<Blob>(`/documents/${timeline.value!.documentId}/pdf`), pdfFilename(timeline.value!.documentId, paperIssuedAt()))
})

const timeline = ref<TimelineView | null>(null)
const vietQr = ref<VietQrInfo | null>(null)
const fmtVnd = (n: number) => `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}đ`
let mounted = true
onBeforeUnmount(() => { mounted = false })

// A new id clears the page; "Làm mới" keeps the last good timeline on screen, also when the reload fails. A failure
// for an id the route has already left (or after the page closed) is dropped, so its error never shows on another page.
function load(fresh: boolean) {
  const id = props.id
  if (fresh) {
    timeline.value = null
    vietQr.value = null
  }
  run('Đang tải…', async () => {
    try {
      const found = await props.callApi<RequestTimelineResponse>(`/requests/${encodeURIComponent(id)}/timeline`) as TimelineView
      if (props.id === id) {
        timeline.value = found
        if (found.done && found.documentId && found.status === 'Đã duyệt') {
          props.callApi<VietQrInfo>(`/requests/${encodeURIComponent(id)}/vietqr`)
            .then((qr) => { if (mounted && props.id === id && qr?.qrDataUrl) vietQr.value = qr })
            .catch(() => { if (mounted && props.id === id) vietQr.value = null })
        } else {
          vietQr.value = null
        }
      }
    } catch (e) {
      if (mounted && props.id === id) throw e
    }
  })
}
watch(() => props.id, () => load(true), { immediate: true })
watch(inject(RELOAD)!, () => load(false))

// The way back to the list. App.vue clears the shared error on the route change, so a 403/404 of this request does not
// follow the user; the run keeps the busy lock while the page changes (the button is disabled while busy).
const back = () => run('Đang mở…', async () => navigate('mine'))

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
          <span v-if="hasProgress(timeline.progress)" class="text-small text-fog">Bước {{ timeline.progress.at }}/{{ timeline.progress.of }}</span>
        </template>
        <p v-if="waitingLine(timeline)" class="mb-3 flex flex-wrap items-center gap-2 text-small">
          <span class="min-w-0 wrap-anywhere">{{ waitingLine(timeline) }}</span>
          <UiBadge v-if="timeline.overdue" tone="bad">Quá hạn</UiBadge>
        </p>
        <UiStepCards :steps="timeline.steps" :task-id="timeline.taskId" :busy="busy" @supplement="navigate('task', { id: $event })" />
        <UiAlert v-for="o in orphans(timeline)" :key="o.seq" tone="error" class="mt-3">Niêm phong không khớp: {{ decisionLabel(o.decision) }} lúc {{ dateTime(o.at) }}</UiAlert>
        <ul v-if="sealed(timeline).length" class="mt-3 flex flex-col gap-1.5" aria-label="Niêm phong quyết định">
          <li v-for="x in sealed(timeline)" :key="x.seal.seq" class="flex flex-wrap items-center gap-2 text-small">
            <span class="min-w-0 wrap-anywhere">{{ x.step.name }} · {{ decisionLabel(x.seal.decision) }}</span>
            <UiBadge :tone="sealBadge(x.seal).tone">{{ sealBadge(x.seal).text }}</UiBadge>
            <a v-if="leader" class="text-blue-deep underline" :href="routeOf('hopDenChiTiet', { seq: x.seal.seq })">Xem niêm phong số {{ x.seal.seq }}</a>
          </li>
        </ul>
        <template #footer>
          <UiButton :disabled="!!busy" @click="back">Quay lại</UiButton>
          <div v-if="(timeline.taskId && !hasStepSupplement(timeline)) || timeline.documentId" class="flex flex-wrap items-center gap-2">
            <UiButton v-if="timeline.taskId && !hasStepSupplement(timeline)" variant="primary" :disabled="!!busy" @click="navigate('task', { id: timeline.taskId })">Bổ sung ngay</UiButton>
            <template v-if="timeline.documentId">
              <UiButton :disabled="!!busy" @click="downloadPaper">Tải PDF</UiButton>
              <UiButton :variant="timeline.taskId ? 'secondary' : 'primary'" :disabled="!!busy" @click="openPaper">Xem {{ t('vanBan') }}</UiButton>
            </template>
          </div>
        </template>
      </UiPanel>

      <UiPanel v-if="vietQr" id="track-vietqr" title="Mã VietQR thanh toán"
        description="Khoản chi đã được phê duyệt hợp lệ. Quét mã VietQR để chuyển khoản đúng số tài khoản nhà cung cấp và số tiền đã duyệt.">
        <div class="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <img :src="vietQr.qrDataUrl" :alt="`Mã VietQR thanh toán cho ${vietQr.tenNcc}`"
            class="size-48 shrink-0 rounded-card border border-ash bg-canvas p-2 object-contain" />
          <dl class="grid flex-1 gap-1.5 text-small">
            <div class="flex flex-wrap gap-2">
              <dt class="text-fog">Nhà cung cấp:</dt>
              <dd class="font-semibold text-charcoal wrap-anywhere">{{ vietQr.tenNcc }}</dd>
            </div>
            <div class="flex flex-wrap gap-2">
              <dt class="text-fog">Số tài khoản:</dt>
              <dd class="font-mono font-semibold text-charcoal">{{ vietQr.stk }} (BIN {{ vietQr.maNganHang }})</dd>
            </div>
            <div class="flex flex-wrap gap-2">
              <dt class="text-fog">Số tiền thanh toán:</dt>
              <dd class="font-semibold text-blue-deep tabular-nums">{{ fmtVnd(vietQr.soTien) }}</dd>
            </div>
            <div class="flex flex-wrap gap-2">
              <dt class="text-fog">Nội dung chuyển khoản:</dt>
              <dd class="text-charcoal wrap-anywhere">{{ vietQr.noiDung }}</dd>
            </div>
          </dl>
        </div>
      </UiPanel>

      <UiPanel title="Lịch sử xử lý">
        <ol v-if="timeline.events.length" class="flex flex-col gap-3">
          <li v-for="(event, i) in timeline.events" :key="i" class="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
            <time :datetime="event.at" class="shrink-0 text-small text-fog tabular-nums">{{ dateTime(event.at) }}</time>
            <span class="min-w-0 wrap-anywhere">{{ event.text }}</span>
          </li>
        </ol>
        <p v-else class="text-fog">Chưa có mốc nào.</p>
      </UiPanel>
    </template>

    <!-- Loading, or the timeline could not be loaded (the reason is in the shared error): the way back stays. -->
    <UiPanel v-else>
      <p class="text-fog">{{ busy ? 'Đang tải…' : `Không hiển thị được ${t('hoSo')} này.` }}</p>
      <UiButton class="mt-4" :disabled="!!busy" @click="back">Quay lại</UiButton>
    </UiPanel>
  </div>
</template>
