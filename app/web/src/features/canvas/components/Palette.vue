<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The block palette: a searchable card of block kinds to drag onto the board or pick, docked left of the board, collapsible to a + rail that is remembered per browser. -->
<script setup lang="ts">
import { ref } from 'vue'
import BlockList from './BlockList.vue'
import { input } from '../../../ui/classes.ts'

const emit = defineEmits(['pick', 'drag'])
// The try panel and the start screen need the room: `away` hides the palette without touching the remembered choice.
defineProps({ away: Boolean })
const KEY = 'placetflow.canvas.palette'
const stored = () => { try { return localStorage.getItem(KEY) } catch { return null } }
// On a tablet the board needs the room until the person asks for the list.
const roomy = () => globalThis.matchMedia?.('(min-width: 1100px)').matches ?? true
const open = ref((stored() ?? (roomy() ? 'open' : 'closed')) !== 'closed')
const q = ref('')
function set(v: boolean) {
  open.value = v
  try { localStorage.setItem(KEY, v ? 'open' : 'closed') } catch { /* private mode: the choice lasts this visit only */ }
}
// Round icon button of the new look: the + rail and the collapse button.
const ICON = 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-pill border border-smoke bg-canvas text-steel transition-colors hover:border-brand-500 hover:bg-blue-tint hover:text-blue'
</script>

<template>
  <!-- data-theme-current: the palette alone leaves the canvas's frozen look (theme.css). -->
  <div v-if="!away && !open" data-theme-current class="flex shrink-0 flex-col gap-2 border-r border-card-border bg-canvas p-1.5">
    <button type="button" aria-label="Thêm khối" :class="ICON" class="text-heading" @click="set(true)">＋</button>
  </div>
  <section v-else-if="!away" data-theme-current aria-label="Thêm khối"
    class="palette-scroll flex w-64 shrink-0 flex-col overflow-y-auto border-r border-card-border bg-canvas">
    <!-- The search row stays on top while the list scrolls under it. -->
    <div class="sticky top-0 z-10 flex shrink-0 items-center gap-2 border-b border-ash bg-canvas p-3">
      <input v-model="q" type="search" aria-label="Tìm khối" placeholder="Tìm khối" :class="input" class="min-w-0 flex-1">
      <button type="button" aria-label="Thu gọn" :class="ICON" class="text-heading" @click="set(false)">×</button>
    </div>
    <div class="p-3"><BlockList :query="q" drags @pick="emit('pick', $event)" @drag="emit('drag', $event)" /></div>
  </section>
</template>
