<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Horizontal price strip for the reviewer's suggestion: past approved amounts as grey dots, this request's amount as a
     larger coloured dot by diff (≥0.3 red, ≥0.1 amber, else green), with short money at both ends and a spoken aria-label. -->
<script setup>
import { computed } from 'vue'
import { gon } from './gon.js'

const props = defineProps({ gia: { type: Object, required: true } })

const all = computed(() => [...(props.gia?.diem ?? []), props.gia?.khoanNay ?? 0])
const low = computed(() => Math.min(...all.value))
const high = computed(() => Math.max(...all.value))
const at = (v) => {
  const span = high.value - low.value
  return span > 0 ? Math.round(((v - low.value) / span) * 1000) / 10 : 50
}
const dotTone = computed(() => (props.gia.chenh >= 0.3 ? 'bg-red' : props.gia.chenh >= 0.1 ? 'bg-amber' : 'bg-green'))
const ariaLabel = computed(() => {
  const { khoanNay, trungVi, chenh } = props.gia
  const pct = Math.round(Math.abs(chenh) * 100)
  if (!pct) return `Khoản này ${gon(khoanNay)}, bằng trung vị ${gon(trungVi)}`
  return `Khoản này ${gon(khoanNay)}, ${chenh > 0 ? 'cao hơn' : 'thấp hơn'} trung vị ${gon(trungVi)} ${pct}%`
})
</script>

<template>
  <div v-if="gia" class="flex flex-col gap-1" role="img" :aria-label="ariaLabel">
    <div class="relative flex h-4 items-center">
      <span class="h-1 w-full rounded-pill bg-paper" aria-hidden="true"></span>
      <span v-for="(d, i) in gia.diem" :key="i"
        class="absolute size-2 -translate-x-1/2 rounded-pill bg-silver"
        :style="{ left: `${at(d)}%` }" aria-hidden="true"></span>
      <span class="absolute size-3.5 -translate-x-1/2 rounded-pill border-2 border-canvas"
        :class="dotTone" :style="{ left: `${at(gia.khoanNay)}%` }" aria-hidden="true"></span>
    </div>
    <div class="flex items-center justify-between gap-2 text-micro text-fog">
      <span>{{ gon(low) }}</span>
      <span>trung vị {{ gon(gia.trungVi) }} · khoản này {{ gon(gia.khoanNay) }}</span>
      <span>{{ gon(high) }}</span>
    </div>
  </div>
</template>
