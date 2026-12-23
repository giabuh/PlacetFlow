<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Requests the signed-in user started, with what happens next; a title opens the request's tracking page. Every way
     out goes through NAVIGATE and is disabled while something runs, like the tracking page's "Quay lại". -->
<script setup lang="ts">
import { ref, computed, inject, type PropType } from 'vue'
import type { RequestListItem } from '../../../../server/requests/types.ts'
import { NAVIGATE, ROUTE } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { nounOf, useApplications } from './applications.ts'
import { VERDICT_LABEL, toneOf, requestStatus } from '../../ui/status.ts'
import { shortDateTime } from '../../core/format.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiSelect from '../../ui/UiSelect.vue'
import ListProblem from '../../layout/ListProblem.vue'

type MyRequestRow = RequestListItem & { aiReview?: string | null; aiVerdict?: string | null }

const props = defineProps({ requests: { type: Array as PropType<MyRequestRow[]>, required: true }, busy: String,
  failed: { type: String, default: '' }, // why the list did not load
  loaded: { type: Boolean, default: true } }) // false: the list has not arrived, so nothing may be said about it
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!
const tab = ref('all')
const apps = useApplications()
// Kept in the address like the inbox filter. Offered once there is an application to tell from the rest.
const chosen = computed(() => route.value.query['quy-trinh'] ?? '')
const keyOf = (r: MyRequestRow) => r.process_key ?? ''
const mine = computed(() => (chosen.value ? props.requests.filter((r) => r.process_key === chosen.value) : props.requests))
const options = computed(() => {
  const names = new Map(props.requests.map((r) => [keyOf(r), apps.value.get(keyOf(r))?.name ?? r.process ?? keyOf(r)]))
  if (!chosen.value && (names.size < 2 || ![...names.keys()].some((key) => apps.value.has(key)))) return []
  if (chosen.value && !names.has(chosen.value)) names.set(chosen.value, apps.value.get(chosen.value)?.name ?? 'Đã chọn')
  const count = (key: string) => props.requests.filter((r) => r.process_key === key).length
  return [{ value: '', label: `Tất cả (${props.requests.length})` }, ...[...names].sort((a, b) => a[1].localeCompare(b[1], 'vi')).map(([value, name]) => ({ value, label: `${name} (${count(value)})` }))]
})
const noun = computed(() => nounOf(apps.value.get(chosen.value), t('deNghi')))
// The application's own page of the case, when the viewer may open it; else the tracking page.
const openCase = (r: MyRequestRow) => (apps.value.get(keyOf(r))?.open ? navigate('appCase', { key: r.process_key, id: r.process_instance_id }) : navigate('track', { id: r.process_instance_id }))

const isSupplement = (r: MyRequestRow) => r.guidance?.nextAction === 'supplement'
const tabs = computed(() => [
  { id: 'all', label: 'Tất cả', count: mine.value.length },
  { id: 'running', label: 'Đang xử lý', count: mine.value.filter((r) => !r.done).length },
  { id: 'supplement', label: 'Cần tôi bổ sung', count: mine.value.filter(isSupplement).length },
  { id: 'done', label: 'Đã xong', count: mine.value.filter((r) => r.done).length },
])

const filtered = computed(() => {
  if (tab.value === 'running') return mine.value.filter((r) => !r.done)
  if (tab.value === 'supplement') return mine.value.filter(isSupplement)
  if (tab.value === 'done') return mine.value.filter((r) => r.done)
  return mine.value
})

// A request may have any number of steps. Only its timeline can give a step count.
const prioritized = computed(() => tab.value === 'all'
  ? [...filtered.value].sort((a, b) => Number(isSupplement(b)) - Number(isSupplement(a)))
  : filtered.value)
</script>

<template>
  <ListProblem v-if="failed" :what="`${t('deNghi')} của bạn`" :failed="failed" :stale="loaded" :busy="busy" class="mb-4" />
  <UiPanel v-if="loaded || !failed" flush>
    <UiTable :columns="[]" :rows="prioritized" :search="(r) => [r.title, r.process, r.status]" :search-label="`Tìm theo tiêu đề, ${t('quyTrinh')}, trạng thái…`"
      :empty="busy || !loaded ? 'Đang tải…' : mine.length ? `Không có ${noun} nào khớp bộ lọc.` : `Bạn chưa gửi ${noun} nào.`">
      <template #toolbar>
        <UiSelect v-if="options.length" id="mine-app" class="w-full sm:w-64" aria-label="Lọc theo ứng dụng" :model-value="chosen" :options="options" @update:model-value="(v: string) => navigate('mine', {}, { 'quy-trinh': v })" />
        <div class="flex flex-wrap items-center gap-1.5" role="group" :aria-label="`Lọc ${t('deNghi')}`">
          <button v-for="item in tabs" :key="item.id" type="button" :aria-pressed="tab === item.id"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-button border px-3 text-body transition-colors"
            :class="tab === item.id ? 'border-ash bg-canvas font-semibold text-charcoal' : 'border-canvas text-slate hover:bg-paper'"
            @click="tab = item.id">
            <span>{{ item.label }}</span>
            <span class="rounded-pill bg-paper px-1.5 py-0.5 text-micro text-fog">{{ item.count }}</span>
          </button>
        </div>
      </template>
      <template #list="{ rows }">
        <ul class="divide-y divide-ash">
          <li v-for="r in rows" :key="r.process_instance_id" class="flex flex-col items-start gap-3 px-4 py-4 text-body sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0 space-y-1 wrap-anywhere">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
                <UiBadge :tone="toneOf('request', r)">{{ requestStatus(r) }}</UiBadge>
                <span class="text-steel">{{ r.process }}</span>
                <time class="text-steel tabular-nums" :datetime="r.created_at">{{ shortDateTime(r.created_at) }}</time>
              </div>
              <button v-if="r.process_instance_id" :id="`case-${r.process_instance_id}`" type="button" class="block cursor-pointer text-left font-semibold text-charcoal hover:text-blue-deep hover:underline"
                :disabled="!!busy" @click="openCase(r)">{{ r.title || r.process }}</button>
              <strong v-else>{{ r.title }}</strong>
              <p v-if="r.guidance?.summary && (!isSupplement(r) || !r.comment)" class="text-small text-steel">{{ r.guidance.summary }}</p>
              <p v-if="r.escalation" class="text-small text-amber">Tự động chuyển cấp: {{ r.escalation }}</p>
              <p v-if="r.comment" class="text-small text-steel">Ý kiến: {{ r.comment }}</p>
              <details v-if="r.aiReview" class="text-small text-steel">
                <summary class="cursor-pointer py-1">Nhận xét AI · {{ VERDICT_LABEL[r.aiVerdict as string] }}</summary>
                {{ r.aiReview }}
              </details>
            </div>
            <UiButton v-if="isSupplement(r) && r.taskId" variant="primary" class="justify-self-start" :disabled="!!busy"
              @click="navigate('task', { id: r.taskId }, { tu: 'mine' })">Xử lý</UiButton>
            <UiButton v-else-if="r.process_instance_id" :id="`track-${r.process_instance_id}`" class="justify-self-start" :disabled="!!busy"
              @click="navigate('track', { id: r.process_instance_id })">{{ r.guidance?.nextAction === 'documents' ? r.guidance.label : 'Theo dõi' }}</UiButton>
          </li>
        </ul>
      </template>
    </UiTable>
  </UiPanel>
</template>
