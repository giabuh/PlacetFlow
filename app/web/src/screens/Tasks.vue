<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tasks waiting for the user, filtered by process and AI label (kept in the route query), bulk approval of the AI-valid
     ones shown, and requests they already passed on. -->
<script setup>
import { computed, inject } from 'vue'
import { api } from '../api.js'
import { RUN, REFRESH, NAVIGATE, ROUTE } from '../run.js'
import { AI_FILTERS, filterTasks, processCounts } from '../inbox.js'
import { control } from '../ui/classes.js'
import { VERDICT_LABEL, toneOf } from '../ui/status.js'
import { toast } from '../ui/toast.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiButton from '../ui/UiButton.vue'
import UiField from '../ui/UiField.vue'

const props = defineProps({ tasks: { type: Array, required: true }, handled: { type: Array, required: true }, busy: String })
const emit = defineEmits(['open-task'])
const run = inject(RUN)
const refresh = inject(REFRESH)
const navigate = inject(NAVIGATE)
const route = inject(ROUTE)

// The filters come from #/viec?quy-trinh=<key>&ai=<verdict>. An AI value outside the fixed list is ignored; a process key
// with no task (a typo, or the last task of it was just approved) stays selected with a count of 0, so the filter does not
// silently widen to every process.
const AI_VALUES = AI_FILTERS.map(([value]) => value)
const filter = computed(() => {
  const { 'quy-trinh': process = '', ai = '' } = route.value.query ?? {}
  return { process, ai: AI_VALUES.includes(ai) ? ai : '' }
})
const processOptions = computed(() => {
  const counts = processCounts(props.tasks)
  const { process } = filter.value
  return process && !counts.some((p) => p.key === process) ? [...counts, { key: process, name: process, count: 0 }] : counts
})
const setFilter = (change) => {
  const next = { ...filter.value, ...change }
  navigate('tasks', {}, { 'quy-trinh': next.process, ai: next.ai })
}
const shown = computed(() => filterTasks(props.tasks, filter.value))
const filtered = computed(() => !!(filter.value.process || filter.value.ai))

// Only the tasks shown are approved; the BFF skips anything that is not a review step.
const validTasks = computed(() => shown.value.filter((t) => t.aiVerdict === 'hop-le'))

const approveValid = () => run('Đang duyệt…', async () => {
  const { done, skipped } = await api('/tasks/batch', { method: 'POST', body: { ids: validTasks.value.map((t) => t.id), values: { decision: 'duyet' } } })
  await refresh()
  toast({ title: `Đã duyệt ${done.length}, bỏ qua ${skipped.length}` })
})

const taskColumns = [
  { key: 'task', label: 'Hồ sơ', primary: true },
  { key: 'process', label: 'Quy trình' },
  { key: 'ai', label: 'AI' },
  { key: 'action', label: 'Hành động', actions: true },
]
const handledColumns = [
  { key: 'request', label: 'Hồ sơ', primary: true },
  { key: 'waiting', label: 'Đang chờ' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel title="Việc đang chờ" flush>
      <template v-if="validTasks.length" #actions>
        <UiButton variant="primary" size="sm" :disabled="!!busy" @click="approveValid">Duyệt {{ validTasks.length }} hồ sơ hợp lệ</UiButton>
      </template>
      <div class="flex flex-wrap gap-3 border-b border-ash px-4.5 py-3">
        <UiField id="tasks-process" label="Quy trình" class="w-full sm:w-72">
          <select id="tasks-process" :value="filter.process" :class="control" @change="setFilter({ process: $event.target.value })">
            <option value="">Tất cả quy trình ({{ tasks.length }})</option>
            <option v-for="p in processOptions" :key="p.key" :value="p.key">{{ p.name }} ({{ p.count }})</option>
          </select>
        </UiField>
        <UiField id="tasks-ai" label="Nhãn AI" class="w-full sm:w-60">
          <select id="tasks-ai" :value="filter.ai" :class="control" @change="setFilter({ ai: $event.target.value })">
            <option v-for="[value, label] in AI_FILTERS" :key="value" :value="value">{{ label }}</option>
          </select>
        </UiField>
      </div>
      <UiTable :columns="taskColumns" :rows="shown" :search="(t) => [t.title, t.initiator]" search-label="Tìm theo tiêu đề, người đề nghị…"
        :empty="busy ? 'Đang tải…' : filtered && tasks.length ? 'Không có việc nào khớp bộ lọc.' : 'Không có việc nào đang chờ bạn.'">
        <template #cell-task="{ row: t }">
          <div class="flex min-w-0 flex-col gap-1">
            <span class="wrap-anywhere font-medium">{{ t.title }}</span>
            <span class="text-micro text-fog">{{ t.name }} · từ {{ t.initiator }}</span>
            <p v-if="t.escalation" class="text-amber">Tự động chuyển cấp: {{ t.escalation }}</p>
          </div>
        </template>
        <template #cell-process="{ row: t }">{{ t.process ?? t.processKey ?? '—' }}</template>
        <template #cell-ai="{ row: t }">
          <UiBadge v-if="t.aiVerdict" :tone="toneOf('verdict', t.aiVerdict)">{{ VERDICT_LABEL[t.aiVerdict] }}</UiBadge>
        </template>
        <template #cell-action="{ row: t }">
          <UiButton size="sm" :disabled="!!busy" @click="emit('open-task', t.id)">Mở</UiButton>
        </template>
      </UiTable>
    </UiPanel>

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
        <template #cell-waiting="{ row: h }"><UiBadge tone="wait">{{ h.waitingFor }}</UiBadge></template>
      </UiTable>
    </UiPanel>
  </div>
</template>
