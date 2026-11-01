<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Requests the signed-in user started, with what happens next; a title opens the request's tracking page. Every way
     out goes through NAVIGATE and is disabled while something runs, like the tracking page's "Quay lại". -->
<script setup>
import { inject } from 'vue'
import { NAVIGATE } from '../run.js'
import { t, T } from '../terms.js'
import { VERDICT_LABEL, toneOf, requestStatus } from '../ui/status.js'
import { dateTime } from '../format.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiButton from '../ui/UiButton.vue'

defineProps({ requests: { type: Array, required: true }, busy: String })
const navigate = inject(NAVIGATE)
const columns = [
  { key: 'request', label: T('deNghi'), primary: true },
  { key: 'status', label: 'Trạng thái' },
  { key: 'action', label: 'Hành động', actions: true },
]
</script>

<template>
  <UiPanel :title="`${T('deNghi')} đã gửi`" flush>
    <UiTable :columns="columns" :rows="requests" :search="(r) => [r.title, r.process, r.status]" :search-label="`Tìm theo tiêu đề, ${t('quyTrinh')}, trạng thái…`"
      :empty="busy ? 'Đang tải…' : `Bạn chưa gửi ${t('deNghi')} nào.`">
      <template #cell-request="{ row: r }">
        <div class="flex min-w-0 flex-col gap-1">
          <UiButton v-if="r.process_instance_id" variant="link" class="justify-start self-start wrap-anywhere" :disabled="!!busy" @click="navigate('track', { id: r.process_instance_id })">{{ r.title }}</UiButton>
          <span v-else class="wrap-anywhere font-medium">{{ r.title }}</span>
          <span class="text-micro text-fog">{{ [r.process, dateTime(r.created_at)].filter(Boolean).join(' · ') }}</span>
          <p v-if="r.aiReview" class="text-steel"><b class="font-medium">AI · {{ VERDICT_LABEL[r.aiVerdict] }}:</b> {{ r.aiReview }}</p>
          <p v-if="r.escalation" class="text-amber">Tự động chuyển cấp: {{ r.escalation }}</p>
          <p v-if="r.comment" class="text-steel">Ý kiến: {{ r.comment }}</p>
          <p v-if="r.guidance" class="text-steel">{{ r.guidance.summary }}</p>
        </div>
      </template>
      <template #cell-status="{ row: r }">
        <UiBadge :tone="toneOf('request', r)">{{ requestStatus(r) }}</UiBadge>
      </template>
      <template #cell-action="{ row: r }">
        <UiButton v-if="r.guidance?.nextAction === 'supplement' && r.taskId" size="sm" :disabled="!!busy" @click="navigate('task', { id: r.taskId })">{{ r.guidance.label }}</UiButton>
        <UiButton v-else-if="r.guidance?.nextAction === 'documents'" size="sm" :disabled="!!busy" @click="navigate('docs')">{{ r.guidance.label }}</UiButton>
      </template>
    </UiTable>
  </UiPanel>
</template>
