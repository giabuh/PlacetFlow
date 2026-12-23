<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The card a block shows after a short hover: what it uses, makes and where it goes next (spec 2026-11-11 §2.3). A fixed screen size
     over the board root; `at` ({ left, top, arrow, up }) is where the board put it. Pointer only, so it takes no pointer events. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { KIND_SVG } from '../model/blocks.ts'
import { TILE, TONE } from '../model/tile-tones.ts'
import type { BlockFacts, HoverAt } from './types.ts'
import UiIcon from '../../../ui/UiIcon.vue'

defineProps({ facts: { type: Object as PropType<BlockFacts>, required: true }, at: { type: Object as PropType<HoverAt>, required: true } })
</script>

<template>
  <div role="tooltip" class="pointer-events-none absolute z-30 w-75 rounded-md border border-ash bg-canvas text-small text-slate shadow-overlay" :class="{ '-translate-y-full': at.up, invisible: at.hidden }"
    :style="{ left: `${at.left}px`, top: `${at.top}px` }">
    <span class="absolute size-3 rotate-45 bg-canvas" :class="at.up ? '-bottom-1.5 border-b border-r border-ash' : '-top-1.5 border-l border-t border-ash'" :style="{ left: `${at.arrow}px` }" />
    <div class="relative flex items-center gap-2.5 px-3 py-2.5">
      <span class="grid size-8 flex-none place-items-center rounded-lg" :class="TILE[facts.tile] ?? TILE.data">
        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="KIND_SVG[facts.icon]" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="line-clamp-2 font-semibold text-charcoal">{{ facts.title }}</div>
        <div class="text-micro text-fog">{{ facts.kind }}</div>
      </div>
      <div class="flex flex-none gap-1 text-micro font-bold">
        <span v-if="facts.badges.errors" class="rounded-pill border border-red bg-red-tint px-1.5 text-red-deep">{{ facts.badges.errors }}</span>
        <span v-if="facts.badges.warnings" class="inline-flex items-center gap-1 rounded-pill border border-amber bg-amber-tint px-1.5 text-amber"><UiIcon name="triangle-alert" class="size-3.5" />{{ facts.badges.warnings }}</span>
        <span v-if="facts.badges.personal" class="grid place-items-center rounded-pill border border-smoke bg-canvas px-1.5"><UiIcon name="lock" class="size-3.5" /></span>
      </div>
    </div>
    <div v-if="facts.rows.length" class="relative flex flex-col gap-1.5 border-t border-ash bg-canvas px-3 py-2">
      <template v-for="(row, i) in facts.rows" :key="i">
        <div v-if="row.port" class="flex items-start gap-1.5">
          <span class="flex-none font-semibold" :class="[TONE[row.tone], row.tone === 'label' && 'min-w-17 whitespace-nowrap pt-0.5']"><UiIcon v-if="row.icon" :name="row.icon" class="mr-1 inline size-4" />{{ row.word }}</span>
          <UiIcon name="arrow-right" class="mt-0.5 size-4 text-fog" />
          <span class="line-clamp-2 min-w-0 text-charcoal">{{ row.to }}</span>
        </div>
        <div v-else class="flex items-start gap-2">
          <span class="min-w-17 flex-none whitespace-nowrap pt-0.5 text-label font-semibold uppercase tracking-wider text-fog">{{ row.label }}<span class="sr-only">: </span></span>
          <!-- Two chip rows at most (2 x 20px + the gap); the +N sits beside the box, so clipping never hides it. -->
          <div v-if="row.chips" class="flex min-w-0 flex-1 items-end gap-1">
            <div class="flex max-h-11 min-w-0 flex-wrap gap-1 overflow-hidden">
              <span v-for="c in row.chips" :key="c" class="max-w-full truncate rounded-md border border-ash bg-row-hover px-1.5 text-slate">{{ c }}</span>
            </div>
            <span v-if="row.more" class="flex-none pl-0.5 text-fog">+{{ row.more }}</span>
          </div>
          <span v-else class="line-clamp-2 min-w-0 flex-1 text-charcoal">{{ row.text }}</span>
        </div>
      </template>
    </div>
    <div v-if="facts.line" class="border-t border-ash px-3 py-2 text-steel">{{ facts.line }}</div>
    <div v-if="facts.finding" class="relative flex gap-1.5 border-t px-3 py-1.5 text-micro"
      :class="facts.finding.severity === 'error' ? 'border-red bg-red-tint text-red-deep' : 'border-amber bg-amber-tint text-amber'">
      <UiIcon :name="facts.finding.severity === 'error' ? 'circle-alert' : 'triangle-alert'" class="mt-0.5 size-4" /><span class="line-clamp-2">{{ facts.finding.message }}</span>
    </div>
    <div class="relative flex justify-between gap-2 rounded-b-md border-t border-ash bg-paper px-3 py-1.5 text-micro text-fog">
      <span>{{ facts.meta }}</span><b class="font-medium text-steel">Bấm để xem và sửa ↵</b>
    </div>
  </div>
</template>
