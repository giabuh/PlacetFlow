<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tổ chức tại ngày (spec 3, C5): the units, the roles that approve for them and their money as they stood on a past day beside today, and what
     changed since that day. GET /api/theo-ngay answers both days. Tra cứu shows it when its date is not today. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { date } from '../../core/format.ts'
import { T, t } from '../../core/terms.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import { unitRows, changeText, figureLine, type TheoNgayData } from './hop-den.ts'

// ngay: a valid past day (yyyy-mm-dd); Tra cứu checks it before showing this block.
const props = defineProps({ ngay: { type: String, required: true } })
const run = inject(RUN)!
const answer = ref<TheoNgayData | null>(null)
const loaded = ref(false)
let alive = true
let seen = 0
onBeforeUnmount(() => { alive = false })

// The latest request wins: a slower answer for an earlier date is dropped.
function load() {
  const mine = ++seen
  const asked = props.ngay
  run('Đang tải…', async () => {
    try {
      const found = await api<TheoNgayData>(`/theo-ngay?ngay=${encodeURIComponent(asked)}`)
      if (mine === seen) { answer.value = found; loaded.value = true }
    } catch (e) {
      if (alive && mine === seen) throw e
    }
  })
}
watch(() => props.ngay, load, { immediate: true })
watch(inject(RELOAD)!, load)

// The date the table shows is the one it was answered for, so title and data never disagree.
const shown = computed(() => answer.value?.ngay.ngay ?? '')
const rows = computed(() => (answer.value ? unitRows(answer.value.ngay, answer.value.homNay) : []))
const changes = computed(() => answer.value?.ngay.thay_doi ?? [])
const columns = computed(() => [
  { key: 'label', label: T('donVi'), primary: true },
  { key: 'head', label: 'Vai trò duyệt', class: 'min-w-40' },
  { key: 'then', label: 'Tại ngày', class: 'min-w-60' },
  { key: 'now', label: 'Hôm nay', class: 'min-w-60' },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel flush :title="shown ? `${T('donVi')} tại ngày ${date(shown + 'T12:00:00+07:00')} và hôm nay` : T('donVi')">
      <UiTable :columns="columns" :rows="rows" row-key="unit" :page-size="20" :empty="loaded ? `Chưa ghi nhận ${t('donVi')} nào.` : 'Đang tải…'">
        <template #cell-label="{ row }">
          <span class="block font-medium">{{ row.label }}</span>
          <span v-if="row.note" class="block text-micro text-amber">{{ row.note }}</span>
        </template>
        <template #cell-head="{ row }">
          <span class="block">Tại ngày: {{ row.head || '—' }}</span>
          <span class="block text-fog">Hôm nay: {{ row.headNow || '—' }}</span>
        </template>
        <template #cell-then="{ row }"><span class="whitespace-normal">{{ figureLine(row.then) }}</span></template>
        <template #cell-now="{ row }"><span class="whitespace-normal">{{ figureLine(row.now) }}</span></template>
      </UiTable>
    </UiPanel>

    <UiPanel title="Thay đổi từ ngày đó">
      <ul v-if="changes.length" class="flex flex-col gap-3">
        <li v-for="(c, i) in changes" :key="`${c.key}-${c.at}-${i}`" class="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
          <time :datetime="c.at" class="shrink-0 text-small text-fog tabular-nums">{{ date(c.at) }}</time>
          <span class="min-w-0 wrap-anywhere"><b class="font-medium">{{ c.label }}</b> · {{ changeText(c) }}</span>
        </li>
      </ul>
      <p v-else class="text-fog">{{ loaded ? 'Không có thay đổi nào được ghi nhận từ ngày đó.' : 'Đang tải…' }}</p>
    </UiPanel>
  </div>
</template>
