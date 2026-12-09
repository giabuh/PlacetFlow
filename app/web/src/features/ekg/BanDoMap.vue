<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The integration map (spec 2, C9) for its viewers: a frame per department with a card per source, curved lines that light
     up on hover labelled with the number of entities two sources share, or the same numbers in one table (the only view below md).
     Plain SVG like the impact panel's graph; the table carries every number, so the drawing is never the only way to read them. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { t } from '../../core/terms.ts'
import { dateTime } from '../../core/format.ts'
import { focusSet } from '../../ui/graph-draw.ts'
import { CARD, LABEL, linkedShare, departmentLayout, openCounts, openTotal, sourceRows, type BanDoMapData, type LayoutCard, type LayoutLine } from './ban-do.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiInfo from '../../ui/UiInfo.vue'

// ghi: the views at mức 3, which the tickets panel knows from their receive address.
const props = defineProps({ map: { type: Object as PropType<BanDoMapData>, required: true }, ghi: { type: Array as PropType<string[]>, default: () => [] } })
const layout = computed(() => departmentLayout(props.map.sources, props.map.links))
const counts = computed(() => openCounts(props.map.open))
const rows = computed(() => sourceRows(props.map))
const pending = (c: LayoutCard) => openTotal(counts.value.get(c.view))
const synced = computed(() => (props.map.state?.syncedAt ? `Đồ thị tri thức cập nhật lúc ${dateTime(props.map.state.syncedAt)}` : 'Đồ thị tri thức chưa đồng bộ lần nào'))
const short = (s: string | null | undefined, n: number) => (String(s ?? '').length > n ? `${String(s).slice(0, n - 1)}…` : String(s ?? ''))
// The drawing is the default from md up; below md only the table shows, so the toggle is hidden there.
const view = ref<'so-do' | 'bang'>('so-do')
// The progress bar inside a card: its full width and the part linked.
const BAR = CARD.width - 24
const filled = (c: LayoutCard) => Math.round((BAR * linkedShare(c)) / 100)
// Hovering a card keeps it, the cards it shares entities with and their lines clear; the rest fades.
const hovered = ref<string | null>(null)
const focus = computed(() => focusSet(layout.value.lines.map((l) => ({ src: l.a, dst: l.b })), hovered.value))
const faded = (key: string) => (focus.value && !focus.value.has(key) ? 'opacity-30' : '')
const lit = (l: LayoutLine) => !!hovered.value && (l.a === hovered.value || l.b === hovered.value)
const lineFaded = (l: LayoutLine) => (focus.value && !lit(l) ? 'opacity-30' : '')

