<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The assistant's reading as it happens (spec AI làm giúp, K3+K4): one card per step, left to right with arrows (top to
     bottom when narrow, the floating panel included), each in the colour of what it reads, with the data it found as chips. -->
<script setup>
import { LOAI, nutCua } from './suy-luan.js'

defineProps({ buoc: { type: Array, required: true } })
// Theme tokens per colour of LOAI: the card's edge and tint, the tag, the chips.
const TONE = {
  violet: { the: 'border-violet bg-paper-soft', tag: 'bg-violet text-canvas', chip: 'border-violet text-violet' },
  green: { the: 'border-green bg-green-tint', tag: 'bg-green text-canvas', chip: 'border-green text-green' },
  blue: { the: 'border-blue bg-blue-tint', tag: 'bg-blue text-canvas', chip: 'border-blue text-blue-deep' },
  amber: { the: 'border-amber bg-amber-tint', tag: 'bg-amber text-canvas', chip: 'border-amber text-amber' },
  gold: { the: 'border-accent-500 bg-canvas', tag: 'bg-accent-500 text-charcoal', chip: 'border-accent-500 text-charcoal' },
}
const RED = { the: 'border-red bg-red-tint', tag: 'bg-red text-canvas', chip: 'border-red text-red' }
const toneOf = (b) => (b.trangThai === 'loi' ? RED : TONE[(LOAI[b.loai] ?? LOAI.khac).mau])
</script>

<template>
  <div class="@container">
    <ol class="flex flex-col gap-1 @3xl:flex-row @3xl:items-stretch" aria-live="polite">
      <template v-for="(b, k) in buoc" :key="b.ma">
        <li v-if="k" class="self-center text-title text-silver @3xl:self-center" aria-hidden="true"><span class="@3xl:hidden">↓</span><span class="hidden @3xl:inline">→</span></li>
        <li class="flex min-w-0 flex-col gap-1.5 rounded-card border-2 p-2.5 @3xl:flex-1" :class="toneOf(b).the">
          <div class="flex items-center gap-1.5">
            <span class="rounded-pill px-2 py-0.5 text-micro font-semibold" :class="toneOf(b).tag">{{ k + 1 }}. {{ (LOAI[b.loai] ?? LOAI.khac).nhan }}</span>
            <span v-if="b.trangThai === 'dang'" class="size-2 animate-pulse rounded-full bg-blue" role="img" aria-label="đang làm"></span>
            <span v-else-if="b.trangThai === 'xong'" class="text-small font-semibold text-green" role="img" aria-label="xong">✓</span>
            <span v-else class="text-small font-semibold text-red" role="img" aria-label="lỗi">!</span>
          </div>
          <p class="text-small font-medium wrap-anywhere">{{ b.nhan }}</p>
          <p v-if="b.chiTiet" class="text-micro text-steel wrap-anywhere">{{ b.chiTiet }}</p>
          <ul v-if="nutCua(b).hien.length" class="flex flex-wrap gap-1">
            <li v-for="n in nutCua(b).hien" :key="n.key" class="max-w-full truncate rounded-pill border bg-canvas px-2 py-0.5 text-micro font-medium" :class="toneOf(b).chip" :title="n.nhan">{{ n.nhan }}</li>
            <li v-if="nutCua(b).them" class="px-1 text-micro text-fog">+{{ nutCua(b).them }}</li>
          </ul>
        </li>
      </template>
    </ol>
  </div>
</template>
