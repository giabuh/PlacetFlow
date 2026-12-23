<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Shared "Gợi ý theo quy tắc" block (spec AI làm giúp, K1+), worked out by rules and never by a model: the small label, the verdict coloured by goiY.muc, the row of
     rounded chips (each opens a popover with its evidence path), and slots for visuals ("hinh") and action buttons ("nut"). -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type PropType } from 'vue'
import type { GoiYChip, GoiYResult, ImpactPathNode } from '../../../../server/tro-ly/types.ts'
import { card } from '../../ui/classes.ts'
import { pathText } from '../ekg/impact.ts'

type GoiYChipInput = string | (Partial<Omit<GoiYChip, 'canCu'>> & { canCu?: unknown[] })
type GoiYInput = Partial<Omit<GoiYResult, 'chips'>> & { chips?: GoiYChipInput[] }

const props = defineProps({ goiY: Object as PropType<GoiYInput | null>, loading: Boolean })

const STRIPE: Record<string, string> = { ok: 'border-l-green', 'luu-y': 'border-l-amber', chan: 'border-l-red', 'chua-kiem-tra': 'border-l-smoke' }
const VERDICT_COLOR: Record<string, string> = { ok: 'text-green', 'luu-y': 'text-amber', chan: 'text-red-deep', 'chua-kiem-tra': 'text-steel' }
const CHIP_TONE: Record<string, string> = {
  ok: 'border-green-tint bg-green-tint text-green',
  'luu-y': 'border-amber-tint bg-amber-tint text-amber',
  chan: 'border-red-tint bg-red-tint text-red-deep',
  'chua-kiem-tra': 'border-paper bg-paper text-steel',
}

const muc = computed(() => (props.loading ? 'chua-kiem-tra' : props.goiY?.muc ?? 'chua-kiem-tra'))
const chips = computed(() => (props.goiY?.chips ?? []).map((c, i) => (typeof c === 'string'
  ? { key: String(i), muc: muc.value, nhan: c, canCu: [] as unknown[] }
  : { key: c.ma ?? String(i), muc: c.muc ?? 'chua-kiem-tra', nhan: c.nhan ?? '', canCu: c.canCu ?? [] })))

const activeKey = ref<string | null>(null)
const activeChip = computed(() => chips.value.find((c) => c.key === activeKey.value) ?? null)
const toggle = (key: string) => { activeKey.value = activeKey.value === key ? null : key }

function evidenceOf(canCu: unknown[]) {
  if (!Array.isArray(canCu) || !canCu.length) return 'Chưa có căn cứ chi tiết'
  if (typeof canCu[0] === 'string') return canCu.join(' › ')
  if (Array.isArray(canCu[0])) return (canCu as ImpactPathNode[][]).map(pathText).filter(Boolean).join(' · ')
  return pathText(canCu as ImpactPathNode[])
}

const shown = ref(chips.value.length)
let timer: ReturnType<typeof setInterval> | null = null
const clear = () => { if (timer) { clearInterval(timer); timer = null } }
const reducedMotion = () => typeof window === 'undefined' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

watch([() => props.loading, () => props.goiY], ([isLoading]) => {
  clear()
  activeKey.value = null
  const total = chips.value.length
  if (isLoading || !total) { shown.value = 0; return }
  if (reducedMotion()) { shown.value = total; return }
  shown.value = 1
  if (total > 1) {
    timer = setInterval(() => {
      shown.value += 1
      if (shown.value >= total) clear()
    }, 120)
  }
}, { immediate: true })

onBeforeUnmount(clear)
</script>

<template>
  <section role="region" aria-label="Gợi ý theo quy tắc" :class="[card, 'border-l-3 flex flex-col gap-3.5 p-4.5', STRIPE[muc] ?? STRIPE['chua-kiem-tra']]">
    <div class="flex flex-col gap-1">
      <p class="text-label font-semibold uppercase text-fog">GỢI Ý THEO QUY TẮC</p>
      <p v-if="!loading && goiY?.ketLuan" class="font-display text-heading font-bold wrap-anywhere" :class="VERDICT_COLOR[muc] ?? VERDICT_COLOR['chua-kiem-tra']">
        {{ goiY.ketLuan }}
      </p>
    </div>

    <div v-if="loading" class="flex flex-wrap gap-2" role="status">
      <button v-for="n in 4" :key="n" type="button" disabled
        class="inline-flex items-center gap-1.5 rounded-pill border border-paper bg-paper px-3 py-1 text-small font-semibold text-steel animate-pulse">
        đang đọc…
      </button>
    </div>
    <div v-else-if="chips.length" class="flex flex-col gap-2">
      <div class="flex flex-wrap gap-2">
        <button v-for="(chip, i) in chips" :key="chip.key" type="button"
          class="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-pill border px-3 py-1 text-left text-small font-semibold transition"
          :class="[CHIP_TONE[chip.muc] ?? CHIP_TONE['chua-kiem-tra'], activeKey === chip.key && 'border-blue shadow-focus', i < shown ? 'opacity-100' : 'opacity-0']"
          :aria-expanded="activeKey === chip.key"
          @click="toggle(chip.key)">
          <span class="size-1.5 shrink-0 rounded-pill bg-current" aria-hidden="true"></span>
          <span class="min-w-0 wrap-anywhere">{{ chip.nhan }}</span>
        </button>
      </div>
      <div v-if="activeChip" role="note" aria-label="Căn cứ"
        class="rounded-md border border-ash bg-paper-soft px-3.5 py-2.5 text-small text-steel shadow-subtle wrap-anywhere">
        <span class="font-semibold text-charcoal">Căn cứ: </span>
        <span>{{ evidenceOf(activeChip.canCu) }}</span>
      </div>
    </div>

    <div v-if="!loading && $slots.hinh" class="flex flex-col gap-3">
      <slot name="hinh" />
    </div>
    <div v-if="!loading && $slots.nut" class="flex flex-wrap items-center gap-2.5">
      <slot name="nut" />
    </div>
  </section>
</template>
