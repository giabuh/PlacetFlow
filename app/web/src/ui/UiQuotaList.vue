<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Compact quota bars: each item shows the name on the left and short money ("1,8 tr / 50 tr · 4%") on the right, with
     full money in title and aria-label. When `onSource` is given, pressing the figure opens its source dialog. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { money } from '../core/format.ts'
import { gon } from '../features/tro-ly/gon.ts'

type QuotaItem = { code?: string; unit: string; used: number; limit: number; left: number }
type QuotaTone = 'current' | 'wait' | 'bad'

const props = defineProps({
  quotas: { type: Array as PropType<QuotaItem[]>, required: true },
  empty: { type: String, default: 'Chưa có định mức.' },
  onSource: { type: Function as PropType<((q: QuotaItem) => void) | null>, default: null },
})

const NEAR = 0.8
const BAR: Record<QuotaTone, string> = { current: 'bg-blue', wait: 'bg-amber', bad: 'bg-red' }
const NOTE: Partial<Record<QuotaTone, string>> = { wait: 'text-amber', bad: 'text-red-deep' }
const shortOf = (n: number) => (n === 0 ? '0' : gon(n))
const rows = computed(() => props.quotas.map((q) => {
  const share = q.limit > 0 ? q.used / q.limit : 0
  const tone: QuotaTone = q.left < 0 ? 'bad' : share >= NEAR ? 'wait' : 'current'
  const note = tone === 'bad' ? `Vượt hạn mức ${money(-q.left)}` : tone === 'wait' ? `Đã dùng trên ${NEAR * 100}% hạn mức, còn lại ${money(q.left)}` : ''
  const pct = q.limit > 0 ? Math.round(share * 100) : 0
  const full = `${money(q.used)} / ${money(q.limit)}`
  const short = `${shortOf(q.used)} / ${shortOf(q.limit)}`
  return { ...q, tone, note, pct, full, short, width: Math.min(100, Math.max(0, Math.round(share * 1000) / 10)) }
}))
</script>

<template>
  <p v-if="!quotas.length" class="py-6 text-center text-body text-fog">{{ empty }}</p>
  <ul v-else class="flex flex-col gap-3">
    <li v-for="q in rows" :id="q.code ? `dinh-muc-${q.code}` : undefined" :key="q.unit" class="min-w-0">
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-small">
        <span class="min-w-0 wrap-anywhere text-charcoal">{{ q.unit }}</span>
        <span class="shrink-0 tabular-nums">
          <button v-if="onSource" type="button" :title="q.full" :aria-label="`Nguồn của định mức ${q.unit}: Đã dùng ${q.full} (${q.pct}%)`"
            class="cursor-pointer font-semibold text-charcoal underline decoration-silver decoration-dotted underline-offset-4 hover:text-blue"
            @click="onSource(q)">{{ q.short }}</button>
          <span v-else :title="q.full" :aria-label="`Đã dùng ${q.full} (${q.pct}%)`" class="font-semibold text-charcoal">{{ q.short }}</span>
          <span class="text-fog" aria-hidden="true"> · {{ q.pct }}%</span>
        </span>
      </div>
      <div class="mt-1 h-1.5 rounded-pill bg-paper" aria-hidden="true">
        <div class="grow-x h-full rounded-pill" :class="BAR[q.tone]" :style="{ width: `${q.width}%` }"></div>
      </div>
      <p v-if="q.note" class="mt-1 text-micro" :class="NOTE[q.tone]">{{ q.note }}</p>
    </li>
  </ul>
</template>
