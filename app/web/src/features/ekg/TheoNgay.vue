<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tổ chức theo ngày (spec 3, C5): the units, their heads and money as they stood on a chosen day beside today, and what
     changed since that day. GET /api/theo-ngay answers both days. -->
<script setup>
import { ref, computed, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { date } from '../../core/format.js'
import { T, t } from '../../core/terms.js'
import { input } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { unitRows, changeText, figureLine } from './hop-den.js'

defineProps({ busy: String })
const run = inject(RUN)

// Vietnam's calendar day, as yyyy-mm-dd.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const monthAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10)
const ngay = ref(monthAgo)
const answer = ref(null)
const loaded = ref(false)
let alive = true
let seen = 0
onBeforeUnmount(() => { alive = false })

const valid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(ngay.value) && ngay.value <= today && ngay.value >= '2000-01-01')
// The latest request wins: a slower answer for an earlier date is dropped.
function load() {
  if (!valid.value) { seen++; answer.value = null; loaded.value = false; return }
  const mine = ++seen
  const asked = ngay.value
  run('Đang tải…', async () => {
    try {
      const found = await api(`/theo-ngay?ngay=${encodeURIComponent(asked)}`)
      if (mine === seen) { answer.value = found; loaded.value = true }
    } catch (e) {
      if (alive && mine === seen) throw e
    }
  })
}
onMounted(load)
watch(ngay, load)
watch(inject(RELOAD), load)

// The date the table shows is the one it was answered for, so title and data never disagree.
const shown = computed(() => answer.value?.ngay.ngay ?? '')
const rows = computed(() => (answer.value ? unitRows(answer.value.ngay, answer.value.homNay) : []))
const changes = computed(() => answer.value?.ngay.thay_doi ?? [])
const columns = computed(() => [
  { key: 'label', label: T('donVi'), primary: true },
  { key: 'head', label: 'Người đứng đầu', class: 'min-w-40' },
  { key: 'then', label: 'Tại ngày', class: 'min-w-60' },
  { key: 'now', label: 'Hôm nay', class: 'min-w-60' },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel title="Chọn ngày" description="Xem tổ chức như đã ghi nhận đến hết ngày này.">
      <label class="flex max-w-xs flex-col gap-1.5 text-small font-medium">
        Ngày
        <input v-model="ngay" type="date" :max="today" min="2000-01-01" :class="input" />
      </label>
      <UiAlert v-if="!valid" tone="error" class="mt-3">Ngày không hợp lệ</UiAlert>
    </UiPanel>

    <UiPanel flush :title="shown ? `${T('donVi')} tại ngày ${date(shown + 'T12:00:00+07:00')} và hôm nay` : T('donVi')">
      <UiTable :columns="columns" :rows="rows" row-key="unit" :page-size="20" :empty="loaded ? `Chưa ghi nhận ${t('donVi')} nào.` : (valid ? 'Đang tải…' : 'Chọn một ngày hợp lệ.')">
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
      <p v-else class="text-fog">{{ loaded ? 'Không có thay đổi nào được ghi nhận từ ngày đó.' : valid ? 'Đang tải…' : 'Chọn một ngày hợp lệ.' }}</p>
    </UiPanel>
  </div>
</template>
