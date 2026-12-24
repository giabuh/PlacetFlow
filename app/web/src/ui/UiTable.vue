<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Table of loaded rows with optional search and paging. Below 760px each row is drawn as a stacked block instead (never both, so an id in a cell stays one of its kind):
     the `primary` column on top, other columns as "label: value", the `actions` column last.
     `v-model:query` (optional) shares the search text, so a parent can apply filterRows with the same `search` and know the
     rows shown; the `toolbar` slot puts the parent's filters in the same bar as the search; the `empty` slot replaces the
     sentence for no rows (a UiEmpty with the next step). `v-model:page` (optional) keeps the page elsewhere, such as in the address. When the table is wider than its card, a shade on the right edge says more columns are hidden there, until it is scrolled to the end. `openable`: a press
     anywhere in a row says @open, beside the button or link in it that does the same for the keyboard. -->
<script setup lang="ts" generic="T extends Record<string, unknown>">
import { ref, computed, watch, onBeforeUnmount, type PropType } from 'vue'
import { filterRows, pageOf } from './table.ts'
import UiIcon from './UiIcon.vue'
import UiPager from './UiPager.vue'

type TableColumn = { key: string; label: string; primary?: boolean; actions?: boolean; class?: string; sticky?: boolean } // sticky: the first column, which stays in sight while the others scroll

const props = defineProps({
  columns: { type: Array as PropType<TableColumn[]>, required: true },
  rows: { type: Array as PropType<T[]>, required: true },
  rowKey: { type: [String, Function] as PropType<string | ((row: T) => string | number)>, default: 'id' },
  search: Function as PropType<(row: T) => unknown[]>,
  searchLabel: { type: String, default: 'Tìm kiếm…' },
  pageSize: { type: Number, default: 10 },
  empty: { type: String, default: 'Chưa có dữ liệu.' },
  openable: Boolean,
})
const emit = defineEmits<{ open: [row: T] }>()
// A control in the row does its own work, and words being marked are not a press.
function press(event: MouseEvent, row: T) {
  if (!props.openable || (event.target as HTMLElement).closest('a, button, input, label') || globalThis.getSelection?.()?.toString()) return
  emit('open', row)
}

const media = globalThis.matchMedia?.('(min-width: 760px)')
const wide = ref(media?.matches ?? true)
const widen = () => { wide.value = media!.matches }
media?.addEventListener('change', widen)
onBeforeUnmount(() => media?.removeEventListener('change', widen))

const query = defineModel('query', { type: String, default: '' })
const page = defineModel('page', { type: Number, default: 1 })
const keyOf = (row: T): string | number => (typeof props.rowKey === 'function' ? props.rowKey(row) : row[props.rowKey] as string | number)
// A new search or a different set of rows (a filter changed) starts again on page 1; a re-render with the same rows does not, nor the
// rows arriving, so a page kept in the address is opened again.
watch([query, () => props.rows.map(keyOf).join('\n')], (_, [, before]) => { if (before) page.value = 1 })
const filtered = computed(() => (props.search ? filterRows(props.rows, query.value, props.search) : props.rows))
const view = computed(() => pageOf(filtered.value, page.value, props.pageSize))
// Stacked blocks put the primary column first and the actions last, whatever the table order.
const stacked = computed(() => [...props.columns.filter((c) => c.primary), ...props.columns.filter((c) => !c.primary && !c.actions), ...props.columns.filter((c) => c.actions)])
// The scroll box exists only while there are rows: watched so the observer follows it in and out.
const scroller = ref<HTMLElement | null>(null)
const more = ref(false)
const measure = () => {
  const el = scroller.value
  more.value = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}
