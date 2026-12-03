<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The assistant that draws the process (spec §8.2): three parts run by the browser so that progress is real. The description
     stays in this component and is never written to localStorage. The parent swaps the graph on `handoff`. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch, type PropType } from 'vue'
import { t } from '../../../core/terms.ts'
import { area } from '../../../ui/classes.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import UiPanel from '../../../ui/UiPanel.vue'
import NhanAiNgoai from '../../../ui/NhanAiNgoai.vue'
import { createRun, PART_LABELS, STATE_LABEL, waitedSeconds, waitingText } from '../model/assistant.ts'
import type { ProcessSpec, ProposalNote, ProposalPart, ProposedWrite, SuggestResponse } from '../model/types.ts'

type PartState = 'todo' | 'doing' | 'done' | 'failed'
type RunStatus = 'idle' | 'running' | 'busy' | 'finished' | 'stopped' | 'part1-failed' | 'unavailable' | 'limited' | 'busy-timeout' | 'failed-other'
type AssistantRunState = {
  status: RunStatus
  parts: PartState[]
  partsAiNgoai: boolean[]
  aiNgoai: boolean
  spec: ProcessSpec | null
  notes: Partial<Record<number, ProposalNote[]>>
  aiCriteria: string[]
  ghi: ProposedWrite[]
  failedAt: number | null
  message: string
}
type AssistantRun = {
  state: AssistantRunState
  start: () => Promise<void>
  retry: () => Promise<void>
  stop: () => void
  allNotes: () => ProposalNote[]
}
type SendSuggest = (body: { description: string; part: ProposalPart; partial?: ProcessSpec }) => Promise<SuggestResponse>

// `start`: a description typed on the start card (already cleaned there); the run starts with it at once, with no confirm.
// `handing`: the parent is placing the handed-off draft on the board; the card keeps its parts and glows until it closes.
const props = defineProps({ send: { type: Function as PropType<SendSuggest>, required: true }, hasContent: Boolean, start: { type: String, default: '' }, handing: Boolean })
// `phase`: 'idle' (the description form), 'working' (a part is running) or 'result' (finished, failed or stopped).
const emit = defineEmits(['handoff', 'close', 'phase'])
const MAX = 4000
const description = ref('')
const confirming = ref(false)
const view = shallowRef<AssistantRunState>(null as unknown as AssistantRunState)
const waited = ref(0)
let run: AssistantRun | null = null
let timer: ReturnType<typeof setInterval> | null = null
// Each go() and each stop takes a new number, so the tail of a superseded go() does nothing.
let goId = 0
const clearTimer = () => { clearInterval(timer!); timer = null }
onBeforeUnmount(() => { goId++; run?.stop(); clearTimer() })

const status = computed(() => view.value?.status ?? 'idle')
const waiting = computed(() => ['running', 'busy'].includes(status.value))
const hasFailed = computed(() => status.value === 'finished' && view.value.parts.includes('failed'))
const canOpen = computed(() => view.value?.parts?.[0] === 'done')
const canRetry = computed(() => ['part1-failed', 'unavailable', 'limited', 'busy-timeout', 'failed-other', 'stopped'].includes(status.value) || hasFailed.value)
const glowing = computed(() => waiting.value || props.handing)
watch(() => (status.value === 'idle' ? 'idle' : waiting.value ? 'working' : 'result'), (p) => emit('phase', p), { immediate: true })
const said = computed(() => { const d = description.value.trim(); return d.length > 90 ? `“${d.slice(0, 90)}…”` : `“${d}”` })
const length = computed(() => description.value.trim().length)
const outside = computed(() => length.value < 20 || length.value > MAX)
const message = computed(() => ({
  'part1-failed': 'Trợ lý chưa gợi ý được phần đầu. Hãy thử lại hoặc tự vẽ trên khung vẽ.',
  unavailable: 'Trợ lý AI đang không khả dụng. Bạn vẫn vẽ trên khung vẽ bình thường được.',
  limited: 'Trợ lý đang bận. Hãy thử lại sau ít phút.',
  'busy-timeout': 'Trợ lý đang bận. Hãy thử lại sau ít phút.',
  'failed-other': view.value?.message || 'Chưa gợi ý được. Hãy thử lại.',
  stopped: 'Đã dừng. Phần đang chạy không được dùng.',
  finished: hasFailed.value ? 'Trợ lý chưa gợi ý được một số phần. Bạn có thể thử lại hoặc mở phần đã có.' : '',
}[status.value as 'part1-failed' | 'unavailable' | 'limited' | 'busy-timeout' | 'failed-other' | 'stopped' | 'finished'] ?? ''))

