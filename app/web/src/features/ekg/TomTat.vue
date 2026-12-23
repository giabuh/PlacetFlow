<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The summary strip of the integration map page (spec §2): pending work, the three connection levels, how much of the
     records is linked and, for the system administrator, the spent-budget check with its per-unit table. A viewer without
     the map gets no pending and linked cells; the budget cell needs `nganSach` (tuDienView(...).nganSach). -->
<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import { number } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { pendingSummary } from './viec-cho.ts'
import type { MapOpenItem, MapSource } from './ban-do.ts'
import type { TuDienViewResult } from './tu-dien.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiInfo from '../../ui/UiInfo.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'

type Budget = TuDienViewResult['nganSach']
// open / sources: null while the map is not there (not allowed or failed to load); a count of null shows "—".
const props = defineProps({
  tep: { type: Number as PropType<number | null>, default: null },
  tuDoc: { type: Number as PropType<number | null>, default: null },
  ghi: { type: Number as PropType<number | null>, default: null },
  open: { type: Array as PropType<Array<MapOpenItem & { nguoiXuLy?: string }> | null>, default: null },
  sources: { type: Array as PropType<MapSource[] | null>, default: null },
  nganSach: { type: Object as PropType<Budget | null>, default: null },
})

const pending = computed(() => (props.open ? pendingSummary(props.open) : null))
const levels = computed(() => [
  { key: 'tep', label: 'Mức 1 · Tải tệp', n: props.tep },
  { key: 'doc', label: 'Mức 2 · Tự đọc', n: props.tuDoc },
  { key: 'ghi', label: 'Mức 3 · Đọc và ghi', n: props.ghi },
])
const linked = computed(() => {
  if (!props.sources) return null
  const records = props.sources.reduce((a, s) => a + s.records, 0)
  const done = props.sources.reduce((a, s) => a + s.linked, 0)
  return { records, done, pct: records ? Math.round((done / records) * 100) : 0 }
})
const toList = () => document.getElementById('viec-cho-xac-nhan')?.scrollIntoView({ block: 'start' })

const budget = computed(() => props.nganSach)
const lech = computed(() => budget.value?.rows.filter((r) => !r.khop).length ?? 0)
// Differing units first; the table opens by itself when any differs.
const budgetRows = computed(() => [...(budget.value?.rows ?? [])].sort((a, b) => Number(a.khop) - Number(b.khop)))
const showBudget = ref(!!budget.value?.coLech)
watch(() => budget.value?.coLech, (now) => { if (now) showBudget.value = true })
const budgetColumns = computed(() => [
  { key: 'tenDonVi', label: T('donVi'), primary: true },
  { key: 'soGhi', label: 'Sổ ghi' },
  { key: 'doThi', label: 'Đồ thị' },
  { key: 'badge', label: 'So sánh' },
])
const figure = (n: number | null | undefined) => (n == null ? '—' : number(n, 0))
</script>

<template>
  <UiPanel id="muc-ket-noi" aria-label="Tóm tắt liên thông">
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <div v-if="pending" class="flex flex-col gap-1">
        <p class="text-micro text-fog">Việc đang chờ</p>
        <template v-if="pending.count">
          <p class="flex flex-wrap items-center gap-2 text-body font-semibold text-ink">
            <UiBadge tone="wait">{{ pending.count }} việc</UiBadge>
            <span>{{ pending.units }} {{ t('donVi') }}</span>
          </p>
          <a href="#viec-cho-xac-nhan" class="w-fit text-small text-blue underline" @click.prevent="toList">Xem danh sách</a>
        </template>
        <p v-else class="text-body text-steel">Không có việc chờ</p>
      </div>

      <div class="flex flex-col gap-1">
        <p class="flex items-center gap-2 text-micro text-fog">
          <span>Mức kết nối</span>
          <span>Ba mức là gì?</span>
          <UiInfo id="info-muc" down :lines="['Mức 1 · Tải tệp: phòng làm trên Excel, trưởng phòng hoặc người được giao tải tệp CSV.', 'Mức 2 · Tự đọc: IT kết nối một lần, PlacetFlow tự đọc lại theo lịch.', 'Mức 3 · Đọc và ghi: kết quả đã duyệt gửi sang phần mềm của phòng, phần mềm đó tự ghi.']" />
        </p>
        <ul class="flex flex-wrap gap-1.5">
          <li v-for="l in levels" :key="l.key" class="rounded-pill border border-ash px-2 py-0.5 text-small text-charcoal">{{ l.label }} · {{ l.n === null ? '—' : l.n }}</li>
        </ul>
      </div>

      <div v-if="linked" class="flex flex-col gap-1">
        <p class="text-micro text-fog">Bản ghi đã liên kết</p>
        <p class="text-body font-semibold text-ink">{{ number(linked.done, 0) }} / {{ number(linked.records, 0) }} · {{ linked.pct }}%</p>
        <div class="h-1.5 w-full overflow-hidden rounded-pill bg-paper" aria-hidden="true"><div class="h-full bg-blue" :style="`width: ${linked.pct}%`"></div></div>
      </div>

      <div v-if="budget" class="flex flex-col gap-1">
        <p class="text-micro text-fog">Đối soát ngân sách</p>
        <p v-if="budget.state === 'loi'" class="text-body text-fog">Chưa đọc được số ngân sách.</p>
        <p v-else-if="budget.state === 'chua-dong-bo'" class="text-body text-fog">Đồ thị chưa đồng bộ lần nào, chưa so được.</p>
        <template v-else>
          <p class="flex flex-wrap items-center gap-2 text-body font-semibold text-ink">
            <UiBadge :tone="lech ? 'bad' : 'good'">{{ lech ? `${lech}/${budget.rows.length} lệch` : `${budget.rows.length}/${budget.rows.length} ${t('donVi')} khớp` }}</UiBadge>
          </p>
        </template>
        <UiButton v-if="budget.state !== 'loi' && budget.rows.length" variant="quiet" size="sm"
          :aria-expanded="showBudget" aria-controls="ngan-sach-don-vi" @click="showBudget = !showBudget">Xem từng {{ t('donVi') }}</UiButton>
      </div>
    </div>

    <div v-if="budget && budget.state !== 'loi' && showBudget && budget.rows.length" id="ngan-sach-don-vi" class="mt-4 border-t border-paper pt-4">
      <UiTable :columns="budgetColumns" :rows="budgetRows" row-key="donVi" :page-size="20">
        <template #cell-soGhi="{ row }">{{ figure(row.soGhi) }}</template>
        <template #cell-doThi="{ row }">{{ figure(row.doThi) }}</template>
        <template #cell-badge="{ row }">
          <UiBadge v-if="row.badge" :tone="row.khop ? 'good' : 'bad'">{{ row.badge }}</UiBadge>
        </template>
      </UiTable>
    </div>
  </UiPanel>
</template>
