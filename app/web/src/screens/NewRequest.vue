<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request for the process `processKey` (route #/quy-trinh/:key); its form comes from the BPMN file. Kept alive by App.vue,
     so a half-filled form survives a visit to another page and is reset only when another process is opened or it is sent. -->
<script setup>
import { ref, watch, inject } from 'vue'
import { api } from '../api.js'
import { t, T } from '../terms.js'
import { mergeDraft } from '../assistance.js'
import { RUN, REFRESH, NAVIGATE } from '../run.js'
import { VERDICT_LABEL, toneOf } from '../ui/status.js'
import { area } from '../ui/classes.js'
import { processTitle } from '../layout/nav.js'
import Fields from '../Fields.vue'
import UiPanel from '../ui/UiPanel.vue'
import UiButton from '../ui/UiButton.vue'
import UiBadge from '../ui/UiBadge.vue'

// `loaded`: the process list has arrived, so a key missing from it means the user may not start that process.
const props = defineProps({ processKey: { type: String, required: true }, processes: { type: Array, required: true }, loaded: Boolean, busy: String })
const run = inject(RUN)
const refresh = inject(REFRESH)
const navigate = inject(NAVIGATE)

const selected = ref(null)
const values = ref({})
const prompt = ref('')
const preflight = ref(null)

watch(values, () => { preflight.value = null }, { deep: true, flush: 'sync' })

function pick(p) {
  selected.value = p
  values.value = {}
  prompt.value = ''
  preflight.value = null
}

// Every refresh brings new process objects: compare by key so the form is kept unless another process is opened.
watch(() => [props.processKey, props.processes], ([key, list]) => {
  if (selected.value?.key === key) return
  const found = list.find((p) => p.key === key)
  if (found) pick(found)
  else selected.value = null
}, { immediate: true })

async function checkDraft() {
  const processId = selected.value.id
  const snapshot = JSON.stringify(values.value)
  const result = await api('/agent/preflight', { method: 'POST', body: { processId, values: JSON.parse(snapshot) } })
  if (selected.value?.id === processId && JSON.stringify(values.value) === snapshot) preflight.value = result
}

const check = () => run(`Đang kiểm tra ${t('hoSo')}…`, checkDraft)

const draft = () => run('Trợ lý AI đang điền…', async () => {
  const processId = selected.value.id
  const filled = await api('/agent/draft', { method: 'POST', body: { processId, text: prompt.value } })
  if (selected.value?.id !== processId) return
  values.value = mergeDraft(values.value, filled)
  await checkDraft()
})

const upload = (event, id) => run('Đang tải tệp…', async () => {
  const file = event.target.files[0]
  if (!file) return
  const { key } = await api('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  values.value = { ...values.value, [id]: key }
})

const submit = () => run('Đang gửi…', async () => {
  await api('/requests', { method: 'POST', body: { processId: selected.value.id, values: values.value } })
  pick(selected.value)
  await refresh()
  navigate('mine')
})
</script>

<template>
  <section :aria-label="`Tạo ${t('deNghi')}`">
    <UiPanel v-if="!selected && loaded" :title="`Bạn không được gửi ${t('quyTrinh')} này`">
      <p class="text-fog">{{ T('quyTrinh') }} không có trong danh sách bạn được gửi, hoặc đã ngừng triển khai.</p>
      <template #footer>
        <UiButton @click="navigate('catalog')">Về danh mục {{ t('quyTrinh') }}</UiButton>
      </template>
    </UiPanel>

    <form v-else-if="selected" @submit.prevent="submit">
      <UiPanel :title="processTitle(selected)" :description="`Mẫu ${t('deNghi')}`">
        <div class="flex flex-col gap-2 rounded-lg bg-paper-soft p-4">
          <label for="assist" class="text-small font-medium">Mô tả bằng lời, trợ lý AI điền giúp — bạn kiểm tra lại trước khi gửi</label>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start">
            <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" :class="area" class="flex-1"
              placeholder="Mô tả ngắn gọn việc cần xử lý và thời hạn cần có kết quả"></textarea>
            <UiButton :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</UiButton>
          </div>
          <small class="text-micro text-fog">Trợ lý chỉ điền các mục còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
        </div>

        <div class="mt-5 grid gap-4 md:grid-cols-2"><Fields v-model="values" :fields="selected.fields" @upload="upload" /></div>

        <div class="mt-5 flex flex-wrap items-center gap-3">
          <UiButton :disabled="!!busy" @click="check">Kiểm tra trước khi gửi</UiButton>
          <small class="text-small text-fog">Kiểm tra điều kiện và thông tin còn thiếu trước khi tạo {{ t('hoSo') }}.</small>
        </div>
        <aside v-if="preflight" class="mt-4 flex flex-col gap-2 rounded-card border border-ash p-4" aria-live="polite" aria-label="Kết quả kiểm tra bản nháp">
          <h4 class="flex flex-wrap items-center gap-2 text-title font-semibold">
            <UiBadge :tone="preflight.missing.length ? 'wait' : toneOf('verdict', preflight.verdict)">
              {{ preflight.missing.length ? 'Cần bổ sung thông tin' : (VERDICT_LABEL[preflight.verdict] ?? 'Kết quả kiểm tra') }}
            </UiBadge>
          </h4>
          <p v-if="preflight.missing.length">Bạn bổ sung <a class="text-blue underline" :href="`#f-${preflight.missing[0].id}`">{{ preflight.missing[0].name }}</a> trước nhé.</p>
          <ul v-if="preflight.missing.length > 1" class="list-disc pl-5">
            <li v-for="field in preflight.missing.slice(1)" :key="field.id">Còn thiếu: <a class="text-blue underline" :href="`#f-${field.id}`">{{ field.name }}</a></li>
          </ul>
          <p>{{ preflight.review }}</p>
          <ul v-if="preflight.nextSteps.length" class="list-disc pl-5"><li v-for="step in preflight.nextSteps" :key="step">{{ step }}</li></ul>
          <small class="text-micro text-fog">Kết quả áp dụng cho bản nháp hiện tại. {{ T('hoSo') }} được kiểm tra lại sau khi gửi và do {{ t('nguoiDuyet') }} quyết định.</small>
        </aside>

        <template #footer>
          <UiButton variant="link" @click="navigate('catalog')">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy">Gửi {{ t('deNghi') }}</UiButton>
        </template>
      </UiPanel>
    </form>
  </section>
</template>