function handOff() {
  if (!run) return
  clearTimer()
  // The parts stay on the card while the parent places the draft; if that fails, "Mở phần đã có" hands off again.
  emit('handoff', { spec: run.state.spec, notes: run.allNotes(), aiCriteria: run.state.aiCriteria, ghi: run.state.ghi, ...(run.state.aiNgoai && { aiNgoai: true }) })
}
async function go(step: () => Promise<void>) {
  const mine = ++goId
  const started = Date.now()
  waited.value = 0
  clearTimer()
  timer = setInterval(() => { waited.value = waitedSeconds(Date.now() - started) }, 5000)
  await step()
  if (mine !== goId) return
  clearTimer()
  if (run!.state.status === 'finished' && !run!.state.parts.includes('failed')) handOff()
}
function start() {
  confirming.value = false
  run = createRun({ description: description.value, send: props.send, onChange: (s: AssistantRunState) => { view.value = { ...s, parts: [...s.parts], partsAiNgoai: [...s.partsAiNgoai] } } }) as AssistantRun
  go(run.start)
}
const ask = () => { if (props.hasContent) confirming.value = true; else start() }
const retry = () => run && go(run.retry)
function stop() {
  goId++
  run?.stop()
  clearTimer()
}
if (props.start) {
  description.value = props.start
  ask()
}
</script>

<template>
  <div id="c-assistant-card" class="rounded-card" :class="glowing && 'ai-vien'">
  <UiPanel :title="status === 'idle' ? 'Vẽ giúp tôi' : `✦ AI ${glowing ? 'đang vẽ' : 'vẽ'} ${t('quyTrinh')}`"
    :description="status === 'idle' ? 'Mô tả bạn muốn vẽ gì, trợ lý vẽ sẵn bản nháp để bạn xem lại, sửa và chạy thử. Trợ lý không triển khai được.' : said">
    <div v-if="status === 'idle'" class="flex flex-col gap-3">
      <UiField id="c-assistant-text" label="Mô tả" hint="Mô tả được gửi tới mô hình AI mà tổ chức đã cấu hình. Đừng đưa họ tên hay thông tin cá nhân vào.">
        <textarea id="c-assistant-text" :value="description" :class="area" rows="5" :maxlength="MAX" @input="description = ($event.target as HTMLTextAreaElement).value" />
      </UiField>
      <p class="-mt-2 text-micro text-fog">{{ description.length }}/{{ MAX }} ký tự</p>
      <p v-if="description && outside" id="c-assistant-range" class="text-small text-red">Hãy mô tả trong khoảng 20 đến 4000 ký tự</p>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton id="c-assistant-go" :disabled="outside" @click="ask">Vẽ giúp tôi</UiButton>
        <UiButton id="c-assistant-close" variant="link" @click="emit('close')">Đóng</UiButton>
      </div>
    </div>
    <div v-else class="flex flex-col gap-3">
      <ul aria-live="polite" class="flex flex-col gap-1 text-body">
        <li v-for="(label, i) in PART_LABELS()" :key="label" class="flex flex-wrap items-center gap-1.5">
          <span aria-hidden="true" class="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-micro"
            :class="{ done: 'bg-violet text-canvas', doing: 'bg-violet animate-pulse', failed: 'bg-red text-canvas', todo: 'border border-ash' }[view.parts[i]]">{{ { done: '✓', failed: '!' }[view.parts[i] as 'done' | 'failed'] ?? '' }}</span>
          <span>{{ label }}: <strong>{{ STATE_LABEL[view.parts[i]] }}</strong></span>
          <NhanAiNgoai v-if="view.partsAiNgoai?.[i]" />
        </li>
      </ul>
      <p v-if="waiting" aria-live="polite" class="text-small text-fog">{{ waitingText(waited) }}</p>
      <p v-if="status === 'busy'" aria-live="polite" class="text-small text-fog">Trợ lý đang bận với một yêu cầu khác, đang chờ đến lượt.</p>
      <p v-if="handing" aria-live="polite" class="text-small text-violet">✦ Đang đặt các khối lên khung vẽ…</p>
      <UiAlert v-if="message" :tone="status === 'stopped' ? 'info' : 'error'">{{ message }}</UiAlert>
      <div v-if="!handing" class="flex flex-wrap items-center gap-2">
        <UiButton v-if="waiting" id="c-assistant-stop" @click="stop">Dừng</UiButton>
        <UiButton v-if="canRetry" id="c-assistant-retry" @click="retry">Thử lại bước này</UiButton>
        <UiButton v-if="!waiting && canOpen" id="c-assistant-open" @click="handOff">Mở phần đã có</UiButton>
        <UiButton v-if="!waiting" id="c-assistant-back" variant="link" @click="emit('close')">Đóng</UiButton>
      </div>
    </div>
    <UiDialog :open="confirming" title="Thay nội dung đang có?" description="Khi bản vẽ xong, nội dung đang có trên khung vẽ sẽ được thay. Dừng giữa chừng thì nội dung cũ vẫn còn." confirm-label="Vẽ" @close="confirming = false" @confirm="start" />
  </UiPanel>
  </div>
</template>
