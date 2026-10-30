<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes and uploading a BPMN with its DMN tables (validated by the BFF). -->
<script setup>
import { ref, onMounted } from 'vue'
import { api } from './api.js'

const list = ref([])
const files = ref([])
const error = ref('')
const result = ref(null)
const busy = ref(false)

async function load() { list.value = await api('/admin/processes') }

async function upload() {
  error.value = ''
  result.value = null
  busy.value = true
  try {
    const payload = await Promise.all([...files.value].map(async (f) => ({ name: f.name, content: await f.text() })))
    result.value = await api('/admin/processes', { method: 'POST', body: { files: payload } })
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

onMounted(() => load().catch((e) => { error.value = e.message }))
</script>

<template>
  <section class="sheet" aria-labelledby="h-admin">
    <h2 id="h-admin">Quản lý quy trình</h2>
    <form class="assist" @submit.prevent="upload">
      <label for="process-files">Tải lên 1 tệp .bpmn20.xml và các tệp .dmn của nó</label>
      <input id="process-files" type="file" multiple accept=".xml,.dmn" @change="files = $event.target.files" />
      <small>Hệ thống kiểm tra tệp trước khi triển khai: không nhận script, lớp Java hay biểu thức tùy ý. Hồ sơ đang chạy giữ luật cũ.</small>
      <button type="submit" class="primary" :disabled="!files.length || busy">Kiểm tra và triển khai</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="result" class="status" role="status">Đã triển khai {{ result.key }} · luật: {{ result.decisions.join(', ') }}</p>
    <table>
      <thead><tr><th>Khóa</th><th>Tên</th><th>Phiên bản</th><th>Triển khai</th><th>Đang chạy</th></tr></thead>
      <tbody>
        <tr v-for="p in list" :key="p.key">
          <td>{{ p.key }}</td><td>{{ p.name }}</td><td>{{ p.version }}</td>
          <td>{{ new Date(p.deployedAt).toLocaleString('vi-VN') }}</td><td>{{ p.running }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
