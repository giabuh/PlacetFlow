<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The assistant above a new form (spec §8). Local state, not RUN: RUN locks every button with one busy text and would put a
     failure in the shared error. The description stays in this component and is never written to localStorage. -->
<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { t, T } from '../../terms.js'
import { area } from '../../ui/classes.js'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import { sameWire } from './form-state.js'
import { createRun, formHasContent, PART_LABELS, STATE_LABEL, waitedSeconds, waitingText } from '../shared/assistant.js'
// `show` is for a test: a server render cannot click, so it starts from a given view.
const props = defineProps({ spec: Object, send: { type: Function, required: true }, show: Object })
const emit = defineEmits(['running', 'handoff'])
const MAX = 4000
const opened = ref(Boolean(props.show))
const description = ref('')
const confirming = ref(false)
const view = shallowRef(props.show ?? null)
const waited = ref(props.show?.waited ?? 0)
let run = null
let timer = null
// Each go() and each stop takes a new number, so the tail of a superseded go() (its call answering late) does nothing.
let goId = 0
// The form as it was when the person pressed Gợi ý: the confirm, if any, was about that content.
let askedOver = null
// The action waiting on the confirm that what was typed after a stop may be replaced.
const replacing = shallowRef(null)
const clearTimer = () => { clearInterval(timer); timer = null }
// Leaving mid-run must give the form back: the designer hides it while `running` is true.
onBeforeUnmount(() => {
  if (run && waiting.value) emit('running', false)
  goId++
  run?.stop()
  clearTimer()
})
const status = computed(() => view.value?.status ?? 'idle')
const waiting = computed(() => ['running', 'busy'].includes(status.value))
const hasFailed = computed(() => status.value === 'finished' && view.value.parts.includes('failed'))
const canOpen = computed(() => view.value?.parts?.[0] === 'done')
const canRetry = computed(() => ['part1-failed', 'unavailable', 'limited', 'busy-timeout', 'failed-other', 'stopped'].includes(status.value) || hasFailed.value)
const tooShort = computed(() => description.value.trim().length < 20)
const message = computed(() => ({
  'part1-failed': 'Trợ lý chưa gợi ý được phần đầu. Hãy thử lại hoặc tự điền biểu mẫu.',
  unavailable: 'Trợ lý AI đang không khả dụng. Bạn vẫn điền biểu mẫu bình thường được.',
  limited: 'Trợ lý đang bận. Hãy thử lại sau ít phút.',
  'busy-timeout': 'Trợ lý đang bận. Hãy thử lại sau ít phút.',
  'failed-other': view.value?.message || 'Chưa gợi ý được. Hãy thử lại.',
  stopped: 'Đã dừng. Phần đang chạy không được dùng.',
  finished: hasFailed.value ? 'Trợ lý chưa gợi ý được một số phần. Bạn có thể thử lại hoặc mở phần đã có.' : '',
}[status.value] ?? ''))
function handOff() {
  if (!run) return
  clearTimer()
  emit('running', false)
  emit('handoff', { spec: run.state.spec, notes: run.allNotes(), aiCriteria: run.state.aiCriteria })
  opened.value = false
  view.value = null
}
async function go(step) {
  const mine = ++goId
  const started = Date.now()
  waited.value = 0
  clearTimer()
  timer = setInterval(() => { waited.value = waitedSeconds(Date.now() - started) }, 5000)
  emit('running', true)
  await step()
  if (mine !== goId) return
  clearTimer()
  if (run.state.status === 'finished' && !run.state.parts.includes('failed')) handOff()
  else if (run.state.status !== 'stopped') emit('running', false)
}
function start() {
  confirming.value = false
  askedOver = props.spec
  run = createRun({ description: description.value, send: props.send, onChange: (s) => { view.value = { ...s, parts: [...s.parts] } } })
  go(run.start)
}
const ask = () => { if (formHasContent(props.spec)) confirming.value = true; else start() }
// After a stop or a failed part the form is back on screen: what the person typed since is replaced only once they confirm.
function overTyped(action) {
  if (formHasContent(props.spec) && !sameWire(props.spec, askedOver)) replacing.value = action
  else action()
}
function confirmReplace() {
  const action = replacing.value
  replacing.value = null
  askedOver = props.spec
  action()
}
const retry = () => run && overTyped(() => go(run.retry))
const openPartial = () => overTyped(handOff)
function stop() {
  goId++
  run?.stop()
  clearTimer()
  emit('running', false)
}
// The button goes away on opening, so focus goes on to the description rather than back to the page.
async function openPanel() {
  opened.value = true
  await nextTick()
  document.getElementById('d-assistant-text')?.focus()
}
function close() {
  view.value = null
  opened.value = false
}
</script>

