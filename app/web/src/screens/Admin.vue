<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes and uploading a BPMN with its DMN tables (validated by the BFF). -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../api.js'
import { t, T } from '../terms.js'
import { NAVIGATE, RUN, RELOAD } from '../run.js'
import { toast } from '../ui/toast.js'
import { dateTime } from '../format.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiButton from '../ui/UiButton.vue'
import UiAlert from '../ui/UiAlert.vue'
import UiBadge from '../ui/UiBadge.vue'
import UploadPreview from './UploadPreview.vue'
import { processTitle, roleName } from '../layout/nav.js'
import { processHealth } from './admin-health.js'

// `roles`: /api/roles as App.vue loaded it, null until it arrives.
const props = defineProps({ roles: Array, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)

const list = ref([])
const payload = ref([])
const preview = ref(null)
const inputKey = ref(0)
const stripped = ref('')

// A process that declares no managing group (quanLyNhom) can be changed by every process administrator. Until the role
// list arrives the cell stays empty, so a role code never shows before its label.
const managersOf = (row) => {
  if (!row.managers?.length) return 'Mọi quản trị'
  return props.roles ? row.managers.map((r) => roleName(r, props.roles)).join(', ') : ''
}

const load = () => run('Đang tải…', async () => { list.value = await api('/admin/processes') })

let chosen = 0
// why: payload empties at once and only the latest choice may fill it, so what is previewed is what is deployed.
const choose = async (e) => {
  const mine = ++chosen
  preview.value = null; payload.value = []
  const read = await Promise.all([...e.target.files].map(async (f) => ({ name: f.name, content: await f.text() })))
  if (mine === chosen) payload.value = read
}
const clear = () => { chosen++; preview.value = null; payload.value = []; inputKey.value++ }

const check = () => run('Đang kiểm tra…', async () => {
  const sent = payload.value
  const answer = await api('/admin/processes/preview', { method: 'POST', body: { files: sent } })
    .catch((e) => { throw new Error(`Không xem trước được: ${e.message}`) })
  if (payload.value === sent) preview.value = answer // why: files changed while waiting, so the answer is for old files
})

// A failed deploy leaves the preview and the files in place, so the uploader can try again.
const upload = () => run('Đang triển khai…', async () => {
  stripped.value = ''
  // A refusal (wrong files, or a process another group manages) says what failed before the BFF's reason.
  const result = await api('/admin/processes', { method: 'POST', body: { files: payload.value } })
    .catch((e) => { throw new Error(`Không triển khai được: ${e.message}`) })
  clear()
  toast({ title: `Đã triển khai ${result.key}`, message: `Luật: ${result.decisions.join(', ')}` })
  // The process runs; only the form cannot open it. Inline and kept until dismissed or the next upload: a toast would be gone
  // before the uploader has read why.
  stripped.value = result.specStripped ?? ''
  list.value = await api('/admin/processes')
})

const columns = [
  { key: 'name', label: 'Tên', primary: true },
  { key: 'health', label: 'Tình trạng' },
  { key: 'key', label: `Mã ${t('quyTrinh')}` },
  { key: 'managers', label: 'Nhóm quản lý' },
  { key: 'version', label: 'Phiên bản' },
  { key: 'deployedAt', label: 'Triển khai' },
  { key: 'running', label: 'Đang chạy' },
  { key: 'open', label: 'Mở', actions: true },
]

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="`${T('quyTrinh')} đã triển khai`" flush>
      <template #actions>
        <div class="flex flex-wrap gap-2">
          <UiButton @click="navigate('canvas')">Vẽ {{ t('quyTrinh') }} mới</UiButton>
          <UiButton variant="primary" @click="navigate('designer')">Tạo {{ t('quyTrinh') }}</UiButton>
        </div>
      </template>
      <UiTable :columns="columns" :rows="list" row-key="key" :empty="busy ? 'Đang tải…' : `Chưa có ${t('quyTrinh')} nào.`">
        <template #cell-key="{ row }"><span class="font-mono">{{ row.key }}</span></template>
        <template #cell-name="{ row }"><span class="font-medium">{{ processTitle(row) }}</span></template>
        <template #cell-managers="{ row }"><span class="inline-block min-w-36 whitespace-normal">{{ managersOf(row) }}</span></template>
        <template #cell-deployedAt="{ row }">{{ dateTime(row.deployedAt) }}</template>
        <template #cell-health="{ row }"><UiBadge :tone="processHealth(row).tone">{{ processHealth(row).text }}</UiBadge></template>
        <template #cell-open="{ row }"><UiButton variant="link" @click="navigate('designerOpen', { key: row.key })">{{ row.hasSpec ? 'Sửa' : 'Chỉ xem' }}<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
          <UiButton variant="link" class="ml-3" @click="navigate('canvasOpen', { key: row.key })">Khung vẽ<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
        </template>
      </UiTable>
    </UiPanel>
    <UiAlert v-if="stripped" tone="error">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <span class="min-w-0">Đã triển khai nhưng không giữ bản biểu mẫu: {{ stripped }}. {{ T('quyTrinh') }} này mở ở chế độ chỉ xem.</span>
        <UiButton variant="link" @click="stripped = ''">Đóng</UiButton>
      </div>
    </UiAlert>
    <details class="rounded-card border border-ash" :open="!!stripped">
      <summary class="cursor-pointer rounded-card px-3.5 py-3 text-body font-medium text-ink hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue">Tải tệp BPMN/DMN (dành cho người viết tệp)</summary>
      <div class="p-3.5">
        <UploadPreview v-if="preview" :result="preview" :busy="!!busy" @deploy="upload" @cancel="clear" />
        <form v-else @submit.prevent="check">
          <UiPanel :title="`Triển khai ${t('quyTrinh')}`" description="Tải lên 1 tệp .bpmn20.xml và các tệp .dmn của nó.">
            <div class="flex flex-col gap-2">
              <label for="process-files" class="text-small font-medium">Tệp {{ t('quyTrinh') }}</label>
              <input id="process-files" :key="inputKey" type="file" multiple accept=".xml,.dmn" @change="choose"
                class="w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium hover:file:bg-paper" />
              <small class="text-micro text-fog">Hệ thống kiểm tra tệp trước khi triển khai: không nhận script, lớp Java hay biểu thức tùy ý. {{ T('hoSo') }} đang chạy giữ luật cũ.</small>
            </div>
            <template #footer>
              <span></span>
              <UiButton type="submit" variant="secondary" :disabled="!payload.length || !!busy">Xem trước</UiButton>
            </template>
          </UiPanel>
        </form>
      </div>
    </details>
  </div>
</template>