const legend = computed(() => [
  `Mỗi khung là một ${t('phongBan')}, mỗi thẻ trong khung là một nguồn dữ liệu của nó, góc phải ghi mức kết nối (Tải tệp: ${t('phongBan')} tự tải lên; Tự đọc: PlacetFlow đọc từ phần mềm của ${t('phongBan')}; Tự đọc và ghi: PlacetFlow còn gửi thay đổi đã duyệt sang phần mềm đó); số bản ghi đã liên kết trên tổng số, và số việc đang chờ xác nhận nếu có; số trên đường nối là số thực thể (nhà cung cấp, người, loại chi) hai nguồn cùng nói tới; các số này cũng có trong bảng. Rê chuột vào một thẻ để làm rõ các đường nối của nó.`,
])
const columns = computed(() => [
  { key: 'source', label: 'Nguồn', primary: true },
  { key: 'records', label: 'Bản ghi' },
  { key: 'linked', label: 'Đã liên kết' },
  { key: 'open', label: 'Đang chờ' },
  { key: 'shared', label: 'Dùng chung với' },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="map.state?.error" tone="error">Lần đồng bộ gần nhất bị lỗi: {{ map.state.error }}</UiAlert>
    <UiPanel title="Bản đồ liên thông" :description="synced">
      <template v-if="map.sources.length" #actions>
        <div class="hidden gap-1 md:flex" role="group" aria-label="Cách xem">
          <UiButton size="sm" class="aria-pressed:border-charcoal aria-pressed:bg-ash" :aria-pressed="view === 'so-do'" @click="view = 'so-do'">Sơ đồ</UiButton>
          <UiButton size="sm" class="aria-pressed:border-charcoal aria-pressed:bg-ash" :aria-pressed="view === 'bang'" @click="view = 'bang'">Bảng</UiButton>
        </div>
      </template>
      <p v-if="!map.sources.length" class="text-body text-fog">Chưa có nguồn nào được đưa vào đồ thị tri thức.</p>
      <template v-else>
        <figure :class="view === 'so-do' ? 'hidden md:block' : 'hidden'">
          <!-- Never wider than drawn: stretched to a wide panel, the labels grew to twice the page's text. -->
          <svg :viewBox="`0 0 ${layout.width} ${layout.height}`" :style="`max-width: ${layout.width}px`" class="mx-auto mb-2 block h-auto w-full" role="img"
            :aria-label="`Bản đồ liên thông: ${layout.cards.length} nguồn, ${layout.lines.length} cặp nguồn có thực thể chung`">
            <g v-for="f in layout.frames" :key="f.department">
              <rect :x="f.x" :y="f.y" :width="f.w" :height="f.h" rx="12" stroke-width="1" class="fill-paper-soft stroke-ash" />
              <text :x="f.x + 14" :y="f.y + 26" font-size="15" font-weight="600" class="fill-charcoal">{{ short(f.department, 30) }}</text>
            </g>
            <path v-for="l in layout.lines" :key="l.key" :d="l.d" fill="none" :stroke-width="lit(l) ? 2.5 : 2" :class="[lit(l) ? 'stroke-blue' : 'stroke-smoke', lineFaded(l)]" />
            <g v-for="c in layout.cards" :key="c.key" :class="faded(c.key)" @pointerenter="hovered = c.key" @pointerleave="hovered = null">
              <rect :x="c.x" :y="c.y" :width="c.w" :height="c.h" rx="8" stroke-width="1.5" :class="pending(c) ? 'fill-canvas stroke-amber' : 'fill-canvas stroke-smoke'" />
              <text :x="c.x + 12" :y="c.y + 22" font-size="14" font-weight="500" class="fill-charcoal">{{ short(c.label, 20) }}</text>
              <text :x="c.x + c.w - 12" :y="c.y + 22" text-anchor="end" font-size="11" font-weight="600" :class="c.tep ? 'fill-amber' : 'fill-blue'">{{ c.tep ? 'Tải tệp' : ghi.includes(c.view) ? 'Tự đọc và ghi' : c.csv ? 'Tự đọc · link' : 'Tự đọc' }}</text>
              <rect :x="c.x + 12" :y="c.y + 32" :width="BAR" height="6" rx="3" class="fill-ash" />
              <rect v-if="filled(c)" :x="c.x + 12" :y="c.y + 32" :width="filled(c)" height="6" rx="3" class="fill-blue" />
              <text :x="c.x + 12" :y="c.y + 60" font-size="12" class="fill-steel">{{ c.linked }}/{{ c.records }} liên kết · {{ linkedShare(c) }}%</text>
              <template v-if="pending(c)">
                <rect :x="c.x + c.w - 124" :y="c.y + 46" width="112" height="20" rx="10" class="fill-amber-tint" />
                <text :x="c.x + c.w - 68" :y="c.y + 60" text-anchor="middle" font-size="12" class="fill-charcoal">{{ pending(c) }} việc đang chờ</text>
              </template>
            </g>
            <g v-for="l in layout.lines" :key="`n${l.key}`" :class="lineFaded(l)">
              <rect :x="l.mx - LABEL.width / 2" :y="l.my - LABEL.height / 2" :width="LABEL.width" :height="LABEL.height" rx="12" stroke-width="1.5" class="fill-canvas stroke-smoke" />
              <text :x="l.mx" :y="l.my + 5" text-anchor="middle" font-size="13" class="fill-charcoal">{{ l.shared }} chung</text>
            </g>
          </svg>
          <figcaption class="flex flex-wrap items-center gap-x-4 gap-y-1 text-micro text-fog">
            <span class="flex items-center gap-1.5"><span class="rounded-pill border border-smoke px-2 text-charcoal">n chung</span>thực thể chung</span>
            <span>Tải tệp · Tự đọc · Tự đọc và ghi: mức kết nối</span>
            <span class="flex items-center gap-1.5"><span class="size-3 rounded-sm border-2 border-amber"></span>có việc đang chờ</span>
            <UiInfo id="info-ban-do" :lines="legend" />
          </figcaption>
        </figure>
        <div :class="view === 'bang' ? '' : 'md:hidden'">
          <UiTable :columns="columns" :rows="rows" row-key="key" :page-size="20" empty="Chưa có nguồn nào.">
            <template #cell-source="{ row }"><span class="font-medium">{{ row.label }}</span> · {{ row.department }}</template>
            <template #cell-linked="{ row }">
              <span class="flex items-center gap-2">
                <span class="h-1.5 w-16 shrink-0 overflow-hidden rounded-pill bg-ash"><span class="block h-full bg-blue" :style="{ width: `${row.share}%` }"></span></span>
                {{ row.linked }} · {{ row.share }}%
              </span>
            </template>
            <template #cell-open="{ row }"><span :class="row.pending ? '' : 'text-fog'">{{ row.open }}</span></template>
            <template #cell-shared="{ row }">
              <span v-if="row.sharedWith.length">{{ row.sharedWith.map((o) => `${o.label} · ${o.shared}`).join(', ') }}</span>
              <span v-else class="text-fog">Chưa có</span>
            </template>
          </UiTable>
        </div>
      </template>
    </UiPanel>
  </div>
</template>
