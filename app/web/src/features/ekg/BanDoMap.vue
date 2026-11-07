<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The integration map (spec 2, C9) for its viewers: a block per department source, a line labelled with the number of
     entities two sources share, the same numbers in a table, then the open confirmations by owner. Plain SVG like the
     impact panel's graph; the tables carry every number, so the drawing is never the only way to read them. -->
<script setup>
import { computed } from 'vue'
import { t, T } from '../../core/terms.js'
import { dateTime } from '../../core/format.js'
import { BLOCK, OPEN_STATE, linkedShare, mapLayout, openCounts, openTotal, openText, openRows } from './ban-do.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'

const props = defineProps({ map: { type: Object, required: true } })
const layout = computed(() => mapLayout(props.map.sources, props.map.links))
const counts = computed(() => openCounts(props.map.open))
const sources = computed(() => props.map.sources.map((s) => ({ ...s, lone: s.records - s.linked, open: openText(counts.value.get(s.view)) })))
const name = computed(() => new Map(props.map.sources.map((s) => [s.key, s])))
const pairs = computed(() => layout.value.lines.map((l) => {
  const [a, b] = l.key.split('|')
  return { key: l.key, a: name.value.get(a), b: name.value.get(b), shared: l.shared }
}))
const pairColumns = [
  { key: 'a', label: 'Nguồn', primary: true },
  { key: 'b', label: 'Nguồn' },
  { key: 'shared', label: 'Thực thể chung' },
]
const open = computed(() => openRows(props.map.open))
const waiting = (b) => { const n = openTotal(counts.value.get(b.view)); return n ? `${n} việc đang chờ` : 'Không có việc chờ' }
const synced = computed(() => (props.map.state?.syncedAt ? `Đồ thị tri thức cập nhật lúc ${dateTime(props.map.state.syncedAt)}` : 'Đồ thị tri thức chưa đồng bộ lần nào'))
// About 0.55 em a character: 20 characters at 15 px fit a block.
const short = (s) => (String(s ?? '').length > 20 ? `${s.slice(0, 19)}…` : s ?? '')

const sourceColumns = computed(() => [
  { key: 'department', label: `Nguồn của ${t('phongBan')}`, primary: true },
  { key: 'records', label: 'Bản ghi' },
  { key: 'linked', label: 'Đã liên kết' },
  { key: 'lone', label: 'Chưa liên kết' },
  { key: 'open', label: 'Đang chờ xác nhận' },
])
const openColumns = computed(() => [
  { key: 'title', label: 'Nội dung', primary: true },
  { key: 'kind', label: 'Loại' },
  { key: 'owner', label: `${T('donVi')} xử lý` },
  { key: 'state', label: 'Trạng thái' },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="map.state?.error" tone="error">Lần đồng bộ gần nhất bị lỗi: {{ map.state.error }}</UiAlert>
    <UiPanel title="Liên thông giữa các nguồn" :description="synced">
      <p v-if="!map.sources.length" class="text-body text-fog">Chưa có nguồn nào được đưa vào đồ thị tri thức.</p>
      <figure v-else class="hidden md:block">
        <!-- Never wider than drawn: stretched to a wide panel, the 15 px labels grew to twice the page's text. -->
        <svg :viewBox="`0 0 ${layout.width} ${layout.height}`" :style="`max-width: ${layout.width}px`" class="mx-auto mb-2 block h-auto w-full" role="img"
          :aria-label="`Bản đồ liên thông: ${layout.blocks.length} nguồn, ${layout.lines.length} cặp nguồn có thực thể chung`">
          <g v-for="l in layout.lines" :key="l.key">
            <line :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" stroke-width="2" class="stroke-smoke" />
            <rect :x="l.mx - 36" :y="l.my - 13" width="72" height="26" rx="13" stroke-width="1.5" class="fill-canvas stroke-smoke" />
            <text :x="l.mx" :y="l.my + 5" text-anchor="middle" font-size="14" class="fill-charcoal">{{ l.shared }} chung</text>
          </g>
          <g v-for="b in layout.blocks" :key="b.key">
            <rect :x="b.x - BLOCK.width / 2" :y="b.y - BLOCK.height / 2" :width="BLOCK.width" :height="BLOCK.height" rx="8" stroke-width="1.5"
              class="fill-canvas stroke-steel" />
            <text :x="b.x" :y="b.y - 24" text-anchor="middle" font-size="15" font-weight="600" class="fill-charcoal">{{ short(b.department) }}</text>
            <text :x="b.x" :y="b.y - 4" text-anchor="middle" font-size="14" class="fill-steel">{{ short(b.label) }}</text>
            <text :x="b.x" :y="b.y + 16" text-anchor="middle" font-size="13" class="fill-steel">{{ linkedShare(b) }}% liên kết ({{ b.linked }}/{{ b.records }})</text>
            <text :x="b.x" :y="b.y + 34" text-anchor="middle" font-size="13" class="fill-steel">{{ waiting(b) }}</text>
          </g>
        </svg>
        <figcaption class="text-micro text-fog">
          Mỗi khối là một nguồn dữ liệu của một {{ t('phongBan') }}: phần trăm bản ghi đã liên kết (số đã liên kết trên tổng số) và số việc đang chờ xác nhận; số trên đường nối là số thực thể
          (nhà cung cấp, người, loại chi) hai nguồn cùng nói tới; các số này cũng có trong bảng "Nguồn dùng chung thực thể" bên dưới.
        </figcaption>
      </figure>
    </UiPanel>
    <UiPanel v-if="pairs.length" flush title="Nguồn dùng chung thực thể">
      <UiTable :columns="pairColumns" :rows="pairs" row-key="key" :page-size="20" empty="Chưa có cặp nguồn nào.">
        <template #cell-a="{ row }"><span class="font-medium">{{ row.a.department }}</span> · {{ row.a.label }}</template>
        <template #cell-b="{ row }"><span class="font-medium">{{ row.b.department }}</span> · {{ row.b.label }}</template>
      </UiTable>
    </UiPanel>
    <UiPanel flush title="Nguồn trong đồ thị">
      <UiTable :columns="sourceColumns" :rows="sources" row-key="key" :page-size="20" empty="Chưa có nguồn nào.">
        <template #cell-department="{ row }"><span class="font-medium">{{ row.department }}</span> · {{ row.label }}</template>
        <template #cell-linked="{ row }">{{ row.linked }} ({{ linkedShare(row) }}%)</template>
      </UiTable>
    </UiPanel>
    <UiPanel id="viec-cho-xac-nhan" flush title="Việc đang chờ xác nhận" :description="`Theo ${t('donVi')} được giao; dữ liệu lệch chưa có nguồn gốc để đối chiếu nằm cuối.`">
      <UiTable :columns="openColumns" :rows="open" :page-size="20" empty="Không có việc nào đang chờ.">
        <template #cell-title="{ row }"><span class="whitespace-normal">{{ row.title }}</span></template>
        <template #cell-owner="{ row }"><span :class="row.unit ? '' : 'text-fog'">{{ row.owner }}</span></template>
        <template #cell-state="{ row }">
          <UiBadge :tone="OPEN_STATE[row.state]?.tone ?? 'neutral'">{{ OPEN_STATE[row.state]?.label ?? row.state }}</UiBadge>
        </template>
      </UiTable>
    </UiPanel>
  </div>
</template>
