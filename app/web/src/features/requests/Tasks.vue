<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tasks waiting for the user, filtered by process, AI label and impact level (kept in the route query), bulk approval of the AI-valid
     ones shown, and requests they already passed on. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import type { HandledRequestItem, TaskBatchResponse, TaskSummary } from '../../../../server/requests/types.ts'
import type { GoiYViecResponse } from '../../../../server/tro-ly/types.ts'
import { datTrang, roiTrang } from '../tro-ly/ngu-canh.ts'
import { askAssistant } from '../tro-ly/ask.ts'
import { sapXep, theoThuTu } from '../tro-ly/lam-giup.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, REFRESH, NAVIGATE, ROUTE } from '../../core/run.ts'
import { AI_FILTERS, IMPACT_FILTERS, approveInBatches, batchable, filterQuery, filterTasks, processName, processOptions, readFilter, senderName, type InboxFilterInput } from './inbox.ts'
import { VERDICT_LABEL, IMPACT_LABEL, toneOf } from '../../ui/status.ts'
import { filterRows } from '../../ui/table.ts'
import { toast } from '../../ui/toast.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TaskRow = Omit<TaskSummary, 'title' | 'initiator' | 'aiVerdict'> & { title?: string; initiator?: string | null; aiVerdict?: string | null }
type HandledRow = Omit<HandledRequestItem, 'title' | 'issueError'> & { title?: string; issueError?: string | null }
type GoiYViecHint = { cau: string; nhan: string }

const props = defineProps({ tasks: { type: Array as PropType<TaskRow[]>, required: true }, handled: { type: Array as PropType<HandledRow[]>, required: true }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
// The assistant reads this list as "this page" while it is open.
onMounted(() => datTrang({ loai: 'hop-viec' }))
onBeforeUnmount(() => roiTrang({ loai: 'hop-viec' }))
const emit = defineEmits(['open-task'])
const run = inject(RUN)!
const refresh = inject(REFRESH)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!

const filter = computed(() => readFilter(route.value.query))
const toOptions = (pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }))
const aiOptions = toOptions(AI_FILTERS)
const impactOptions = toOptions(IMPACT_FILTERS)
const options = computed(() => processOptions(props.tasks, filter.value.process))
const setFilter = (change: InboxFilterInput) => navigate('tasks', {}, filterQuery({ ...filter.value, ...change }))
// The assistant's suggested order, while the person keeps it (TheLamGiup.vue); only the view changes.
const filtered = computed(() => theoThuTu(filterTasks(props.tasks, filter.value), sapXep.value?.ids))
const hasFilter = computed(() => !!(filter.value.process || filter.value.buoc || filter.value.ai || filter.value.muc))
const stepLabel = computed(() => {
  if (!filter.value.buoc) return ''
  const hit = props.tasks.find((t) => (!filter.value.process || t.processKey === filter.value.process) && t.taskDefinitionKey === filter.value.buoc)
  return hit?.name || filter.value.buoc
})

// The table's search box is shared, and the same filterRows over the same fields gives exactly the rows the table shows.
const searchFields = (t: TaskRow) => [t.title, senderName(t)]
const query = ref('')
const shown = computed(() => filterRows(filtered.value, query.value, searchFields))

// Only the tasks shown are approved, in calls of at most 100 ids; the BFF skips anything that is not a review step.
// The lists are refreshed even when a later call fails, so the tasks already approved leave the table, and the error
// says how many earlier calls had already approved or skipped.
const validTasks = computed(() => shown.value.filter(batchable))
const approveValid = () => run('Đang duyệt…', async () => {
  let counts: { done: number; skipped: number; unconfirmed?: number }
  try {
    counts = await approveInBatches(validTasks.value.map((t) => t.id),
      (ids) => api<TaskBatchResponse>('/tasks/batch', { method: 'POST', body: { ids, values: { decision: 'duyet' } } }))
  } finally {
    await refresh()
  }
  const { done, skipped, unconfirmed = 0 } = counts
  toast({ title: unconfirmed
    ? `Đã xác nhận duyệt ${done}, chưa xác nhận ${unconfirmed}${skipped ? `, bỏ qua ${skipped}` : ''} — hãy làm mới ${T('hopViec')}`
    : `Đã duyệt ${done}, bỏ qua ${skipped}` })
})

// The assistant's hint ("Có 3 hồ sơ duyệt nhanh được, xem?"), read again when the list changes; no hint on any error.
const goiY = ref<GoiYViecHint | null>(null)
const docGoiY = async () => {
  try { const r = await props.callApi<GoiYViecResponse>('/tro-ly/goi-y-viec?trang=hop-viec') as Partial<GoiYViecHint> | null; goiY.value = r?.cau ? r as GoiYViecHint : null } catch { goiY.value = null }
}
onMounted(docGoiY)
const boSapXep = () => { sapXep.value = null }
watch(() => props.tasks.length, docGoiY)

