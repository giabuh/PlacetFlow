<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Requests the signed-in user started, with what happens next; a title opens the request's tracking page. Every way
     out goes through NAVIGATE and is disabled while something runs, like the tracking page's "Quay lại". -->
<script setup lang="ts">
import { ref, computed, inject, type PropType } from 'vue'
import type { RequestListItem } from '../../../../server/requests/types.ts'
import { NAVIGATE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { VERDICT_LABEL, toneOf, requestStatus } from '../../ui/status.ts'
import { shortDateTime } from '../../core/format.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'

type MyRequestRow = RequestListItem & { aiReview?: string | null; aiVerdict?: string | null }

const props = defineProps({ requests: { type: Array as PropType<MyRequestRow[]>, required: true }, busy: String })
const navigate = inject(NAVIGATE)!
const tab = ref('all')

const isSupplement = (r: MyRequestRow) => r.guidance?.nextAction === 'supplement'
const tabs = computed(() => [
  { id: 'all', label: 'Tất cả', count: props.requests.length },
  { id: 'running', label: 'Đang xử lý', count: props.requests.filter((r) => !r.done).length },
  { id: 'supplement', label: 'Cần tôi bổ sung', count: props.requests.filter(isSupplement).length },
  { id: 'done', label: 'Đã xong', count: props.requests.filter((r) => r.done).length },
])

const filtered = computed(() => {
  if (tab.value === 'running') return props.requests.filter((r) => !r.done)
  if (tab.value === 'supplement') return props.requests.filter(isSupplement)
  if (tab.value === 'done') return props.requests.filter((r) => r.done)
  return props.requests
})

function segmentsOf(r: MyRequestRow) {
  if (r.done && r.status === 'Đã duyệt') return ['bg-green', 'bg-green', 'bg-green', 'bg-green']
  if (r.done) return ['bg-green', 'bg-green', 'bg-red', 'bg-ash']
  if (isSupplement(r)) return ['bg-green', 'bg-amber', 'bg-ash', 'bg-ash']
  if (r.running) return ['bg-green', 'bg-steel', 'bg-ash', 'bg-ash']
  return ['bg-green', 'bg-green', 'bg-blue', 'bg-ash']
}

function progressLabel(r: MyRequestRow) {
  if (r.done && r.status === 'Đã duyệt') return `Đã cấp ${t('vanBan')}`
  if (r.done) return 'Kết thúc'
  if (isSupplement(r)) return 'Chờ bổ sung'
  if (r.running) return 'Hệ thống kiểm tra'
  return 'Đang xử lý'
}

const columns = [
  { key: 'request', label: T('deNghi'), primary: true },
  { key: 'progress', label: 'Tiến độ' },
  { key: 'status', label: 'Đang ở' },
  { key: 'created', label: 'Gửi lúc' },
  { key: 'updated', label: 'Cập nhật gần nhất' },
  { key: 'action', label: 'Hành động', actions: true },
]
</script>

<template>
  <UiPanel :title="`${T('deNghi')} đã gửi`" flush>
    <UiTable :columns="columns" :rows="filtered" :search="(r) => [r.title, r.process, r.status]" :search-label="`Tìm theo tiêu đề, ${t('quyTrinh')}, trạng thái…`"
      :empty="busy ? 'Đang tải…' : requests.length ? `Không có ${t('deNghi')} nào khớp bộ lọc.` : `Bạn chưa gửi ${t('deNghi')} nào.`">
      <template #toolbar>
        <div class="flex flex-wrap items-center gap-1.5" role="tablist" :aria-label="`Lọc ${t('deNghi')}`">
          <button v-for="item in tabs" :key="item.id" type="button" role="tab" :aria-selected="tab === item.id"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-button border px-3 text-body transition-colors"
            :class="tab === item.id ? 'border-ash bg-canvas font-semibold text-charcoal' : 'border-canvas text-slate hover:bg-paper'"
            @click="tab = item.id">
            <span>{{ item.label }}</span>
            <span class="rounded-pill bg-paper px-1.5 py-0.5 text-micro text-fog">{{ item.count }}</span>
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-1.5" aria-label="Chú giải trạng thái">
          <UiBadge tone="good">Xong</UiBadge>
          <UiBadge tone="current">Đang chờ người</UiBadge>
          <UiBadge tone="system">Hệ thống tự chạy</UiBadge>
          <UiBadge tone="wait">Cần bổ sung</UiBadge>
          <UiBadge tone="bad">Từ chối</UiBadge>
        </div>
      </template>
      <template #cell-request="{ row: r }">
        <div class="flex min-w-48 max-w-72 flex-col gap-1 whitespace-normal">
          <UiButton v-if="r.process_instance_id" variant="link" class="justify-start self-start text-left wrap-anywhere" :disabled="!!busy" @click="navigate('track', { id: r.process_instance_id })">{{ r.title }}</UiButton>
          <span v-else class="wrap-anywhere font-medium">{{ r.title }}</span>
          <span class="text-micro text-fog">{{ r.process }}</span>
        </div>
      </template>
      <template #cell-progress="{ row: r }">
        <div class="flex min-w-28 flex-col gap-1">
          <div class="flex gap-1" aria-hidden="true">
            <span v-for="(seg, idx) in segmentsOf(r)" :key="idx" class="h-1.5 w-6 rounded-pill" :class="seg"></span>
          </div>
          <span class="text-micro text-fog">{{ progressLabel(r) }}</span>
        </div>
      </template>
      <template #cell-status="{ row: r }">
        <UiBadge :tone="toneOf('request', r)">{{ requestStatus(r) }}</UiBadge>
      </template>
      <template #cell-created="{ row: r }">
        <span class="text-small text-slate">{{ shortDateTime(r.created_at) }}</span>
      </template>
      <template #cell-updated="{ row: r }">
        <div class="flex min-w-44 max-w-72 flex-col gap-1 whitespace-normal text-small">
          <p v-if="r.guidance" class="text-steel">{{ r.guidance.summary }}</p>
          <p v-if="r.aiReview" class="text-steel"><b class="font-medium">AI · {{ VERDICT_LABEL[r.aiVerdict as string] }}:</b> {{ r.aiReview }}</p>
          <p v-if="r.escalation" class="text-amber">Tự động chuyển cấp: {{ r.escalation }}</p>
          <p v-if="r.comment" class="text-steel">Ý kiến: {{ r.comment }}</p>
          <span v-if="!r.guidance && !r.aiReview && !r.escalation && !r.comment" class="text-fog">—</span>
        </div>
      </template>
      <template #cell-action="{ row: r }">
        <UiButton v-if="r.guidance?.nextAction === 'supplement' && r.taskId" size="sm" :disabled="!!busy" @click="navigate('task', { id: r.taskId })">{{ r.guidance.label }}</UiButton>
        <UiButton v-else-if="r.guidance?.nextAction === 'documents'" size="sm" :disabled="!!busy" @click="navigate('track', { id: r.process_instance_id })">{{ r.guidance.label }}</UiButton>
        <UiButton v-else-if="r.process_instance_id" size="sm" :disabled="!!busy" @click="navigate('track', { id: r.process_instance_id })">Theo dõi</UiButton>
      </template>
    </UiTable>
  </UiPanel>
</template>
