<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tracking of one request (`id` is its processInstanceId): steps done, the current one and those left, and the
     milestones so far. Loads its own timeline; a refusal (403) or an unknown id (404) shows in the shared error. -->
<script setup>
import { ref, inject, watch, onBeforeUnmount } from 'vue'
import { api } from '../api.js'
import { RUN, RELOAD, NAVIGATE } from '../run.js'
import { toneOf } from '../ui/status.js'
import UiPanel from '../ui/UiPanel.vue'
import UiStepper from '../ui/UiStepper.vue'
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

// Leaving through a run clears the shared error, so a 403/404 of this request does not follow the user to the list.
// The button is disabled while busy, so no other run is going and this one starts the error afresh.
const back = () => run('Đang mở…', async () => navigate('mine'))

// The BFF's status is the open step's name, 'Hồ sơ đang được xử lý' while an automated step runs, or the outcome.
const RUNNING = 'Hồ sơ đang được xử lý'
function statusLine(t) {
  if (t.done || t.status === RUNNING) return t.status
  if (t.taskId) return `Đang chờ bạn: ${t.status}`
  return `Đang chờ ${t.status}`
}

const FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
// dd/mm/yyyy HH:MM in Vietnam time; '' when the event has no usable timestamp.
function when(at) {
  const date = new Date(at)
  if (!at || Number.isNaN(date.getTime())) return ''
  const part = Object.fromEntries(FORMAT.formatToParts(date).map((p) => [p.type, p.value]))
  return `${part.day}/${part.month}/${part.year} ${part.hour}:${part.minute}`
}
// While an automated step runs, progress may come with no position yet.
const hasProgress = (p) => p?.at != null && p?.of != null
</script>

<template>
  <div class="flex flex-col gap-4">
    <template v-if="timeline">
      <UiPanel :title="timeline.title || timeline.process || 'Đề nghị'" :description="timeline.title ? timeline.process : undefined">
        <div class="flex flex-col gap-4">
          <p class="flex flex-wrap items-center gap-2">
            <UiBadge :tone="toneOf('request', timeline)">{{ statusLine(timeline) }}</UiBadge>
            <span v-if="hasProgress(timeline.progress)" class="text-small text-fog">Bước {{ timeline.progress.at }}/{{ timeline.progress.of }}</span>
          </p>
          <UiStepper :steps="timeline.steps" />
        </div>
        <template #footer>
          <UiButton :disabled="!!busy" @click="back">Quay lại</UiButton>
          <div v-if="timeline.taskId || timeline.documentId" class="flex flex-wrap items-center gap-2">
            <UiButton v-if="timeline.taskId" variant="primary" :disabled="!!busy" @click="navigate('task', { id: timeline.taskId })">Bổ sung</UiButton>
            <UiButton v-if="timeline.documentId" :variant="timeline.taskId ? 'secondary' : 'primary'" :disabled="!!busy" @click="navigate('docs')">Xem văn bản</UiButton>
          </div>
        </template>
      </UiPanel>

      <UiPanel title="Lịch sử xử lý">
        <ol v-if="timeline.events.length" class="flex flex-col gap-3">
          <li v-for="(event, i) in timeline.events" :key="i" class="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
            <time :datetime="event.at" class="shrink-0 text-small text-fog tabular-nums">{{ when(event.at) }}</time>
            <span class="min-w-0 wrap-anywhere">{{ event.text }}</span>
          </li>
        </ol>
        <p v-else class="text-fog">Chưa có mốc nào.</p>
      </UiPanel>
    </template>

    <!-- Loading, or the timeline could not be loaded (the reason is in the shared error): the way back stays. -->
    <UiPanel v-else>
      <p class="text-fog">{{ busy ? 'Đang tải…' : 'Không hiển thị được hồ sơ này.' }}</p>
      <UiButton class="mt-4" :disabled="!!busy" @click="back">Quay lại</UiButton>
    </UiPanel>
  </div>
</template>
