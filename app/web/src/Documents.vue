<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issued certificates: students see and download their own; CTSV staff see all and may revoke. -->
<script setup>
import { ref, onMounted } from 'vue'
import { api } from './api.js'

const props = defineProps({ staff: { type: Boolean, default: false } })

const STATUS = { 'hop-le': 'Hợp lệ', 'het-han': 'Hết hạn', 'da-thu-hoi': 'Đã thu hồi' }
const docs = ref([])
const error = ref('')
const busy = ref('')
const revoking = ref(null)
const reason = ref('')

async function run(label, fn) {
  error.value = ''
  busy.value = label
  try {
    await fn()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = ''
  }
}

const load = () => run('Đang tải…', async () => { docs.value = await api('/documents') })

const download = (d) => run('Đang tải PDF…', async () => {
  const blob = await api(`/documents/${d.id}/pdf`)
  window.open(URL.createObjectURL(blob), '_blank', 'noopener')
})

function startRevoke(d) {
  revoking.value = d.id
  reason.value = ''
}

const revoke = () => run('Đang thu hồi…', async () => {
  await api(`/documents/${revoking.value}/revoke`, { method: 'POST', body: { reason: reason.value } })
  revoking.value = null
  docs.value = await api('/documents')
})

const day = (t) => new Date(t).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })

onMounted(load)
</script>

<template>
  <section aria-labelledby="h-docs">
    <h2 id="h-docs" class="sr-only">Giấy tờ</h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="busy" class="status" role="status">{{ busy }}</p>
    <p v-if="!docs.length && !busy">{{ props.staff ? 'Chưa cấp giấy nào.' : 'Bạn chưa có giấy xác nhận nào.' }}</p>

    <article v-for="d in docs" :key="d.id" class="row" :class="{ done: d.status !== 'hop-le' }">
      <div>
        <p class="doc-meta">
          Cấp ngày {{ day(d.issued_at) }} · có giá trị đến hết {{ day(d.expires_at) }}
          <template v-if="props.staff"> · {{ d.full_name }} ({{ d.student_id }})</template>
        </p>
        <h3>{{ d.doc_type_label }}</h3>
        <p v-if="props.staff && d.student_changed" class="comment warn">
          Hồ sơ sinh viên đã thay đổi sau khi cấp (không còn đang học hoặc bị kỷ luật): cân nhắc thu hồi.
        </p>
        <div class="doc-actions">
          <button type="button" class="link" :disabled="!!busy" @click="download(d)">Tải PDF</button>
          <button v-if="props.staff && d.status !== 'da-thu-hoi' && revoking !== d.id" type="button" class="link danger"
            :disabled="!!busy" @click="startRevoke(d)">Thu hồi</button>
        </div>
        <form v-if="revoking === d.id" class="revoke" @submit.prevent="revoke">
          <label :for="`reason-${d.id}`">Lý do thu hồi<span class="req" aria-label="bắt buộc">*</span></label>
          <input :id="`reason-${d.id}`" v-model="reason" required maxlength="500" />
          <div class="assist-row">
            <button type="button" class="link" @click="revoking = null">Hủy</button>
            <button type="submit" class="primary" :disabled="!reason.trim() || !!busy">Xác nhận thu hồi</button>
          </div>
        </form>
      </div>
      <span class="stamp" :data-status="STATUS[d.status]">{{ STATUS[d.status] ?? d.status }}</span>
    </article>
  </section>
</template>
