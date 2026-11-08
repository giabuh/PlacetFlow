<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes and uploading a BPMN with its DMN tables (validated by the BFF). -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { NAVIGATE, RUN, RELOAD } from '../../core/run.js'
import { toast } from '../../ui/toast.js'
import { date, dateTime } from '../../core/format.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiFilePicker from '../../ui/UiFilePicker.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UploadPreview from './UploadPreview.vue'
import TacDong from '../thay-doi/TacDong.vue'
import { processTitle, roleName } from '../../layout/nav.js'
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
const uploading = ref(false)

// A process that declares no managing group (quanLyNhom) can be changed by every process administrator. Until the role
// list arrives the cell stays empty, so a role code never shows before its label.
const managersOf = (row) => {
  if (!row.managers?.length) return 'Mọi quản trị'
  return props.roles ? row.managers.map((r) => roleName(r, props.roles)).join(', ') : ''
}

const load = () => run('Đang tải…', async () => { list.value = await api('/admin/processes') })

// "Tác động" of a row: the running version against the one before (GET /api/thay-doi/:key), in a dialog on this page.
// A process with one version answers 400 with the sentence to show.
const impact = ref(null) // { name, result, error }
const openImpact = (row) => run('Đang tải…', async () => {
  impact.value = { name: processTitle(row), result: null, error: '' }
  try {
    impact.value = { ...impact.value, result: await api(`/thay-doi/${encodeURIComponent(row.key)}`) }
  } catch (e) {
    impact.value = { ...impact.value, error: e?.message || 'Chưa tính được tác động.' }
  }
})

let chosen = 0
// why: payload empties at once and only the latest choice may fill it, so what is previewed is what is deployed.
const choose = async (files) => {
  const mine = ++chosen
  preview.value = null; payload.value = []
  const read = await Promise.all(files.map(async (f) => ({ name: f.name, content: await f.text() })))
  if (mine === chosen) payload.value = read
}
// Summary and the one-BPMN hint for the picker; it only advises, "Xem trước" and the BFF still decide.
const reviewFiles = (files) => {
  const bpmn = files.filter((f) => /\.(bpmn20\.xml|bpmn)$/i.test(f.name)).length, dmn = files.filter((f) => /\.dmn$/i.test(f.name)).length
  const parts = [bpmn && `${bpmn} ${t('quyTrinh')} (BPMN)`, dmn && `${dmn} bảng luật (DMN)`].filter(Boolean)
  return { summary: `${files.length} tệp${parts.length ? ': ' + parts.join(', ') : ''}`, hint: bpmn === 1 ? '' : 'Cần đúng 1 tệp .bpmn20.xml' }
}
const close = () => { uploading.value = false; clear() } // the dialog keeps nothing between openings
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
  close()
  toast({ title: `Đã triển khai ${result.key}`, message: `Luật: ${result.decisions.join(', ')}` })
  // The process runs; only the form cannot open it. Inline and kept until dismissed or the next upload: a toast would be gone
  // before the uploader has read why.
  stripped.value = result.specStripped ?? ''
  list.value = await api('/admin/processes')
})

const columns = [
  { key: 'name', label: 'Tên', primary: true, class: 'w-full min-w-40 wrap-anywhere' },
  { key: 'health', label: 'Tình trạng' },
  { key: 'key', label: `Mã ${t('quyTrinh')}` },
  { key: 'managers', label: 'Nhóm quản lý' },
  { key: 'version', label: 'Phiên bản' },
  { key: 'deployedAt', label: 'Triển khai' },
  { key: 'running', label: 'Đang chạy' },
  { key: 'open', label: 'Thao tác', actions: true },
]

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="`${T('quyTrinh')} đã triển khai`" flush>
      <template #actions>
        <UiButton id="upload-open" @click="uploading = true">Tải tệp BPMN/DMN</UiButton>
        <UiButton variant="primary" @click="navigate('canvas')">Tạo {{ t('quyTrinh') }}</UiButton>
      </template>
      <UiTable :columns="columns" :rows="list" row-key="key" :empty="busy ? 'Đang tải…' : `Chưa có ${t('quyTrinh')} nào.`">
        <template #cell-key="{ row }"><span class="font-mono">{{ row.key }}</span></template>
        <template #cell-name="{ row }"><span class="font-medium">{{ processTitle(row) }}</span></template>
        <template #cell-managers="{ row }"><span class="inline-block max-w-44 whitespace-normal">{{ managersOf(row) }}</span></template>
        <template #cell-deployedAt="{ row }"><span :title="dateTime(row.deployedAt)">{{ date(row.deployedAt) }}</span></template>
        <template #cell-health="{ row }"><UiBadge :tone="processHealth(row).tone">{{ processHealth(row).text }}</UiBadge></template>
        <template #cell-open="{ row }">
          <span class="flex gap-3">
            <UiButton variant="link" @click="navigate('canvasOpen', { key: row.key })">Mở<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
            <UiButton variant="link" :disabled="!!busy" @click="openImpact(row)">Tác động<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
          </span>
        </template>
      </UiTable>
    </UiPanel>
    <UiAlert v-if="stripped" tone="error">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <span class="min-w-0">Đã triển khai nhưng không giữ bản biểu mẫu: {{ stripped }}. {{ T('quyTrinh') }} này vẫn mở và sửa được trên khung vẽ.</span>
        <UiButton variant="link" @click="stripped = ''">Đóng</UiButton>
      </div>
    </UiAlert>
    <UiDialog :open="uploading" wide :title="`Triển khai ${t('quyTrinh')}`" description="Tải lên 1 tệp .bpmn20.xml và các tệp .dmn của nó." :info="!!preview"
      confirm-label="Xem trước" :confirm-disabled="!payload.length" :busy="!!busy" @close="close" @confirm="check">
      <UploadPreview v-if="preview" :result="preview" :busy="!!busy" @deploy="upload" @cancel="clear" />
      <div v-else class="flex flex-col gap-2">
        <UiFilePicker id="process-files" :key="inputKey" multiple accept=".xml,.dmn" :label="`Chọn tệp ${t('quyTrinh')}`" :review="reviewFiles" @files="choose" />
        <small class="text-micro text-fog">Hệ thống kiểm tra tệp trước khi triển khai: không nhận script, lớp Java hay biểu thức tùy ý. {{ T('hoSo') }} đang chạy giữ luật cũ.</small>
      </div>
    </UiDialog>
    <UiDialog :open="!!impact" wide info :title="impact ? `Tác động: ${impact.name}` : ''" description="Phiên bản đang chạy so với phiên bản trước." @close="impact = null">
      <UiAlert v-if="impact?.error" tone="wait">{{ impact.error }}</UiAlert>
      <TacDong v-else-if="impact?.result" :result="impact.result" canvas-link />
      <p v-else class="text-fog" role="status">Đang tính…</p>
    </UiDialog>
  </div>
</template>
