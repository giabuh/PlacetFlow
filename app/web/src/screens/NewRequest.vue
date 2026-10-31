<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request: any deployed process shows up here, its form comes from the BPMN file. -->
<script setup>
import { ref, watch, inject } from 'vue'
import { api } from '../api.js'
import { mergeDraft } from '../assistance.js'
import { RUN } from '../run.js'
import { VERDICT_LABEL } from '../ui/status.js'
import Fields from '../Fields.vue'

defineProps({ processes: { type: Array, required: true }, busy: String })
const emit = defineEmits(['submitted'])
const run = inject(RUN)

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
  emit('submitted')
})
</script>

<template>
  <section aria-labelledby="h-new">
    <h2 id="h-new" class="sr-only">Tạo đề nghị</h2>
    <div v-if="!selected" class="catalog">
      <button v-for="p in processes" :key="p.id" class="doc-type" @click="pick(p)">
        <span class="doc-name">{{ p.name }}</span>
        <span class="doc-meta">{{ p.fields.length }} trường · {{ p.key }}</span>
      </button>
      <p v-if="!processes.length && !busy">Chưa có quy trình nào được triển khai.</p>
    </div>

    <form v-else class="sheet" @submit.prevent="submit">
      <p class="kicker">Mẫu đề nghị</p>
      <h2>{{ selected.name }}</h2>

      <div class="assist">
        <label for="assist">Mô tả bằng lời, trợ lý AI điền giúp — bạn kiểm tra lại trước khi gửi</label>
        <div class="assist-row">
          <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" placeholder="Ví dụ: Ngân hàng cần giấy xác nhận đang học để vay vốn, thứ Sáu em phải nộp"></textarea>
          <button type="button" :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</button>
        </div>
        <small>Trợ lý chỉ điền các trường còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
      </div>

      <div class="grid"><Fields v-model="values" :fields="selected.fields" @upload="upload" /></div>

      <div class="preflight-control">
        <button type="button" class="secondary" :disabled="!!busy" @click="check">Kiểm tra trước khi gửi</button>
        <small>Kiểm tra điều kiện và thông tin còn thiếu trước khi tạo hồ sơ.</small>
      </div>
      <aside v-if="preflight" class="ai-card preflight" :data-verdict="preflight.verdict" aria-live="polite" aria-label="Kết quả kiểm tra bản nháp">
        <h3>{{ preflight.missing.length ? 'Cần bổ sung thông tin' : (VERDICT_LABEL[preflight.verdict] ?? 'Kết quả kiểm tra') }}</h3>
        <p v-if="preflight.missing.length">Bạn bổ sung <a :href="`#f-${preflight.missing[0].id}`">{{ preflight.missing[0].name }}</a> trước nhé.</p>
        <ul v-if="preflight.missing.length > 1">
          <li v-for="field in preflight.missing.slice(1)" :key="field.id">Còn thiếu: <a :href="`#f-${field.id}`">{{ field.name }}</a></li>
        </ul>
        <p>{{ preflight.review }}</p>
        <ul v-if="preflight.nextSteps.length"><li v-for="step in preflight.nextSteps" :key="step">{{ step }}</li></ul>
        <small>Kết quả áp dụng cho bản nháp hiện tại. Hồ sơ được kiểm tra lại sau khi gửi và do cán bộ quyết định.</small>
      </aside>

      <div class="actions">
        <button type="button" class="link" @click="selected = null">Quay lại</button>
        <button type="submit" class="primary" :disabled="!!busy">Gửi đề nghị</button>
      </div>
    </form>
  </section>
</template>
