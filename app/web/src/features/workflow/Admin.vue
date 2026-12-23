<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: applications and processes, drafts included, their impact, and the way to both views of the canvas. -->
<script setup lang="ts">
import { computed, ref, inject, watch, onMounted, type PropType } from 'vue'
import type { NhapListResponse } from '../../../../server/canvas/types.ts'
import type { ThayDoiImpactResponse } from '../../../../server/ekg/types.ts'
import type { AdminProcessesResponse, DeadLetterJob, DeadLettersResponse } from '../../../../server/workflow/types.ts'
import { api } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { NAVIGATE, RUN, RELOAD } from '../../core/run.ts'
import { date, dateTime } from '../../core/format.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import TacDong from '../thay-doi/TacDong.vue'
import { processTitle, roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { processHealth } from './admin-health.ts'
import { adminRows, canvasOf, releaseOf, type AdminRow, type StudioRow } from './admin-apps.ts'
import { newDraft, dropNewDraft } from '../canvas/model/session.ts'

type CallApi = <T = unknown>(path: string) => Promise<T>
type LeftoverDraft = { graph: { process: { name?: string } } }
type ServerDraft = NhapListResponse['items'][number]
type ImpactModal = { name: string; result: ThayDoiImpactResponse | null; error: string }
type StuckModal = { key: string; name: string; items: DeadLettersResponse | null; error: string }

// `roles`: /api/roles as App.vue loaded it, null until it arrives.
const props = defineProps({ roles: Array as PropType<RoleCatalogItem[] | null>, username: { type: String, required: true }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!

const deployed = ref<AdminProcessesResponse>([])
const studio = ref<StudioRow[]>([])
const studioError = ref(false)
const list = computed(() => adminRows(deployed.value, studio.value))
const loadDeployed = async () => { deployed.value = await props.callApi<AdminProcessesResponse>('/admin/processes') }
async function loadStudio() {
  studioError.value = false
  try { const found = await props.callApi<StudioRow[]>('/admin/studio'); studio.value = Array.isArray(found) ? found : [] } catch { studioError.value = true }
}
const open = (row: AdminRow, view: 'flow' | 'app') => navigate(...canvasOf(row, view))

// A leftover canvas draft is asked about here, before the canvas opens. Closing the dialog stays on the list.
const leftover = ref<LeftoverDraft | null>(null)
const storage = (() => { try { return localStorage } catch { return null } })()
const create = () => {
  const draft = newDraft(storage!, props.username) as LeftoverDraft | null
  if (draft) leftover.value = draft
  else navigate('canvas')
}
const resume = () => { leftover.value = null; navigate('canvas', {}, { nhap: 'tiep' }) }
const discard = () => { dropNewDraft(storage!, props.username); leftover.value = null; navigate('canvas') }

// A process that declares no managing group (quanLyNhom) can be changed by every process administrator. Until the role
// list arrives the cell stays empty, so a role code never shows before its label.
const managersOf = (row: AdminRow) => {
  if (!row.version) return 'Chỉ bạn'
  if (!row.managers?.length) return 'Mọi quản trị'
  return props.roles ? row.managers.map((r) => roleName(r, props.roles)).join(', ') : ''
}

// Drafts an AI assistant built on the server (Task 13's routes); a failed call just leaves the block out.
const serverDrafts = ref<ServerDraft[]>([])
const loadDrafts = async () => { try { serverDrafts.value = (await props.callApi<NhapListResponse>('/admin/canvas/nhap')).items ?? [] } catch { serverDrafts.value = [] } }
const dropServerDraft = (row: ServerDraft) => run('Đang xóa…', async () => {
  try { await api(`/admin/canvas/nhap/${encodeURIComponent(row.id)}`, { method: 'DELETE' }) } finally { await loadDrafts() }
})

const load = () => Promise.all([loadDrafts(), run('Đang tải…', async () => { await Promise.all([loadDeployed(), loadStudio()]) })])

// "Tác động" of a row: the running version against the one before (GET /api/thay-doi/:key), in a dialog on this page.
// A process with one version answers 400 with the sentence to show.
const impact = ref<ImpactModal | null>(null) // { name, result, error }
const openImpact = (row: AdminRow) => run('Đang tải…', async () => {
  impact.value = { name: processTitle(row), result: null, error: '' }
  try {
    impact.value = { ...impact.value!, result: await api<ThayDoiImpactResponse>(`/thay-doi/${encodeURIComponent(row.key)}`) }
  } catch (e) {
    impact.value = { ...impact.value!, error: (e as Error)?.message || 'Chưa tính được tác động.' }
  }
})

// Stuck automated steps (Flowable dead-letter jobs) of one process: inspect failing step and retry it.
const stuck = ref<StuckModal | null>(null) // { key, name, items, error }
const openStuck = (row: AdminRow) => run('Đang tải…', async () => {
  stuck.value = { key: row.key, name: processTitle(row), items: null, error: '' }
  try {
    stuck.value = { ...stuck.value!, items: await api<DeadLettersResponse>(`/admin/processes/${encodeURIComponent(row.key)}/deadletters`) }
  } catch (e) {
    stuck.value = { ...stuck.value!, error: (e as Error)?.message || 'Chưa đọc được danh sách việc bị kẹt.' }
  }
})
const retryStuck = (job: DeadLetterJob) => run('Đang thử chạy lại…', async () => {
  await api(`/admin/deadletters/${encodeURIComponent(job.id)}/retry`, { method: 'POST', body: {} })
  if (stuck.value) {
    stuck.value = { ...stuck.value, items: await api<DeadLettersResponse>(`/admin/processes/${encodeURIComponent(stuck.value.key)}/deadletters`) }
  }
  await loadDeployed()
})

const columns = [
  { key: 'name', label: 'Tên', primary: true, class: 'w-full min-w-40 wrap-anywhere' },
  { key: 'kind', label: 'Loại' },
  { key: 'health', label: 'Tình trạng' },
  { key: 'managers', label: 'Nhóm quản lý' },
  { key: 'version', label: 'Phiên bản' },
  { key: 'running', label: 'Đang chạy' },
  { key: 'open', label: 'Thao tác', actions: true },
]

const draftColumns = [
  { key: 'ten', label: 'Tên', primary: true, class: 'w-full min-w-40 wrap-anywhere' },
  { key: 'capNhat', label: 'Cập nhật' },
  { key: 'open', label: 'Thao tác', actions: true },
]

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="`Ứng dụng và ${t('quyTrinh')}`" flush>
      <template #actions>
        <UiButton @click="navigate('registers')">Sổ dữ liệu</UiButton>
        <UiButton variant="primary" @click="create">Tạo {{ t('quyTrinh') }}</UiButton>
      </template>
      <UiAlert v-if="studioError" tone="wait" class="m-4">Chưa tải được các bản nháp ứng dụng của bạn. <UiButton variant="link" :disabled="!!busy" @click="loadStudio">Thử lại</UiButton></UiAlert>
      <UiTable :columns="columns" :rows="list" row-key="key" :empty="busy ? 'Đang tải…' : `Chưa có ứng dụng nào. Bấm “Tạo ${t('quyTrinh')}” để vẽ các bước, PlacetFlow tạo sẵn trang làm việc.`">
        <template #cell-name="{ row }">
          <span class="font-medium">{{ processTitle(row) }}</span>
          <span class="block font-mono text-micro text-fog"><span class="sr-only">Mã {{ t('quyTrinh') }} </span>{{ row.key }}</span>
        </template>
        <template #cell-kind="{ row }">
          <span class="block">{{ row.pages === null ? T('quyTrinh') : 'Ứng dụng' }}</span>
          <span v-if="row.pages !== null" class="block text-micro text-fog">{{ row.pages ? `${row.pages} trang tự sắp xếp` : 'Trang tạo sẵn' }}</span>
        </template>
        <template #cell-version="{ row }"><span class="inline-block max-w-44 whitespace-normal md:min-w-24" :class="row.draft && 'text-amber'">{{ releaseOf(row) }}</span><span v-if="row.deployedAt && !row.draft" :title="dateTime(row.deployedAt)" class="block text-micro text-fog">{{ date(row.deployedAt) }}</span></template>
        <template #cell-running="{ row }">{{ row.draft && !row.running ? '—' : row.running }}</template>
        <template #cell-managers="{ row }"><span class="inline-block max-w-44 min-w-36 whitespace-normal">{{ managersOf(row) }}</span></template>
        <template #cell-health="{ row }"><span v-if="row.version === null">—</span><UiBadge v-else :tone="processHealth(row).tone">{{ processHealth(row).text }}</UiBadge></template>
        <template #cell-open="{ row }">
          <span class="flex flex-wrap gap-x-3 gap-y-1 md:min-w-60">
            <UiButton v-if="(row.health?.deadLetters as number) > 0" variant="link" :disabled="!!busy" @click="openStuck(row)">Việc bị kẹt<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
            <UiButton variant="link" @click="open(row, 'flow')">{{ T('quyTrinh') }}<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
            <UiButton variant="link" @click="open(row, 'app')">Giao diện<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
            <UiButton v-if="row.version !== null" variant="link" :disabled="!!busy" @click="openImpact(row)">Tác động<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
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
    <UiDialog :open="!!stuck" wide info :title="stuck ? `Việc tự động bị kẹt: ${stuck.name}` : ''" description="Các bước tự động đã hết lượt thử lại. Khi dịch vụ ổn định, bấm Thử chạy lại để tiếp tục đúng bước đang dừng." @close="stuck = null">
      <UiAlert v-if="stuck?.error" tone="wait">{{ stuck.error }}</UiAlert>
      <p v-else-if="!stuck?.items" class="text-fog" role="status">Đang tải…</p>
      <p v-else-if="!stuck.items.length" class="text-fog">Không còn việc tự động nào bị kẹt.</p>
      <ul v-else class="flex flex-col gap-3">
        <li v-for="j in stuck.items" :key="j.id" class="flex flex-wrap items-start justify-between gap-3 rounded-card border border-ash p-3 text-small">
          <div class="min-w-0 flex-1">
            <p class="font-medium text-charcoal wrap-anywhere">{{ j.title || j.processInstanceId }}</p>
            <p class="text-fog">Bước: <span class="font-medium text-charcoal">{{ j.elementName || j.elementId || 'Tự động' }}</span><span v-if="j.createTime"> · {{ dateTime(j.createTime) }}</span></p>
            <p v-if="j.error" class="mt-1 text-micro text-red-deep wrap-anywhere">{{ j.error }}</p>
          </div>
          <UiButton variant="secondary" :disabled="!!busy" @click="retryStuck(j)">Thử chạy lại</UiButton>
        </li>
      </ul>
    </UiDialog>
  </div>
</template>
