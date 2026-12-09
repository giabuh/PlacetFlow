<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The open confirmations of the integration map as a list: a filter by kind, and per item its generic title (never a record
     value), source, who handles it, how long it has waited, its newest ticket and, when the viewer may act, a link to the task. -->
<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import { routeOf } from '../../core/router.ts'
import { OPEN_STATE, type BanDoMapData } from './ban-do.ts'
import { stateOf } from './phieu.ts'
import { ALL, ageText, handlerOf, kindFilters, viecRows, type ViecItem } from './viec-cho.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'

const props = defineProps({ map: { type: Object as PropType<BanDoMapData>, required: true } })
const items = computed(() => props.map.open as ViecItem[])
const kind = ref(ALL)
const filters = computed(() => kindFilters(items.value))
const rows = computed(() => viecRows(items.value, props.map.sources, kind.value))
// A reload can remove the chosen kind: fall back to all rather than an empty list.
watch(filters, (f) => { if (!f.some((x) => x.key === kind.value)) kind.value = ALL })
</script>

<template>
  <UiPanel id="viec-cho-xac-nhan" title="Việc đang chờ xác nhận">
    <p v-if="!items.length" class="text-body text-fog">Không có việc nào đang chờ.</p>
    <template v-else>
      <div class="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo loại việc">
        <button v-for="f in filters" :key="f.key" type="button" :aria-pressed="kind === f.key"
          class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-button border px-3 text-body transition-colors"
          :class="kind === f.key ? 'border-ash bg-canvas font-semibold text-charcoal' : 'border-canvas text-slate hover:bg-paper'" @click="kind = f.key">
          <span>{{ f.label }}</span>
          <span class="rounded-pill bg-paper px-1.5 py-0.5 text-micro text-fog">{{ f.count }}</span>
        </button>
      </div>
      <ul class="divide-y divide-ash">
        <li v-for="row in rows" :key="row.id" class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2">
              <UiBadge tone="neutral">{{ row.kind }}</UiBadge>
              <span :id="`xung-dot-${row.id}`" class="text-body font-medium text-charcoal">{{ row.title }}</span>
            </p>
            <p class="mt-1 text-small text-fog" :class="row.unit ? '' : 'italic'">{{ row.owner }}</p>
            <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-steel">
              <span>{{ handlerOf(row) }}</span>
              <span v-if="ageText(row.taoLuc)">{{ ageText(row.taoLuc) }}</span>
              <UiBadge v-if="row.state !== 'mo'" :tone="OPEN_STATE[row.state]?.tone ?? 'neutral'">{{ OPEN_STATE[row.state]?.label ?? row.state }}</UiBadge>
              <!-- The conflict's newest data change ticket, opened on the tickets panel. -->
              <a v-if="row.phieu" :href="routeOf('lienThong', {}, { phieu: row.phieu.id })" class="rounded-pill">
                <UiBadge :tone="stateOf(row.phieu).tone">{{ row.phieu.ma }} · {{ stateOf(row.phieu).label }}</UiBadge>
              </a>
            </p>
          </div>
          <a v-if="row.viecId" :href="routeOf('task', { id: row.viecId })"
            class="inline-flex h-9 items-center rounded-button text-body font-medium text-blue hover:underline" :aria-label="`Mở việc: ${row.title}`">Mở việc</a>
        </li>
      </ul>
    </template>
  </UiPanel>
</template>
