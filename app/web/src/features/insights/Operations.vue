<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Operations board (K15, #/van-hanh): Kanban columns of open cases per application, in its own words. A count opens the list behind it. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, nextTick, type PropType } from 'vue'
import type { AnalyzableProcess, OperationsBoardResponse, OperationsProcessResponse } from '../../../../server/insights/types.ts'
import type { ThayDoiDuongDiResponse } from '../../../../server/ekg/types.ts'
import { showTarget } from '../../core/target.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { routeOf } from '../../core/router.ts'
import { appOf, listBehind, nounOf, OPEN, type AppRef } from './app-lists.ts'
import { t } from '../../core/terms.ts'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import type { WorkItem } from '../requests/workbench.ts'
import { taskAction } from '../requests/inbox.ts'
import { card } from '../../ui/classes.ts'
import { VERDICT_LABEL, toneOf } from '../../ui/status.ts'
import { waitText, overdueDays, overdueText, pickProcessKey } from './operations-view.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiPanel from '../../ui/UiPanel.vue'
import DuongDi from '../thay-doi/DuongDi.vue'

// leader: leaders and process admins also see Đường đi thực tế (GET /api/thay-doi/:key/duong-di answers only them).
// paths: a loaded answer to show first (the render tests feed it).
type CallApi = <T = unknown>(path: string) => Promise<T>
const props = defineProps({ apps: Array as PropType<AppRef[]>, callApi: { type: Function as PropType<CallApi>, default: api }, tasks: Array as PropType<WorkItem[]>, busy: String, leader: Boolean, paths: Object as PropType<ThayDoiDuongDiResponse | null> })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!

const processes = ref<AnalyzableProcess[]>([])
const loadedList = ref(false)
const board = ref<OperationsBoardResponse | null>(null)
const loadError = ref('')

const selectedKey = computed(() => (processes.value.length ? pickProcessKey(processes.value, route.value.query['quy-trinh']) : ''))

const app = computed(() => appOf(props.apps, selectedKey.value))
const noun = computed(() => nounOf(app.value))
const openList = computed(() => listBehind(app.value, OPEN, board.value?.open ?? 0))

const assigned = computed(() => props.tasks?.filter(row => row.processKey === selectedKey.value) ?? [])
const waiting = computed(() => assigned.value.length)
const openAssigned = (viec?: string) => navigate('workbench', {}, { mot: selectedKey.value, tu: 'operations', viec })

// Đường đi thực tế of the selected process's latest version, opened on demand; another process closes it.
const paths = ref<ThayDoiDuongDiResponse | null>(props.paths ?? null)
const showPaths = () => run('Đang tải…', async () => {
  const key = selectedKey.value
  const found = await props.callApi<ThayDoiDuongDiResponse>(`/thay-doi/${encodeURIComponent(key)}/duong-di`)
  if (key === selectedKey.value) paths.value = found
})

async function fetchBoard(key: string) {
  board.value = null
  paths.value = null
  if (!key) return
  board.value = await props.callApi<OperationsBoardResponse>(`/operations/${encodeURIComponent(key)}`)
  // A bulletin card about a step opens here with ?buoc=<step>: the page lands on that column once.
  const step = route.value.query.buoc
  if (step && !landed) { landed = true; await nextTick(); showTarget(`buoc-${step}`) }
}
let landed = false

const loadAll = () => run('Đang tải…', async () => {
  loadError.value = ''
  try {
    const list = await props.callApi<OperationsProcessResponse>('/operations').catch((e: ApiError) => {
      // Not allowed to follow any is the same as following none.
      if ([403, 404].includes(e.status)) return []
      throw e
    })
    processes.value = Array.isArray(list) ? list : []
    loadedList.value = true
    await fetchBoard(pickProcessKey(processes.value, route.value.query['quy-trinh']))
  } catch (e) {
    loadError.value = (e as Error)?.message || 'Không tải được dữ liệu'
  }
})

const loadSelected = (key: string) => run('Đang tải…', async () => {
  loadError.value = ''
  try {
    await fetchBoard(key)
  } catch (e) {
    loadError.value = (e as Error)?.message || 'Không tải được dữ liệu'
  }
})

function onSelect(key: string) {
  navigate('operations', {}, { 'quy-trinh': key })
  loadSelected(key)
}

function retry() {
  if (!loadedList.value) loadAll()
  else loadSelected(selectedKey.value)
}

onMounted(loadAll)
watch(inject(RELOAD)!, loadAll)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="processes.length" class="flex flex-wrap items-end justify-between gap-3">
      <p v-if="board && board.open" role="status" class="min-w-0 text-small text-slate wrap-anywhere">
        <component :is="openList ? 'a' : 'span'" :id="openList ? 'so-dang-mo' : undefined" :href="openList ?? undefined" :class="openList && 'font-semibold text-blue-deep hover:underline'">{{ board.open }} {{ noun }} đang mở</component><span> · </span>
        <span :class="board.overdue > 0 ? 'font-semibold text-red-deep' : 'text-fog'">
          {{ board.overdue }} {{ noun }} chờ quá {{ overdueDays(board.overdueHours) }} ngày
        </span>
      </p>
      <span v-else class="min-w-0"></span>
      <div class="flex w-full flex-col gap-1.5 sm:w-72">
        <label for="operations-process" class="text-small font-medium wrap-anywhere">Ứng dụng</label>
        <UiSelect id="operations-process" :model-value="selectedKey" :options="processes.map((p) => ({ value: p.key, label: p.name }))" :disabled="!!busy"
          @update:model-value="onSelect" />
      </div>
      <UiButton v-if="waiting && selectedKey" variant="primary" :disabled="!!busy" @click="openAssigned()">Xử lý {{ waiting }} việc của tôi</UiButton>
      <UiButton v-if="leader && selectedKey && !paths" variant="secondary" :disabled="!!busy" @click="showPaths">Đường đi thực tế</UiButton>
    </div>

    <UiPanel v-if="paths" title="Đường đi thực tế" :description="`So lối thiết kế của phiên bản đang chạy với lối các ${noun} đã đi.`">
      <template #actions><UiButton variant="link" @click="paths = null">Đóng</UiButton></template>
      <DuongDi :paths="paths" />
    </UiPanel>

    <div v-if="loadError" class="flex flex-col items-start gap-3">
      <UiAlert tone="error" class="w-full">{{ loadError }}</UiAlert>
      <UiButton :disabled="!!busy" @click="retry">Thử lại</UiButton>
    </div>

    <div v-else-if="loadedList && !processes.length" class="flex flex-col items-start gap-3 rounded-card border border-ash bg-canvas p-5 text-body">
      <p class="text-steel wrap-anywhere">Bạn chưa theo dõi ứng dụng nào. Trang này cho {{ t('nguoiDuyet') }} và quản trị viên thấy {{ t('hoSo') }} đang ở bước nào.</p>
      <a :href="routeOf('tasks')" class="font-semibold text-blue-deep hover:underline">Mở việc đang chờ bạn</a>
    </div>

    <div v-else-if="!board && busy" class="flex flex-col gap-4 lg:flex-row lg:items-start" aria-label="Đang tải">
      <div v-for="n in 3" :key="n" class="flex flex-col gap-3 rounded-card border border-ash bg-paper-soft p-4 lg:w-72 lg:shrink-0">
        <div class="h-4 w-36 rounded-input bg-paper"></div>
        <div class="h-20 p-3.5" :class="card"></div>
        <div class="h-20 p-3.5" :class="card"></div>
      </div>
    </div>

    <template v-else-if="board">
      <UiAlert v-if="board.limited">Chỉ hiện 1000 {{ noun }} đầu tiên.</UiAlert>

      <UiPanel v-if="!board.open && !route.query.buoc && waiting" title="Cần bạn xử lý" flush>
        <ul class="divide-y divide-ash">
          <li v-for="row in assigned.slice(0, 5)" :key="row.id">
            <button type="button" :disabled="!!busy" class="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left text-body hover:bg-paper" @click="openAssigned(row.id)">
              <span class="min-w-0 wrap-anywhere"><strong class="block font-semibold">{{ row.title || row.name }}</strong>
                <span v-if="row.title && row.name !== row.title" class="text-small text-steel">{{ row.name }}</span>
              </span>
              <span class="shrink-0 font-semibold text-blue-deep">{{ taskAction(row) }} →</span>
            </button>
          </li>
        </ul>
      </UiPanel>
      <p v-else-if="!board.open && !route.query.buoc" role="status" class="rounded-card border border-ash bg-canvas p-5 text-body text-steel">Hiện không có {{ noun }} nào đang xử lý.</p>
      <div v-else-if="board.open || route.query.buoc" tabindex="0" role="region" :aria-label="`Các bước của ${board.name}`" class="flex flex-col gap-4 lg:flex-row lg:items-start lg:overflow-x-auto lg:pb-2">
        <section v-for="col in board.columns" :id="`buoc-${col.id}`" :key="col.id" :aria-labelledby="`col-${col.id}`"
          class="flex min-w-0 flex-col gap-3 rounded-card border p-4 lg:w-72 lg:shrink-0"
          :class="col.id === 'auto' ? 'border-ash border-dashed bg-paper' : 'border-ash bg-paper-soft'">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h2 :id="`col-${col.id}`" class="font-display text-body font-bold text-charcoal wrap-anywhere">{{ col.name }}</h2>
              <p v-if="col.kind === 'supplement'" class="text-micro font-medium text-amber">chờ {{ t('nguoiGui') }}</p>
              <p v-else-if="col.id === 'auto'" class="text-micro text-fog">tự động</p>
            </div>
            <a v-if="listBehind(app, col.id, col.cases.length)" :id="`so-buoc-${col.id}`" :href="listBehind(app, col.id, col.cases.length)!" :aria-label="`${col.cases.length} ${noun} ở bước ${col.name}: mở danh sách`" class="shrink-0 rounded-pill hover:underline">
              <UiBadge :tone="col.kind === 'supplement' ? 'wait' : col.id === 'auto' ? 'system' : 'current'">{{ col.cases.length }} →</UiBadge>
            </a>
            <UiBadge v-else :tone="col.kind === 'supplement' ? 'wait' : col.id === 'auto' ? 'system' : 'current'">{{ col.cases.length }}</UiBadge>
          </div>

          <p v-if="!col.cases.length" class="py-4 text-center text-small text-fog">Không có {{ noun }}</p>

          <ul v-else class="m-0 flex list-none flex-col gap-2.5 p-0">
            <li v-for="c in col.cases" :key="c.id"
              class="flex flex-col gap-2 p-3.5 wrap-anywhere"
              :class="[card, c.overdue && 'border-l-3 border-l-red']">
              <p class="font-medium text-charcoal">{{ c.title || 'Không có tiêu đề' }}</p>
              <div class="flex flex-wrap items-center justify-between gap-2 text-micro text-fog">
                <span v-if="c.initiator">{{ c.initiator }}</span>
                <span v-if="waitText(c.hours)">{{ waitText(c.hours) }}</span>
              </div>
              <div v-if="c.overdue || (c.aiVerdict && VERDICT_LABEL[c.aiVerdict])" class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <UiBadge v-if="c.aiVerdict && VERDICT_LABEL[c.aiVerdict]" :tone="toneOf('verdict', c.aiVerdict)">{{ VERDICT_LABEL[c.aiVerdict] }}</UiBadge>
                <span v-if="c.overdue" class="text-micro font-semibold text-red-deep">{{ overdueText(board.overdueHours) }}</span>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </div>
</template>