<template>
  <div v-if="!opened">
    <UiButton @click="openPanel">Gợi ý bằng trợ lý</UiButton>
  </div>
  <UiPanel v-else :title="`Gợi ý ${t('quyTrinh')} bằng trợ lý AI`" :description="`Mô tả ${t('quyTrinh')}, trợ lý điền sẵn biểu mẫu để bạn đọc lại, sửa và chạy thử. Trợ lý không triển khai được.`">
    <div v-if="status === 'idle'" class="flex flex-col gap-3">
      <UiField id="d-assistant-text" label="Mô tả" hint="Mô tả được gửi tới mô hình AI mà tổ chức đã cấu hình. Đừng đưa họ tên hay thông tin cá nhân vào.">
        <textarea id="d-assistant-text" :value="description" :class="area" rows="5" :maxlength="MAX"
          :placeholder="`Ví dụ: ${T('nguoiGui')} gửi ${t('deNghi')} mua thiết bị kèm số tiền và báo giá. Trưởng ${t('donVi')} duyệt; trên 20 triệu thì chuyển lên cấp cao hơn.`" @input="description = $event.target.value" />
      </UiField>
      <p class="-mt-2 text-micro text-fog">{{ description.length }}/{{ MAX }} ký tự</p>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton :disabled="tooShort" @click="ask">Gợi ý</UiButton>
        <UiButton variant="link" @click="close">Đóng</UiButton>
      </div>
      <UiDialog :open="confirming" title="Thay nội dung đang có?" description="Khi bản gợi ý xong, nội dung đang có trong biểu mẫu sẽ được thay. Dừng giữa chừng thì nội dung cũ vẫn còn." confirm-label="Gợi ý" @close="confirming = false" @confirm="start" />
    </div>
    <div v-else class="flex flex-col gap-3">
      <ul aria-live="polite" class="flex flex-col gap-1 text-body">
        <li v-for="(label, i) in PART_LABELS()" :key="label">{{ label }}: <strong>{{ STATE_LABEL[view.parts[i]] }}</strong></li>
      </ul>
      <p v-if="waiting" aria-live="polite" class="text-small text-fog">{{ waitingText(waited) }}</p>
      <p v-if="status === 'busy'" aria-live="polite" class="text-small text-fog">Trợ lý đang bận với một yêu cầu khác, đang chờ đến lượt.</p>
      <UiAlert v-if="message" :tone="status === 'stopped' ? 'info' : 'error'">{{ message }}</UiAlert>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton v-if="waiting" @click="stop">Dừng</UiButton>
        <UiButton v-if="canRetry" @click="retry">Thử lại bước này</UiButton>
        <UiButton v-if="!waiting && canOpen" @click="openPartial">Mở phần đã có</UiButton>
        <UiButton v-if="!waiting" variant="link" @click="close">Về biểu mẫu</UiButton>
      </div>
      <UiDialog :open="!!replacing" title="Thay nội dung đang có?" description="Bạn đã sửa biểu mẫu sau lần gợi ý trước. Nội dung đang có trong biểu mẫu sẽ được thay bằng phần trợ lý gợi ý." confirm-label="Thay" @close="replacing = null" @confirm="confirmReplace" />
    </div>
  </UiPanel>
</template>
