<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tasks waiting for the user, filtered by process, AI label and impact level (kept in the route query), bulk approval of the AI-valid
     ones shown, and requests they already passed on. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import type { HandledRequestItem, TaskBatchResponse, TaskSummary } from '../../../../server/requests/types.ts'
import type { Notice } from '../../../../server/registers/automation.ts'
import type { SharedList } from '../../core/shared-list.ts'
import DueRow from '../registers/DueRow.vue'
import type { GoiYViecResponse } from '../../../../server/tro-ly/types.ts'
import { datTrang, roiTrang } from '../tro-ly/ngu-canh.ts'
import { askAssistant } from '../tro-ly/ask.ts'
import { sapXep, theoThuTu } from '../tro-ly/lam-giup.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { routeOf } from '../../core/router.ts'
import { RUN, REFRESH, NAVIGATE, ROUTE } from '../../core/run.ts'
import { AI_FILTERS, IMPACT_FILTERS, approveInBatches, batchable, filterQuery, filterTasks, processName, processOptions, processCounts, readFilter, senderName, type InboxFilterInput } from './inbox.ts'
import { nounOf, useApplications } from './applications.ts'
import { handledNow, verdictLabel, IMPACT_LABEL, toneOf } from '../../ui/status.ts'
import { dateTime } from '../../core/format.ts'
import { filterRows } from '../../ui/table.ts'
import { toast } from '../../ui/toast.ts'
import ClosedStep from './ClosedStep.vue'
import KeptAnswers from './KeptAnswers.vue'
import ListProblem from '../../layout/ListProblem.vue'
import { decisionLabel } from '../ekg/hop-den.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TaskRow = Omit<TaskSummary, 'title' | 'initiator' | 'aiVerdict'> & { title?: string; initiator?: string | null; aiVerdict?: string | null }
type HandledRow = Omit<HandledRequestItem, 'title' | 'issueError'> & { title?: string; issueError?: string | null }
type GoiYViecHint = { cau: string; nhan: string }

const props = defineProps({ dues: Object as PropType<SharedList<Notice[]>>, // register rows that wait for a group of this person
  tasks: { type: Array as PropType<TaskRow[]>, required: true }, handled: { type: Array as PropType<HandledRow[]>, required: true }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api },
  handledTotal: { type: Number, default: 0 }, // all of them; `handled` holds the pages read so far
  handledMore: Boolean, // there are older ones to read
  handledFailed: { type: String, default: '' }, failed: { type: String, default: '' }, // why the list did not load
  loaded: { type: Boolean, default: true } }) // false: the list has not arrived, so nothing may be said about it
// The assistant reads this list as "this page" while it is open.
onMounted(() => datTrang({ loai: 'hop-viec' }))
onBeforeUnmount(() => roiTrang({ loai: 'hop-viec' }))
const emit = defineEmits(['open-task', 'more-handled'])
const run = inject(RUN)!
const refresh = inject(REFRESH)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!

const filter = computed(() => readFilter(route.value.query))
const toOptions = (pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }))
const aiOptions = toOptions(AI_FILTERS)
const impactOptions = toOptions(IMPACT_FILTERS)
const workflows = computed(() => processCounts(props.tasks))
const options = computed(() => processOptions(props.tasks, filter.value.process))
const apps = useApplications(() => [], () => props.tasks)
const appOf = (row: TaskRow) => apps.value.get(row.processKey ?? '')
// The application the list is about: the one filtered on, else the only one with work.
const scope = computed(() => apps.value.get(filter.value.process || (workflows.value.length === 1 && workflows.value[0]!.count === props.tasks.length ? workflows.value[0]!.key : '')))
const noun = computed(() => nounOf(scope.value, t('hoSo')))
const allApps = computed(() => props.tasks.length > 0 && props.tasks.every((x) => x.workspace))
const setFilter = (change: InboxFilterInput) => navigate('tasks', {}, filterQuery({ ...filter.value, ...change }))
// The assistant's suggested order, while the person keeps it (TheLamGiup.vue); only the view changes.
const filtered = computed(() => theoThuTu(filterTasks(props.tasks, filter.value), sapXep.value?.ids))
const filterCount = computed(() => Object.values(filter.value).filter(Boolean).length)
const stepLabel = computed(() => {
  if (!filter.value.buoc) return ''
  const hit = props.tasks.find((t) => (!filter.value.process || t.processKey === filter.value.process) && t.taskDefinitionKey === filter.value.buoc)
  return hit?.name || filter.value.buoc
})

