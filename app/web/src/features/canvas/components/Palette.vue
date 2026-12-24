<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The block palette: a searchable card of block kinds to drag onto the board or pick, docked left of the board, collapsible to a + rail that is remembered per browser. -->
<script setup lang="ts">
import { ref } from 'vue'
import BlockList from './BlockList.vue'
import { input } from '../../../ui/classes.ts'
import UiIcon from '../../../ui/UiIcon.vue'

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
const ICON = 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-pill border border-field bg-canvas text-steel transition-colors hover:border-blue hover:bg-blue-tint hover:text-blue'
</script>

<template>
  <div v-if="!away && !open" class="flex shrink-0 flex-col gap-2 border-r border-ash bg-canvas p-1.5">
    <button type="button" aria-label="Thêm bước" :class="ICON" @click="set(true)"><UiIcon name="plus" /></button>
  </div>
  <section v-else-if="!away" aria-label="Thêm bước"
    class="palette-scroll flex w-64 shrink-0 flex-col overflow-y-auto border-r border-ash bg-canvas">
    <!-- The search row stays on top while the list scrolls under it. -->
    <div class="sticky top-0 z-10 flex shrink-0 flex-wrap items-center gap-2 border-b border-ash bg-canvas p-3">
      <h2 class="flex-1 text-body font-semibold">Thêm bước</h2>
      <input v-model="q" type="search" aria-label="Tìm bước" placeholder="Tìm bước" :class="input" class="order-last w-full">
      <button type="button" aria-label="Thu gọn" :class="ICON" @click="set(false)"><UiIcon name="x" /></button>
    </div>
    <div class="p-3"><BlockList :query="q" drags @pick="emit('pick', $event)" @drag="emit('drag', $event)" /></div>
  </section>
</template>
