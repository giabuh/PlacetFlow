<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Table of loaded rows with optional search and paging. Below 760px each row becomes a stacked block:
     the `primary` column on top, other columns as "label: value", the `actions` column last.
     `v-model:query` (optional) shares the search text, so a parent can apply filterRows with the same `search` and know the
     rows shown; the `toolbar` slot puts the parent's filters in the same bar as the search. When the table is wider than
     its card, a shade on the right edge says more columns are hidden there, until it is scrolled to the end. -->
<script setup lang="ts" generic="T extends Record<string, unknown>">
import { ref, computed, watch, onBeforeUnmount, type PropType } from 'vue'
import { filterRows, pageOf, pageWindow } from './table.ts'

type TableColumn = { key: string; label: string; primary?: boolean; actions?: boolean; class?: string }

const props = defineProps({
  columns: { type: Array as PropType<TableColumn[]>, required: true },
  rows: { type: Array as PropType<T[]>, required: true },
  rowKey: { type: [String, Function] as PropType<string | ((row: T) => string | number)>, default: 'id' },
  search: Function as PropType<(row: T) => unknown[]>,
  searchLabel: { type: String, default: 'Tìm kiếm…' },
  pageSize: { type: Number, default: 10 },
  empty: { type: String, default: 'Chưa có dữ liệu.' },
})

const query = defineModel('query', { type: String, default: '' })
const page = ref(1)
const keyOf = (row: T): string | number => (typeof props.rowKey === 'function' ? props.rowKey(row) : row[props.rowKey] as string | number)
// A new search or a different set of rows (a filter changed) starts again on page 1; a re-render with the same rows does not.
watch([query, () => props.rows.map(keyOf).join('\n')], () => { page.value = 1 })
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

const pager = 'size-8 cursor-pointer rounded-full border text-small disabled:cursor-not-allowed disabled:opacity-55'
// Colours are split by state: two utilities of one property in a class list resolve by stylesheet order, not position, so the current page must not also carry the idle ones.
const idle = 'border-ash bg-canvas text-charcoal hover:bg-paper'
const current = 'border-blue bg-blue text-canvas hover:bg-blue-deep'
</script>

<template>
  <div class="min-w-0">
    <div v-if="search || $slots.toolbar" class="flex flex-wrap gap-3 border-b border-ash px-4.5 py-3" :class="$slots.toolbar ? 'items-end' : 'items-center'">
      <slot name="toolbar" />
      <!-- The input has no outline of its own; on keyboard focus the whole box gets the blue ring every control has. -->
      <label v-if="search" class="flex h-9 w-full items-center gap-2 rounded-input border border-smoke bg-canvas px-3 hover:border-smoke-hover focus-within:border-brand-500 focus-within:shadow-focus has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue sm:w-75">
        <span class="text-fog" aria-hidden="true">⌕</span>
        <input v-model="query" type="search" :placeholder="searchLabel" :aria-label="searchLabel"
          class="min-w-0 flex-1 border-0 bg-transparent text-body outline-none" />
      </label>
      <span class="ml-auto text-body text-fog" aria-live="polite"><b class="font-bold tabular-nums text-charcoal">{{ view.total }}</b> kết quả</span>
    </div>

    <slot v-if="view.total && $slots.list" name="list" :rows="view.rows" />
    <template v-else-if="view.total">
      <div class="relative hidden md:block">
        <div ref="scroller" class="relative overflow-x-auto" @scroll.passive="measure">
          <table class="w-full border-collapse">
            <thead>
              <tr>
                <th v-for="c in columns" :key="c.key" scope="col"
                  class="whitespace-nowrap border-b-2 border-card-border bg-paper h-10 px-3.5 text-left align-middle text-micro font-semibold text-fog first:pl-4.5 last:pr-4.5 not-last:border-r not-last:border-grid-line">
                  <span :class="{ 'sr-only': c.actions }">{{ c.label }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in view.rows" :key="keyOf(row)" class="hover:bg-row-hover last:*:border-b-0">
                <td v-for="c in columns" :key="c.key" class="h-11 border-b border-ash px-3.5 py-2.5 align-middle text-body first:pl-4.5 last:pr-4.5 not-last:border-r not-last:border-grid-line"
                  :class="c.class ?? (c.primary ? 'w-full min-w-60 wrap-anywhere' : 'whitespace-nowrap')">
                  <div v-if="c.actions" class="flex items-center gap-3"><slot :name="`cell-${c.key}`" :row="row" /></div>
                  <slot v-else :name="`cell-${c.key}`" :row="row">{{ row[c.key] }}</slot>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="more" class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-smoke to-transparent" aria-hidden="true"></div>
      </div>

      <ul class="md:hidden">
        <li v-for="row in view.rows" :key="keyOf(row)" class="flex flex-col gap-2 border-b border-ash px-4 py-3 text-small wrap-anywhere">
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
    <p v-else class="px-4.5 py-10 text-center text-fog">{{ query.trim() ? 'Không có kết quả khớp từ khóa.' : empty }}</p>

    <nav v-if="view.pages > 1" aria-label="Phân trang" class="flex flex-wrap items-center justify-between gap-3 px-4.5 py-3.5">
      <span class="text-body text-fog">Hiển thị {{ view.from }}–{{ view.to }} trên {{ view.total }}</span>
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" :class="[pager, idle]" :disabled="view.page === 1" aria-label="Trang trước" @click="page = view.page - 1">←</button>
        <template v-for="(n, i) in pageWindow(view.page, view.pages)" :key="n ?? `gap-${i}`">
          <span v-if="n === null" class="w-4 text-center text-fog" aria-hidden="true">…</span>
          <button v-else type="button" :class="[pager, n === view.page ? current : idle]"
            :aria-current="n === view.page ? 'page' : undefined" @click="page = n">{{ n }}</button>
        </template>
        <button type="button" :class="[pager, idle]" :disabled="view.page === view.pages" aria-label="Trang sau" @click="page = view.page + 1">→</button>
      </div>
    </nav>
  </div>
</template>