// The table's search box is shared, and the same filterRows over the same fields gives exactly the rows the table shows.
const searchFields = (t: TaskRow) => [t.title, t.name, processName(t), senderName(t), appOf(t)?.subject]
const query = defineModel('query', { type: String, default: '' })
const singleWorkflow = computed(() => workflows.value.length === 1 && workflows.value[0]!.count === props.tasks.length && !filterCount.value && !query.value.trim())
const filtersOpen = ref(false)
const hasReview = computed(() => props.tasks.some((row) => row.mode === 'review' || (!row.mode && row.review !== false && row.taskDefinitionKey !== 'supplement')))
const reset = () => {
  query.value = ''
  if (filterCount.value) navigate('tasks', {}, {})
}
const shown = computed(() => filterRows(filtered.value, query.value, searchFields))

// Only the tasks shown are approved, in calls of at most 100 ids; the BFF skips anything that is not a review step.
// The lists are refreshed even when a later call fails, so the tasks already approved leave the table, and the error
// says how many earlier calls had already approved or skipped.
const validTasks = computed(() => shown.value.filter(batchable))
const validNoun = computed(() => (new Set(validTasks.value.map((x) => x.processKey)).size === 1 ? nounOf(appOf(validTasks.value[0]!), t('hoSo')) : t('hoSo')))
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
    : `Đã duyệt ${done}, bỏ qua ${skipped}`, tone: unconfirmed ? 'bad' : 'good' })
})

// The assistant's hint ("Có 3 hồ sơ duyệt nhanh được, xem?"), read again when the list changes; no hint on any error.
const goiY = ref<GoiYViecHint | null>(null)
const docGoiY = async () => {
  if (!hasReview.value) { goiY.value = null; return }
  try { const r = await props.callApi<GoiYViecResponse>('/tro-ly/goi-y-viec?trang=hop-viec') as Partial<GoiYViecHint> | null; goiY.value = r?.cau ? r as GoiYViecHint : null } catch { goiY.value = null }
}
onMounted(docGoiY)
const boSapXep = () => { sapXep.value = null }
watch([() => props.tasks.length, hasReview], docGoiY)

