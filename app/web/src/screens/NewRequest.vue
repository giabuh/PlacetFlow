<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request: any deployed process shows up here, its form comes from the BPMN file. -->
<script setup>
import { ref, watch, inject } from 'vue'
import { api } from '../api.js'
import { mergeDraft } from '../assistance.js'
import { RUN, REFRESH } from '../run.js'
import { VERDICT_LABEL, toneOf } from '../ui/status.js'
import { area } from '../ui/classes.js'
import Fields from '../Fields.vue'
import UiPanel from '../ui/UiPanel.vue'
import UiButton from '../ui/UiButton.vue'
import UiBadge from '../ui/UiBadge.vue'

defineProps({ processes: { type: Array, required: true }, busy: String })
const emit = defineEmits(['submitted'])
const run = inject(RUN)
const refresh = inject(REFRESH)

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

async function checkDraft() {
  const processId = selected.value.id
  const snapshot = JSON.stringify(values.value)
  const result = await api('/agent/preflight', { method: 'POST', body: { processId, values: JSON.parse(snapshot) } })
  if (selected.value?.id === processId && JSON.stringify(values.value) === snapshot) preflight.value = result
}

const check = () => run('Đang kiểm tra hồ sơ…', checkDraft)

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
  selected.value = null
  await refresh()
  emit('submitted')
})
</script>

<template>
  <section aria-label="Tạo đề nghị">
    <div v-if="!selected" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <button v-for="p in processes" :key="p.id" type="button"
        class="flex cursor-pointer flex-col items-start gap-3 rounded-card border border-ash bg-canvas p-4 text-left hover:bg-paper" @click="pick(p)">
        <span class="grid size-8 place-items-center rounded-button bg-blue-tint font-semibold text-blue" aria-hidden="true">{{ p.name[0] }}</span>
        <span class="text-title font-semibold">{{ p.name }}</span>
        <span class="text-small text-fog">{{ p.fields.length }} trường · {{ p.key }}</span>
      </button>
      <p v-if="!processes.length && !busy" class="text-fog">Chưa có quy trình nào được triển khai.</p>
    </div>

    <form v-else @submit.prevent="submit">
      <UiPanel :title="selected.name" description="Mẫu đề nghị">
        <div class="flex flex-col gap-2 rounded-lg bg-paper-soft p-4">
          <label for="assist" class="text-small font-medium">Mô tả bằng lời, trợ lý AI điền giúp — bạn kiểm tra lại trước khi gửi</label>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start">
            <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" :class="area" class="flex-1"
              placeholder="Ví dụ: Ngân hàng cần giấy xác nhận đang học để vay vốn, thứ Sáu em phải nộp"></textarea>
            <UiButton :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</UiButton>
          </div>
          <small class="text-micro text-fog">Trợ lý chỉ điền các trường còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
        </div>

        <div class="mt-5 grid gap-4 md:grid-cols-2"><Fields v-model="values" :fields="selected.fields" @upload="upload" /></div>

        <div class="mt-5 flex flex-wrap items-center gap-3">
          <UiButton :disabled="!!busy" @click="check">Kiểm tra trước khi gửi</UiButton>
          <small class="text-small text-fog">Kiểm tra điều kiện và thông tin còn thiếu trước khi tạo hồ sơ.</small>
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
          <small class="text-micro text-fog">Kết quả áp dụng cho bản nháp hiện tại. Hồ sơ được kiểm tra lại sau khi gửi và do cán bộ quyết định.</small>
        </aside>

        <template #footer>
          <UiButton variant="link" @click="selected = null">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy">Gửi đề nghị</UiButton>
        </template>
      </UiPanel>
    </form>
  </section>
</template>
