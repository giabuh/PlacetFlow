<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes, their impact, and the way to the canvas. -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { NAVIGATE, RUN, RELOAD } from '../../core/run.js'
import { date, dateTime } from '../../core/format.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import TacDong from '../thay-doi/TacDong.vue'
import { processTitle, roleName } from '../../layout/nav.js'
import { processHealth } from './admin-health.js'
import { newDraft, dropNewDraft } from '../canvas/model/session.js'

// `roles`: /api/roles as App.vue loaded it, null until it arrives.
const props = defineProps({ roles: Array, username: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)

const list = ref([])

// A leftover canvas draft is asked about here, before the canvas opens. Closing the dialog stays on the list.
const leftover = ref(null)
const storage = (() => { try { return localStorage } catch { return null } })()
const create = () => {
  const draft = newDraft(storage, props.username)
  if (draft) leftover.value = draft
  else navigate('canvas')
}
const resume = () => { leftover.value = null; navigate('canvas', {}, { nhap: 'tiep' }) }
const discard = () => { dropNewDraft(storage, props.username); leftover.value = null; navigate('canvas') }

// A process that declares no managing group (quanLyNhom) can be changed by every process administrator. Until the role
// list arrives the cell stays empty, so a role code never shows before its label.
const managersOf = (row) => {
  if (!row.managers?.length) return 'Mọi quản trị'
  return props.roles ? row.managers.map((r) => roleName(r, props.roles)).join(', ') : ''
}

// Drafts an AI assistant built on the server (Task 13's routes); a failed call just leaves the block out.
const serverDrafts = ref([])
const loadDrafts = async () => { try { serverDrafts.value = (await api('/admin/canvas/nhap')).items ?? [] } catch { serverDrafts.value = [] } }
const dropServerDraft = async (row) => {
  try { await api(`/admin/canvas/nhap/${encodeURIComponent(row.id)}`, { method: 'DELETE' }) } catch { /* the list below shows what is left */ }
  await loadDrafts()
}

const load = () => Promise.all([loadDrafts(), run('Đang tải…', async () => { list.value = await api('/admin/processes') })])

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

const draftColumns = [
  { key: 'ten', label: 'Tên', primary: true, class: 'w-full min-w-40 wrap-anywhere' },
  { key: 'capNhat', label: 'Cập nhật' },
  { key: 'open', label: 'Thao tác', actions: true },
]

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="`${T('quyTrinh')} đã triển khai`" flush>
      <template #actions>
        <UiButton variant="primary" @click="create">Tạo {{ t('quyTrinh') }}</UiButton>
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
    <UiPanel v-if="serverDrafts.length" title="Bản nháp từ trợ lý AI" flush>
      <UiTable :columns="draftColumns" :rows="serverDrafts" row-key="id">
        <template #cell-capNhat="{ row }"><span :title="dateTime(row.capNhat)">{{ date(row.capNhat) }}</span></template>
        <template #cell-open="{ row }">
          <span class="flex gap-3">
            <UiButton variant="link" @click="navigate('canvas', {}, { 'ban-nhap': row.id })">Mở trên khung vẽ<span class="sr-only"> {{ row.ten }}</span></UiButton>
            <UiButton variant="link" :disabled="!!busy" @click="dropServerDraft(row)">Xóa<span class="sr-only"> {{ row.ten }}</span></UiButton>
          </span>
        </template>
      </UiTable>
    </UiPanel>
    <UiDialog v-if="leftover" open title="Có bản nháp chưa triển khai" :description="`Bản nháp “${leftover.graph.process.name || `${T('quyTrinh')} chưa đặt tên`}” vẽ dở chưa triển khai. Bỏ bản nháp thì không lấy lại được.`"
      confirm-label="Vẽ tiếp bản nháp" extra-label="Bỏ nháp, tạo mới" @close="leftover = null" @confirm="resume" @extra="discard" />
    <UiDialog :open="!!impact" wide info :title="impact ? `Tác động: ${impact.name}` : ''" description="Phiên bản đang chạy so với phiên bản trước." @close="impact = null">
      <UiAlert v-if="impact?.error" tone="wait">{{ impact.error }}</UiAlert>
      <TacDong v-else-if="impact?.result" :result="impact.result" canvas-link />
      <p v-else class="text-fog" role="status">Đang tính…</p>
    </UiDialog>
  </div>
</template>
