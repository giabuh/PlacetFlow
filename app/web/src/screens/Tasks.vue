<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tasks waiting for the user, bulk approval of the AI-valid ones, and requests they already passed on. -->
<script setup>
import { computed, inject } from 'vue'
import { api } from '../api.js'
import { RUN, REFRESH } from '../run.js'
import { VERDICT_LABEL, toneOf } from '../ui/status.js'
import { toast } from '../ui/toast.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiButton from '../ui/UiButton.vue'

const props = defineProps({ tasks: { type: Array, required: true }, handled: { type: Array, required: true }, busy: String })
const emit = defineEmits(['open-task'])
const run = inject(RUN)
const refresh = inject(REFRESH)

// The BFF skips anything that is not a review step.
const validTasks = computed(() => props.tasks.filter((t) => t.aiVerdict === 'hop-le'))

const approveValid = () => run('Đang duyệt…', async () => {
  const { done, skipped } = await api('/tasks/batch', { method: 'POST', body: { ids: validTasks.value.map((t) => t.id), values: { decision: 'duyet' } } })
  await refresh()
  toast({ title: `Đã duyệt ${done.length}, bỏ qua ${skipped.length}` })
})

const taskColumns = [
  { key: 'task', label: 'Hồ sơ', primary: true },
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
      <UiTable :columns="taskColumns" :rows="tasks" :search="(t) => [t.title, t.initiator]" search-label="Tìm theo tiêu đề, người đề nghị…"
        :empty="busy ? 'Đang tải…' : 'Không có việc nào đang chờ bạn.'">
        <template #cell-task="{ row: t }">
          <div class="flex min-w-0 flex-col gap-1">
            <span class="wrap-anywhere font-medium">{{ t.title }}</span>
            <span class="text-micro text-fog">{{ t.name }} · từ {{ t.initiator }}</span>
            <p v-if="t.escalation" class="text-amber">Tự động chuyển cấp: {{ t.escalation }}</p>
          </div>
        </template>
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