let observer: ResizeObserver | null = null
watch(scroller, (el) => {
  observer?.disconnect()
  observer = null
  if (el && typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(measure)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
  }
  measure()
}, { flush: 'post' })
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="min-w-0">
    <div v-if="search || $slots.toolbar" class="flex flex-wrap gap-3 border-b border-ash px-4.5 py-3" :class="$slots.toolbar ? 'items-end' : 'items-center'">
      <slot name="toolbar" />
      <label v-if="search" class="focus-frame flex h-10 w-full items-center gap-2 rounded-input border border-field bg-canvas px-3 hover:border-steel sm:w-75">
        <UiIcon name="search" class="text-fog" />
        <input v-model="query" type="search" :placeholder="searchLabel" :aria-label="searchLabel"
          class="min-w-0 flex-1 border-0 bg-transparent text-body pointer-coarse:text-title" />
      </label>
      <!-- Nothing narrowed: the length of the list says nothing new. -->
      <span class="ml-auto text-small text-fog" aria-live="polite"><template v-if="!search || query.trim()"><b class="font-semibold tabular-nums text-charcoal">{{ view.total }}</b> kết quả</template></span>
    </div>

    <slot v-if="view.total && $slots.list" name="list" :rows="view.rows" />
    <template v-else-if="view.total">
      <div v-if="wide" class="relative">
        <div ref="scroller" class="relative overflow-x-auto" @scroll.passive="measure">
          <table class="w-full border-collapse">
            <thead>
              <tr>
                <th v-for="c in columns" :key="c.key" scope="col"
                  class="whitespace-nowrap border-b border-ash bg-paper h-10 px-3.5 align-middle text-micro font-semibold text-steel first:pl-4.5 last:pr-4.5" :class="[c.class?.includes('text-right') ? 'text-right' : 'text-left', c.sticky && 'sticky left-0 z-10']">
                  <span :class="{ 'sr-only': c.actions }">{{ c.label }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in view.rows" :key="keyOf(row)" class="hover:bg-row-hover last:*:border-b-0" :class="openable && 'cursor-pointer'" @click="press($event, row)">
                <td v-for="c in columns" :key="c.key" class="h-11 border-b border-ash px-3.5 py-2.5 align-middle text-body first:pl-4.5 last:pr-4.5"
                  :class="[c.class ?? (c.primary ? 'w-full min-w-60 wrap-anywhere' : 'whitespace-nowrap'), c.sticky && 'sticky left-0 z-10 bg-canvas']">
                  <div v-if="c.actions" class="flex items-center gap-3"><slot :name="`cell-${c.key}`" :row="row" /></div>
                  <slot v-else :name="`cell-${c.key}`" :row="row">{{ row[c.key] }}</slot>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="more" class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-smoke to-transparent" aria-hidden="true"></div>
      </div>

      <ul v-else>
        <li v-for="row in view.rows" :key="keyOf(row)" class="flex flex-col gap-2 border-b border-ash px-4 py-3 text-small wrap-anywhere" :class="openable && 'cursor-pointer'" @click="press($event, row)">
          <template v-for="c in stacked" :key="c.key">
            <div v-if="c.primary" class="min-w-0"><slot :name="`cell-${c.key}`" :row="row">{{ row[c.key] }}</slot></div>
            <div v-else-if="c.actions" class="flex flex-wrap items-center gap-3"><slot :name="`cell-${c.key}`" :row="row">{{ row[c.key] }}</slot></div>
            <div v-else class="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span class="text-micro text-fog">{{ c.label }}:</span>
              <slot :name="`cell-${c.key}`" :row="row">{{ row[c.key] }}</slot>
            </div>
          </template>
        </li>
      </ul>
    </template>
    <slot v-else-if="$slots.empty && !query.trim()" name="empty" />
    <p v-else class="px-4.5 py-10 text-center text-fog">{{ query.trim() ? 'Không có kết quả khớp từ khóa.' : empty }}</p>

    <UiPager v-if="view.pages > 1" :model-value="view.page" :pages="view.pages" :note="`Hiển thị ${view.from}–${view.to} trên ${view.total}`" @update:model-value="page = $event" />
  </div>
</template>
