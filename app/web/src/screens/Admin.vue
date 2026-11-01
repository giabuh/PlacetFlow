<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes and uploading a BPMN with its DMN tables (validated by the BFF). -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../api.js'
import { t, T } from '../terms.js'
import { RUN, RELOAD } from '../run.js'
import { toast } from '../ui/toast.js'
import { dateTime } from '../format.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiButton from '../ui/UiButton.vue'
import { processTitle, roleName } from '../layout/nav.js'

// `roles`: /api/roles as App.vue loaded it, null until it arrives.
const props = defineProps({ roles: Array, busy: String })
const run = inject(RUN)

const list = ref([])
const files = ref([])

// A process that declares no managing group (quanLyNhom) can be changed by every process administrator. Until the role
// list arrives the cell stays empty, so a role code never shows before its label.
const managersOf = (row) => {
  if (!row.managers?.length) return 'Mọi quản trị'
  return props.roles ? row.managers.map((r) => roleName(r, props.roles)).join(', ') : ''
}

const load = () => run('Đang tải…', async () => { list.value = await api('/admin/processes') })

const upload = () => run('Đang kiểm tra và triển khai…', async () => {
  const payload = await Promise.all([...files.value].map(async (f) => ({ name: f.name, content: await f.text() })))
  // A refusal (wrong files, or a process another group manages) says what failed before the BFF's reason.
  const result = await api('/admin/processes', { method: 'POST', body: { files: payload } })
    .catch((e) => { throw new Error(`Không triển khai được: ${e.message}`) })
  toast({ title: `Đã triển khai ${result.key}`, message: `Luật: ${result.decisions.join(', ')}` })
  // The process runs; only the form cannot open it, and the uploader should know why.
  if (result.specStripped) toast({ title: `${T('quyTrinh')} triển khai không kèm bản thiết kế`, message: result.specStripped })
  list.value = await api('/admin/processes')
})

const columns = [
  { key: 'key', label: 'Khóa' },
  { key: 'name', label: 'Tên', primary: true },
  { key: 'managers', label: 'Nhóm quản lý' },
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
      <UiPanel :title="`Triển khai ${t('quyTrinh')}`" description="Tải lên 1 tệp .bpmn20.xml và các tệp .dmn của nó.">
        <div class="flex flex-col gap-2">
          <label for="process-files" class="text-small font-medium">Tệp {{ t('quyTrinh') }}</label>
          <input id="process-files" type="file" multiple accept=".xml,.dmn" @change="files = $event.target.files"
            class="w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium hover:file:bg-paper" />
          <small class="text-micro text-fog">Hệ thống kiểm tra tệp trước khi triển khai: không nhận script, lớp Java hay biểu thức tùy ý. {{ T('hoSo') }} đang chạy giữ luật cũ.</small>
        </div>
        <template #footer>
          <span></span>
          <UiButton type="submit" variant="primary" :disabled="!files.length || !!busy">Kiểm tra và triển khai</UiButton>
        </template>
      </UiPanel>
    </form>

    <UiPanel :title="`${T('quyTrinh')} đã triển khai`" flush>
      <UiTable :columns="columns" :rows="list" row-key="key" :empty="busy ? 'Đang tải…' : `Chưa có ${t('quyTrinh')} nào.`">
        <template #cell-key="{ row }"><span class="font-mono">{{ row.key }}</span></template>
        <template #cell-name="{ row }"><span class="font-medium">{{ processTitle(row) }}</span></template>
        <template #cell-managers="{ row }"><span class="inline-block min-w-48 whitespace-normal">{{ managersOf(row) }}</span></template>
        <template #cell-deployedAt="{ row }">{{ dateTime(row.deployedAt) }}</template>
      </UiTable>
    </UiPanel>
  </div>
</template>