const taskColumns = [
  { key: 'task', label: T('hoSo'), primary: true },
  { key: 'step', label: 'Bước của tôi' },
  { key: 'sender', label: T('nguoiGui') },
  { key: 'process', label: T('quyTrinh') },
  { key: 'ai', label: 'Gợi ý AI' },
  { key: 'impact', label: 'Tác động' },
  { key: 'action', label: 'Hành động', actions: true },
]
const handledColumns = [
  { key: 'request', label: T('hoSo'), primary: true },
  { key: 'waiting', label: 'Đang chờ' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="goiY || sapXep" class="flex flex-wrap items-center gap-2">
      <button v-if="goiY" id="goi-y-lam-giup" type="button" :disabled="!!busy"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-blue bg-blue-tint px-3 py-1.5 text-small font-semibold text-blue hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-55"
        @click="askAssistant(goiY.cau, { gui: true })"><span aria-hidden="true">✦</span>{{ goiY.nhan }}</button>
      <span v-if="sapXep" class="inline-flex items-center gap-2 rounded-pill bg-paper px-3 py-1 text-micro font-semibold text-violet">
        Đang theo thứ tự trợ lý gợi ý
        <button id="bo-sap-xep" type="button" class="cursor-pointer text-blue hover:underline" @click="boSapXep">Bỏ sắp xếp</button>
      </span>
    </div>
    <UiPanel title="Việc đang chờ" flush>
      <template v-if="validTasks.length" #actions>
        <UiButton variant="primary" size="sm" :disabled="!!busy" @click="approveValid">Duyệt {{ validTasks.length }} {{ t('hoSo') }} hợp lệ</UiButton>
      </template>
      <UiTable v-model:query="query" :columns="taskColumns" :rows="filtered" :search="searchFields" :search-label="`Tìm theo tiêu đề, ${t('nguoiGui')}…`"
        :empty="busy ? 'Đang tải…' : hasFilter && tasks.length ? 'Không có việc nào khớp bộ lọc.' : 'Không có việc nào đang chờ bạn.'">
        <template #toolbar>
          <UiField id="tasks-process" :label="T('quyTrinh')" class="w-full sm:w-72">
            <UiSelect id="tasks-process" :model-value="filter.process" :options="options" @update:model-value="(v) => setFilter({ process: v, buoc: '' })" />
          </UiField>
          <UiField id="tasks-ai" label="Nhãn AI" class="w-full sm:w-60">
            <UiSelect id="tasks-ai" :model-value="filter.ai" :options="aiOptions" @update:model-value="(v) => setFilter({ ai: v })" />
          </UiField>
          <UiField id="tasks-muc" label="Mức tác động" class="w-full sm:w-52">
            <UiSelect id="tasks-muc" :model-value="filter.muc" :options="impactOptions" @update:model-value="(v) => setFilter({ muc: v })" />
          </UiField>
          <div v-if="filter.buoc" id="tasks-step-chip" class="flex items-center gap-2 self-end rounded-pill bg-blue-tint px-3 py-1.5 text-micro font-semibold text-blue">
            <span>Bước: {{ stepLabel }}</span>
            <button id="bo-loc-buoc" type="button" class="cursor-pointer underline hover:text-charcoal" @click="setFilter({ buoc: '' })">Bỏ lọc bước</button>
          </div>
        </template>
        <template #cell-task="{ row: t }">
          <div :id="`viec-${t.id}`" class="flex min-w-0 flex-col gap-1">
            <span class="wrap-anywhere font-medium">{{ t.title }}</span>
            <span class="text-micro text-fog">{{ t.name }}<template v-if="t.initiator"> · từ {{ t.initiator }}</template></span>
            <p v-if="t.escalation" class="text-amber">Tự động chuyển cấp: {{ t.escalation }}</p>
          </div>
        </template>
        <template #cell-step="{ row: t }">
          <UiBadge :tone="t.taskDefinitionKey === 'supplement' ? 'wait' : 'current'">{{ t.name }}</UiBadge>
        </template>
        <template #cell-sender="{ row: t }">
          <span class="font-medium text-charcoal">{{ senderName(t) }}</span>
        </template>
        <template #cell-process="{ row: t }"><span class="block min-w-40 max-w-56 whitespace-normal">{{ processName(t) }}</span></template>
        <template #cell-ai="{ row: t }">
          <UiBadge v-if="t.aiVerdict" :tone="toneOf('verdict', t.aiVerdict)">{{ VERDICT_LABEL[t.aiVerdict] }}</UiBadge>
          <UiBadge v-else tone="neutral">Không dùng AI</UiBadge>
        </template>
        <template #cell-impact="{ row: t }">
          <UiBadge v-if="t.impactLevel" :tone="toneOf('impact', t.impactLevel)">{{ IMPACT_LABEL[t.impactLevel] }}</UiBadge>
          <UiBadge v-else-if="t.impactFailed" tone="neutral">Chưa tính được</UiBadge>
          <span v-else class="text-fog">—</span>
        </template>
        <template #cell-action="{ row: t }">
          <UiButton size="sm" :disabled="!!busy" @click="emit('open-task', t.id)">Mở</UiButton>
        </template>
      </UiTable>
    </UiPanel>

    <p class="rounded-card border border-dashed border-ash bg-paper-soft px-3.5 py-2.5 text-small text-fog">
      Cột "Gợi ý AI" lấy từ kết quả bước tự động của từng {{ t('hoSo') }}. AI chỉ nâng mức cảnh báo, không tự duyệt.
      Cột "Tác động" tính từ đồ thị tri thức khi {{ t('quyTrinh') }} có số tiền và {{ t('donVi') }} chịu chi; {{ t('hoSo') }} mức Cao trở lên không được duyệt hàng loạt.
    </p>

    <UiPanel v-if="handled.length" title="Đã xử lý, đang chờ bước sau" flush>
      <UiTable :columns="handledColumns" :rows="handled" row-key="processInstanceId">
        <template #cell-request="{ row: h }">
          <div class="flex min-w-0 flex-col gap-1">
            <span class="wrap-anywhere font-medium">{{ h.title }}</span>
            <span class="text-micro text-fog">{{ h.process }}</span>
            <p v-if="h.escalation" class="text-amber">Tự động chuyển cấp: {{ h.escalation }}</p>
            <p v-if="h.issueError" class="text-red">{{ h.issueError }}</p>
          </div>
        </template>
        <template #cell-waiting="{ row: h }"><UiBadge :tone="toneOf('handled', h)">{{ h.waitingFor }}</UiBadge></template>
      </UiTable>
    </UiPanel>
  </div>
</template>
