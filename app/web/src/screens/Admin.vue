<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes and uploading a BPMN with its DMN tables (validated by the BFF). -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../api.js'
import { RUN, RELOAD } from '../run.js'
import { toast } from '../ui/toast.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiButton from '../ui/UiButton.vue'

defineProps({ busy: String })
const run = inject(RUN)

const list = ref([])
const files = ref([])

const load = () => run('Đang tải…', async () => { list.value = await api('/admin/processes') })

const upload = () => run('Đang kiểm tra và triển khai…', async () => {
  const payload = await Promise.all([...files.value].map(async (f) => ({ name: f.name, content: await f.text() })))
  const result = await api('/admin/processes', { method: 'POST', body: { files: payload } })
  toast({ title: `Đã triển khai ${result.key}`, message: `Luật: ${result.decisions.join(', ')}` })
  list.value = await api('/admin/processes')
})

const columns = [
  { key: 'key', label: 'Khóa' },
  { key: 'name', label: 'Tên', primary: true },
  { key: 'version', label: 'Phiên bản' },
  { key: 'deployedAt', label: 'Triển khai' },
  { key: 'running', label: 'Đang chạy' },
]

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <form @submit.prevent="upload">
      <UiPanel title="Triển khai quy trình" description="Tải lên 1 tệp .bpmn20.xml và các tệp .dmn của nó.">
        <div class="flex flex-col gap-2">
          <label for="process-files" class="text-small font-medium">Tệp quy trình</label>
          <input id="process-files" type="file" multiple accept=".xml,.dmn" @change="files = $event.target.files"
            class="w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium hover:file:bg-paper" />
          <small class="text-micro text-fog">Hệ thống kiểm tra tệp trước khi triển khai: không nhận script, lớp Java hay biểu thức tùy ý. Hồ sơ đang chạy giữ luật cũ.</small>
        </div>
        <template #footer>
          <span></span>
          <UiButton type="submit" variant="primary" :disabled="!files.length || !!busy">Kiểm tra và triển khai</UiButton>
        </template>
      </UiPanel>
    </form>

    <UiPanel title="Quy trình đã triển khai" flush>
      <UiTable :columns="columns" :rows="list" row-key="key" :empty="busy ? 'Đang tải…' : 'Chưa có quy trình nào.'">
        <template #cell-key="{ row }"><span class="font-mono">{{ row.key }}</span></template>
        <template #cell-name="{ row }"><span class="font-medium">{{ row.name }}</span></template>
        <template #cell-deployedAt="{ row }">{{ new Date(row.deployedAt).toLocaleString('vi-VN') }}</template>
      </UiTable>
    </UiPanel>
  </div>
</template>
