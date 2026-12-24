<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Cases that came in against cases that were finished, a pair of bars per week (per day over seven days), the newest first. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { OverviewChart } from '../../../../server/insights/types.ts'
import { number } from '../../core/format.ts'
import { flowRows } from './flow.ts'

const props = defineProps<{ chart: OverviewChart }>()
const FILL = ['bg-blue', 'bg-green']
const rows = computed(() => flowRows(props.chart))
const most = computed(() => Math.max(1, ...rows.value.flatMap((r) => r.values)))
const names = computed(() => props.chart.series.map((s) => s.label))
</script>

<template>
  <p v-if="!rows.some((r) => r.values.some(Boolean))" class="text-fog">Chưa có dữ liệu trong kỳ.</p>
  <div v-else class="flex flex-col gap-3">
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-small text-steel" aria-hidden="true">
      <li v-for="(name, i) in names" :key="name" class="flex items-center gap-2"><span class="size-2 rounded-pill" :class="FILL[i]"></span>{{ name }}</li>
    </ul>
    <ul class="flex flex-col gap-2.5 text-small">
      <li v-for="r in rows" :key="r.label" class="flex items-center gap-3">
        <span class="w-24 shrink-0 text-steel tabular-nums">{{ r.label }}</span>
        <span class="flex min-w-0 flex-1 flex-col gap-1">
          <span v-for="(v, i) in r.values" :key="i" class="flex items-center gap-2">
            <span class="sr-only">{{ names[i] }}:</span>
            <span class="flex min-w-0 flex-1"><span class="h-2 rounded-pill" :class="FILL[i]" :style="{ width: `${(v / most) * 100}%` }" aria-hidden="true"></span></span>
            <span class="w-8 shrink-0 text-right font-semibold tabular-nums">{{ number(v) }}</span>
          </span>
        </span>
      </li>
    </ul>
  </div>
</template>
