<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Horizontal price strip for the reviewer's suggestion: past approved amounts as grey dots, this request's amount as a
     larger coloured dot by diff (≥0.3 red, ≥0.1 amber, else green), with short money at both ends, the usual price named above the line
     and this amount under it, so the two never meet, plus a spoken aria-label. -->
<script setup lang="ts">
import { computed, type CSSProperties, type PropType } from 'vue'
import type { GoiYGia } from '../../../../server/tro-ly/types.ts'
import { gon } from './gon.ts'

const props = defineProps({ gia: { type: Object as PropType<GoiYGia>, required: true } })

const all = computed(() => [...(props.gia?.diem ?? []), props.gia?.khoanNay ?? 0])
const low = computed(() => Math.min(...all.value))
const high = computed(() => Math.max(...all.value))
const at = (v: number): number => {
  const span = high.value - low.value
  return span > 0 ? Math.round(((v - low.value) / span) * 1000) / 10 : 50
}
const medianAt = computed(() => at(props.gia.trungVi))
const currentAt = computed(() => at(props.gia.khoanNay))

function labelStyle(pct: number): CSSProperties {
  if (pct <= 15) return { left: `${pct}%` }
  if (pct >= 85) return { right: `${100 - pct}%` }
  return { left: `${pct}%`, transform: 'translateX(-50%)' }
}

const tone = computed(() => {
  if (props.gia.chenh >= 0.3) return { dot: 'bg-red', text: 'text-red' }
  if (props.gia.chenh >= 0.1) return { dot: 'bg-amber', text: 'text-amber' }
  return { dot: 'bg-green', text: 'text-green' }
})

const ariaLabel = computed(() => {
  const { khoanNay, trungVi, chenh } = props.gia
  const pct = Math.round(Math.abs(chenh) * 100)
  if (!pct) return `Khoản này ${gon(khoanNay)}, bằng giá thường gặp ${gon(trungVi)}`
  // From twice the usual on, "gấp 17 lần" is read at once and "1658%" is not.
  if (chenh >= 1) return `Khoản này ${gon(khoanNay)}, gấp ${String(Math.round((1 + chenh) * 10) / 10).replace('.', ',')} lần giá thường gặp ${gon(trungVi)}`
  return `Khoản này ${gon(khoanNay)}, ${chenh > 0 ? 'cao hơn' : 'thấp hơn'} giá thường gặp ${gon(trungVi)} ${pct}%`
})
</script>

<template>
  <div v-if="gia" class="flex items-center gap-2.5" role="img" :aria-label="ariaLabel">
    <span class="shrink-0 text-micro text-fog">{{ gon(low) }}</span>
    <div class="min-w-0 flex-1">
      <div class="relative h-4 text-micro text-fog">
        <span class="absolute bottom-0 whitespace-nowrap" :style="labelStyle(medianAt)">giá thường gặp {{ gon(gia.trungVi) }}</span>
      </div>
      <div class="relative flex h-4 items-center">
        <span class="h-1 w-full rounded-pill bg-paper" aria-hidden="true"></span>
        <span v-for="(d, i) in gia.diem" :key="i"
          class="absolute size-2 -translate-x-1/2 rounded-pill bg-silver"
          :style="{ left: `${at(d)}%` }" aria-hidden="true"></span>
        <span class="absolute size-3.5 -translate-x-1/2 rounded-pill border-2 border-canvas"
          :class="tone.dot" :style="{ left: `${currentAt}%` }" aria-hidden="true"></span>
      </div>
      <div class="relative h-4 text-micro">
        <span class="absolute top-0 whitespace-nowrap font-semibold" :class="tone.text" :style="labelStyle(currentAt)">khoản này {{ gon(gia.khoanNay) }}</span>
      </div>
    </div>
    <span class="shrink-0 text-micro text-fog">{{ gon(high) }}</span>
  </div>
</template>
