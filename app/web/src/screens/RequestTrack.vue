<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tracking of one request (`id` is its processInstanceId): steps done, the current one and those left, and the
     milestones so far. Loads its own timeline; a refusal (403) or an unknown id (404) shows in the shared error. -->
<script setup>
import { ref, inject, watch, onBeforeUnmount } from 'vue'
import { api } from '../api.js'
import { t, T } from '../terms.js'
import { RUN, RELOAD, NAVIGATE } from '../run.js'
import { toneOf, requestStatus } from '../ui/status.js'
import { dateTime } from '../format.js'
import UiPanel from '../ui/UiPanel.vue'
import UiStepCards from '../ui/UiStepCards.vue'
import FlowDiagram from '../ui/FlowDiagram.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiButton from '../ui/UiButton.vue'

const props = defineProps({ id: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)

const timeline = ref(null)
let mounted = true
onBeforeUnmount(() => { mounted = false })

// A new id clears the page; "Làm mới" keeps the last good timeline on screen, also when the reload fails. A failure
// for an id the route has already left (or after the page closed) is dropped, so its error never shows on another page.
function load(fresh) {
  const id = props.id
  if (fresh) timeline.value = null
  run('Đang tải…', async () => {
    try {
      const found = await api(`/requests/${encodeURIComponent(id)}/timeline`)
      if (props.id === id) timeline.value = found
    } catch (e) {
      if (mounted && props.id === id) throw e
    }
  })
}
watch(() => props.id, () => load(true), { immediate: true })
watch(inject(RELOAD), () => load(false))

// The way back to the list. App.vue clears the shared error on the route change, so a 403/404 of this request does not
// follow the user; the run keeps the busy lock while the page changes (the button is disabled while busy).
const back = () => run('Đang mở…', async () => navigate('mine'))

// While an automated step runs, progress may come with no position yet.
const hasProgress = (p) => p?.at != null && p?.of != null

// None while an automated step runs or after the end (spec 7.9). While the requester is to supplement, the open step is the
// supplement task, which this graph keeps.
const currentStep = (found) => found.steps.find((s) => s.state === 'current')?.id ?? null

// The four kinds of box the diagram draws (FlowDiagram), each with its own outline as well as colour.
const LEGEND = [
  { label: 'Bước đang dừng', mark: 'rounded-sm border-blue bg-blue-tint' },
  { label: 'Hệ thống tự động', mark: 'rounded-sm border-dashed border-steel bg-canvas' },
  { label: T('nguoiDuyet'), mark: 'rounded-sm border-charcoal bg-canvas' },
  { label: 'Cổng điều kiện', mark: 'rotate-45 border-amber bg-amber-tint' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <template v-if="timeline">
      <UiPanel :title="timeline.title || timeline.process || T('deNghi')" :description="timeline.title ? timeline.process : undefined">
        <template #actions>
          <UiBadge :tone="toneOf('request', timeline)">{{ requestStatus(timeline) }}</UiBadge>
          <span v-if="hasProgress(timeline.progress)" class="text-small text-fog">Bước {{ timeline.progress.at }}/{{ timeline.progress.of }}</span>
        </template>
        <div class="flex flex-col gap-4">
          <UiStepCards :steps="timeline.steps" :nodes="timeline.graph?.nodes ?? []" />
          <div v-if="timeline.graph" class="flex flex-col gap-2.5 rounded-card border border-ash bg-paper-soft p-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <ul class="flex flex-wrap gap-x-4 gap-y-1.5 text-small text-steel" aria-label="Chú giải sơ đồ">
                <li v-for="k in LEGEND" :key="k.label" class="flex items-center gap-1.5">
                  <span class="size-3 shrink-0 border-2" :class="k.mark" aria-hidden="true"></span>{{ k.label }}
                </li>
              </ul>
              <span class="text-small font-medium text-fog">Sơ đồ các bước</span>
            </div>
            <FlowDiagram :graph="timeline.graph" :current="currentStep(timeline)" direction="right" />
          </div>
        </div>
        <template #footer>
          <UiButton :disabled="!!busy" @click="back">Quay lại</UiButton>
          <div v-if="timeline.taskId || timeline.documentId" class="flex flex-wrap items-center gap-2">
            <UiButton v-if="timeline.taskId" variant="primary" :disabled="!!busy" @click="navigate('task', { id: timeline.taskId })">Bổ sung</UiButton>
            <UiButton v-if="timeline.documentId" :variant="timeline.taskId ? 'secondary' : 'primary'" :disabled="!!busy" @click="navigate('docs')">Xem {{ t('vanBan') }}</UiButton>
          </div>
        </template>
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