const handledColumns = [
  { key: 'request', label: T('hoSo'), primary: true },
  { key: 'decision', label: 'Bạn đã xử lý' },
  { key: 'waiting', label: 'Bây giờ' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <ClosedStep />
    <KeptAnswers />
    <div v-if="(hasReview && goiY) || sapXep" class="flex flex-wrap items-center gap-2">
      <UiButton v-if="hasReview && goiY" id="goi-y-lam-giup" size="sm" icon="sparkles" wrap :disabled="!!busy" @click="askAssistant(goiY.cau, { gui: true })">{{ goiY.nhan }}</UiButton>
      <span v-if="sapXep" class="inline-flex items-center gap-2 rounded-pill bg-paper px-3 py-1 text-micro font-semibold text-violet">
        Đang theo thứ tự trợ lý gợi ý
        <UiButton id="bo-sap-xep" variant="quiet" @click="boSapXep">Bỏ sắp xếp</UiButton>
      </span>
    </div>
    <ListProblem v-if="dues?.failed" what="các dòng đến hạn trong sổ dữ liệu" :failed="dues.failed" :stale="dues.loaded" :busy="busy" />
    <UiPanel v-if="dues?.value.length" id="viec-dues" :title="`Đến hạn trong sổ dữ liệu (${dues.value.length})`" flush><ul class="max-h-dialog divide-y divide-ash overflow-y-auto"><DueRow v-for="n in dues.value" :key="n.book + n.item" :notice="n" /></ul></UiPanel>
    <ListProblem v-if="failed" what="việc đang chờ bạn" :failed="failed" :stale="loaded" :busy="busy" />
    <UiPanel v-if="(loaded || !failed) && (tasks.length || !dues?.value.length)" id="viec-list" :title="singleWorkflow ? undefined : 'Việc đang chờ'" flush>
      <template v-if="workflows.length > 4 || validTasks.length || (filter.process && scope)" #actions>
        <a v-if="filter.process && scope" id="open-app" :href="routeOf('app', { key: scope.key })" class="shrink-0 text-small font-semibold text-blue-deep underline underline-offset-2">Mở ứng dụng {{ scope.name }}</a>
        <UiButton v-if="workflows.length > 4" size="sm" @click="navigate('workbench')">Xem theo {{ allApps ? 'ứng dụng' : t('quyTrinh') }}</UiButton>
        <UiButton v-if="validTasks.length" size="sm" :disabled="!!busy" @click="approveValid">Duyệt {{ validTasks.length }} {{ validNoun }} hợp lệ</UiButton>
      </template>
      <nav v-if="workflows.length && workflows.length <= 4 && !filterCount && !query.trim()" :aria-label="`Mở ${t('quyTrinh')} đang có việc`"
        class="flex flex-wrap gap-x-6 gap-y-1 border-b border-ash px-4.5 py-2">
        <template v-for="p in workflows" :key="p.key">
          <a v-if="apps.has(p.key)" :id="`open-app-${p.key}`" :href="routeOf('app', { key: p.key })" :title="`Mở ứng dụng ${p.name}`"
            class="flex min-h-10 min-w-0 items-center gap-2 text-left text-body font-semibold text-blue-deep hover:underline">
            <span class="wrap-anywhere"><span class="font-medium text-steel">Mở ứng dụng</span> {{ p.name }}</span><span class="shrink-0 text-small font-medium text-steel">{{ p.count }} việc</span>
          </a>
          <button v-else :id="`open-work-${p.key}`" type="button" :disabled="!!busy"
            class="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 text-left text-body font-semibold text-blue-deep hover:underline"
            @click="navigate('workbench', {}, { mot: p.key })">
            <span class="wrap-anywhere">{{ p.name }}</span><span class="shrink-0 text-small font-medium text-steel">{{ p.count }} việc</span>
          </button>
        </template>
      </nav>
      <UiTable :columns="[]" :rows="shown"
        :empty="busy || !loaded ? 'Đang tải…' : scope && !query.trim() && filterCount === 1 ? `Không có ${noun} nào đang chờ bạn.` : query.trim() || filterCount ? 'Không tìm thấy việc phù hợp. Thử đổi từ khóa hoặc bỏ bộ lọc.' : 'Không có việc nào đang chờ bạn.'">
        <template #toolbar>
          <div class="flex w-full items-center gap-2 sm:w-auto sm:flex-1">
            <label class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-input border border-field bg-canvas px-3 focus-frame sm:max-w-md">
              <svg class="size-4 shrink-0 text-steel" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" /></svg>
              <input v-model="query" type="search" :placeholder="`Tìm ${noun}, bước…`" :aria-label="`Tìm theo ${noun}, bước, ${t('quyTrinh')} hoặc ${t('nguoiGui')}`"
                class="min-w-0 flex-1 bg-transparent text-body caret-blue outline-none placeholder:text-steel" />
            </label>
            <UiButton id="toggle-filters" class="min-h-11" :aria-expanded="filtersOpen" aria-controls="task-filters" @click="filtersOpen = !filtersOpen">
              Bộ lọc<template v-if="filterCount"> ({{ filterCount }})</template>
            </UiButton>
            <UiButton v-if="filterCount || query.trim()" variant="quiet" aria-label="Xóa tìm kiếm và bộ lọc" @click="reset">Xóa</UiButton>
          </div>
          <div v-if="filtersOpen" id="task-filters" class="flex w-full flex-wrap gap-3">
            <UiField id="tasks-process" :label="allApps ? 'Ứng dụng' : T('quyTrinh')" class="w-full sm:w-72">
              <UiSelect id="tasks-process" :model-value="filter.process" :options="options" @update:model-value="(v) => setFilter({ process: v, buoc: '' })" />
            </UiField>
            <UiField v-if="hasReview || filter.ai" id="tasks-ai" label="Kết quả kiểm tra" class="w-full sm:w-60">
              <UiSelect id="tasks-ai" :model-value="filter.ai" :options="aiOptions" @update:model-value="(v) => setFilter({ ai: v })" />
            </UiField>
            <UiField v-if="hasReview || filter.muc" id="tasks-muc" label="Mức tác động" class="w-full sm:w-52">
              <UiSelect id="tasks-muc" :model-value="filter.muc" :options="impactOptions" @update:model-value="(v) => setFilter({ muc: v })" />
            </UiField>
          </div>
          <div v-if="filter.buoc" id="tasks-step-chip" class="flex items-center gap-2 self-end rounded-pill bg-blue-tint px-3 py-1.5 text-micro font-semibold text-blue">
            <span>Bước: {{ stepLabel }}</span>
            <UiButton id="bo-loc-buoc" variant="quiet" @click="setFilter({ buoc: '' })">Bỏ lọc bước</UiButton>
          </div>
        </template>
        <template #list="{ rows }">
          <ul>
            <li v-for="row in rows" :id="`viec-${row.id}`" :key="row.id"
              class="border-b border-ash last:border-0">
              <button :id="`open-${row.id}`" type="button" :disabled="!!busy"
                class="task-open grid w-full cursor-pointer grid-cols-5 items-center gap-x-3 gap-y-2 px-4.5 py-4 text-left wrap-anywhere hover:bg-row-hover focus-visible:bg-row-hover disabled:cursor-wait lg:grid-cols-12 lg:gap-x-6"
                @click="emit('open-task', row.id)">
                <span class="col-span-3 min-w-0 lg:col-span-6">
                  <strong class="block text-body font-semibold text-charcoal">{{ row.title || appOf(row)?.subject || row.name }}</strong>
                  <span v-if="(row.title || appOf(row)?.subject) && row.name !== row.title" class="block mt-0.5 text-small font-medium text-blue">{{ row.name }}</span>
                  <span v-if="row.escalation" class="block mt-1 text-small text-amber">Tự động chuyển cấp: {{ row.escalation }}</span>
                  <span v-if="row.aiVerdict || row.impactLevel || row.impactFailed" class="mt-2 flex flex-wrap gap-2">
                    <UiBadge v-if="row.aiVerdict" :tone="toneOf('verdict', row.aiVerdict)">{{ verdictLabel(row.aiVerdict, row.aiBy) }}</UiBadge>
                    <UiBadge v-if="row.impactLevel" :tone="toneOf('impact', row.impactLevel)">Tác động {{ IMPACT_LABEL[row.impactLevel] }}</UiBadge>
                    <UiBadge v-else-if="row.impactFailed" tone="neutral">Chưa tính được</UiBadge>
                  </span>
                </span>
                <span class="col-span-full row-start-2 min-w-0 text-small text-steel lg:col-span-4 lg:row-auto">
                  <span v-if="!singleWorkflow && (row.process || row.processKey)" class="block">{{ processName(row) }}</span>
                  <span>{{ senderName(row) }}</span>
                  <time v-if="dateTime(row.createTime)" :datetime="row.createTime" class="tabular-nums"> · Nhận {{ dateTime(row.createTime) }}</time>
                </span>
                <span class="col-span-2 inline-flex min-h-11 items-center gap-1 justify-self-end text-body font-semibold text-blue-deep">
                  Xử lý
                  <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
                </span>
              </button>
            </li>
          </ul>
        </template>
      </UiTable>
    </UiPanel>

    <UiDisclosure v-if="hasReview && tasks.some((row) => row.aiVerdict || row.impactLevel || row.impactFailed)" summary="Điều kiện duyệt hàng loạt">
      <p class="mt-2 max-w-prose">Chỉ áp dụng cho {{ t('hoSo') }} của người khác đã đạt kiểm tra tự động: đúng quy tắc của {{ t('quyTrinh') }} và không có cảnh báo về nội dung. Bạn cần xem từng {{ t('hoSo') }} nếu mức tác động từ Cao trở lên, hệ thống chưa tính được mức tác động hoặc ngân sách không đủ cho cả loạt.</p>
    </UiDisclosure>

    <ListProblem v-if="handledFailed" :what="`${t('hoSo')} bạn đã xử lý`" :failed="handledFailed" :stale="!!handled.length" :busy="busy" />
    <UiDisclosure v-if="handled.length" id="da-xu-ly" :open="!tasks.length">
      <template #summary>Đã xử lý ({{ Math.max(handledTotal, handled.length) }})
        <span v-if="handled.some(h => h.issueError || h.escalation)" class="ml-1 text-small text-amber max-sm:ml-4 max-sm:block">Có cập nhật cần xem</span></template>
      <UiPanel flush>
        <!-- All that is loaded in one list: older ones come with the button below, not with a second pager. -->
        <UiTable :columns="handledColumns" :rows="handled" row-key="processInstanceId" :page-size="Math.max(handled.length, 1)">
          <template #cell-request="{ row: h }">
            <div class="flex min-w-0 flex-col gap-1">
              <a v-if="h.href" :href="h.href" class="wrap-anywhere font-semibold text-blue-deep hover:underline">{{ h.title || h.process }}</a>
              <span v-else class="wrap-anywhere font-medium">{{ h.title || h.process }}</span>
              <span class="text-micro text-fog">{{ h.process }}</span>
              <p v-if="h.escalation" class="text-amber">Tự động chuyển cấp: {{ h.escalation }}</p>
              <p v-if="h.issueError" class="text-red">{{ h.issueError }}</p>
            </div>
          </template>
          <template #cell-decision="{ row: h }"><span v-if="h.decision" class="block">{{ decisionLabel(h.decision) }}</span><time v-if="dateTime(h.decidedAt)" :datetime="h.decidedAt!" class="text-small text-steel tabular-nums">{{ dateTime(h.decidedAt) }}</time></template>
          <template #cell-waiting="{ row: h }"><UiBadge :tone="toneOf('handled', h)">{{ handledNow(h) }}</UiBadge></template>
        </UiTable>
        <div v-if="handledMore" class="border-t border-ash px-4.5 py-3"><UiButton id="handled-more" size="sm" :disabled="!!busy" @click="emit('more-handled')">Xem thêm {{ t('hoSo') }} cũ hơn</UiButton></div>
      </UiPanel>
    </UiDisclosure>
  </div>
</template>
