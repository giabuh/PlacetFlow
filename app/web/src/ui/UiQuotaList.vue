<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Giao diện V2: the limit of each unit as one thin bar, "used / limit" on the right. The bar is blue while there is
     room, amber from 80% used, red past the limit; the last two also say so in words, so colour is never the only
     carrier. A quota is { unit, used, limit, left } as /api/overview gives it (left may be below zero). -->
<script setup>
import { computed } from 'vue'
import { money } from '../core/format.js'

const props = defineProps({ quotas: { type: Array, required: true }, empty: { type: String, default: 'Chưa có định mức.' } })

const NEAR = 0.8
const BAR = { current: 'bg-blue', wait: 'bg-amber', bad: 'bg-red' }
const NOTE = { wait: 'text-amber', bad: 'text-red-deep' }
const rows = computed(() => props.quotas.map((q) => {
  const share = q.limit > 0 ? q.used / q.limit : 0
  const tone = q.left < 0 ? 'bad' : share >= NEAR ? 'wait' : 'current'
  const note = tone === 'bad' ? `Vượt hạn mức ${money(-q.left)}` : tone === 'wait' ? `Đã dùng trên ${NEAR * 100}% hạn mức, còn lại ${money(q.left)}` : ''
  return { ...q, tone, note, width: Math.min(100, Math.max(0, Math.round(share * 1000) / 10)) }
}))
</script>

<template>
  <p v-if="!quotas.length" class="py-6 text-center text-body text-fog">{{ empty }}</p>
  <ul v-else class="flex flex-col gap-4">
    <li v-for="q in rows" :id="q.code ? `dinh-muc-${q.code}` : undefined" :key="q.unit" class="min-w-0">
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-body">
        <span class="flex min-w-0 flex-wrap items-baseline gap-x-2"><span class="wrap-anywhere">{{ q.unit }}</span><slot name="action" :quota="q" /></span>
        <span class="shrink-0 tabular-nums"><span class="sr-only">Đã dùng </span>{{ money(q.used) }} / {{ money(q.limit) }}</span>
      </div>
      <div class="mt-1.5 h-1.5 rounded-pill bg-paper" aria-hidden="true">
        <div class="grow-x h-full rounded-pill" :class="BAR[q.tone]" :style="{ width: `${q.width}%` }"></div>
      </div>
      <p v-if="q.note" class="mt-1 text-small" :class="NOTE[q.tone]">{{ q.note }}</p>
    </li>
  </ul>
</template>
