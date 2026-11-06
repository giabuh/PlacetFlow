<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The block palette: a searchable card of block kinds to drag onto the board or pick, collapsed to a + rail while a block is edited. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { PALETTE } from '../model/blocks.js'
import { input } from '../../../ui/classes.js'

const props = defineProps({ editing: Boolean, attach: { type: Object, default: null }, start: { type: Boolean, default: true } })
const emit = defineEmits(['pick', 'cancel'])
const open = ref(props.start && !props.editing)
const q = ref('')
// Pressing + on an output port, or starting to edit a block, changes whether the card is shown.
let before = open.value
watch(() => props.editing, (on) => {
  if (on) { before = open.value; open.value = !!props.attach } else open.value = before || !!props.attach
})
watch(() => props.attach, (a) => { if (a) open.value = true })

const groups = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return PALETTE()
    .map((g) => ({ ...g, blocks: g.blocks.filter((b) => !needle || `${b.title} ${b.desc}`.toLowerCase().includes(needle)) }))
    .filter((g) => g.blocks.length)
})
// Round icon button of the new look: the + rail and the collapse button.
const ICON = 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-pill border border-smoke bg-canvas text-steel transition-colors hover:border-brand-500 hover:bg-blue-tint hover:text-blue'
const drag = (e, kind) => {
  e.dataTransfer.setData('application/x-dxos-block', kind)
  e.dataTransfer.effectAllowed = 'move'
}
</script>

<template>
  <!-- data-theme-current: the palette alone leaves the canvas's frozen look (theme.css). -->
  <div v-if="!open" data-theme-current class="flex flex-col gap-2 rounded-card border border-card-border bg-canvas p-1.5 shadow-subtle">
    <button type="button" aria-label="Thêm khối" :class="ICON" class="text-heading" @click="open = true">＋</button>
  </div>
  <section v-else data-theme-current aria-label="Thêm khối"
    class="palette-scroll flex max-h-side w-64 flex-col overflow-y-auto rounded-card border-2 border-card-border bg-canvas shadow-subtle">
    <!-- The search row stays on top while the list scrolls under it. -->
    <div class="sticky top-0 z-10 flex shrink-0 items-center gap-2 border-b border-ash bg-canvas p-3">
      <input v-model="q" type="search" aria-label="Tìm khối" placeholder="Tìm khối" :class="input" class="min-w-0 flex-1">
      <button type="button" aria-label="Thu gọn" :class="ICON" class="text-heading" @click="open = false; emit('cancel')">×</button>
    </div>
    <div class="flex flex-col gap-4 p-3">
      <p v-if="attach" class="text-small text-steel">
        Chọn khối để nối sau cổng này.
        <button type="button" class="cursor-pointer font-semibold text-blue hover:underline" @click="emit('cancel')">Bỏ qua</button>
      </p>
      <div v-for="g in groups" :key="g.group" class="flex flex-col gap-1.5">
        <h3 class="text-label font-bold tracking-wider uppercase text-fog">{{ g.group }}</h3>
        <template v-for="b in g.blocks" :key="b.title">
          <div v-if="g.disabled" aria-disabled="true" class="rounded-md border border-card-border px-3 py-2 opacity-55">
            <div class="text-small font-semibold">{{ b.title }}</div>
            <div class="text-micro text-fog">{{ b.desc }}</div>
          </div>
          <button v-else type="button" draggable="true"
            class="cursor-grab rounded-md border border-card-border bg-canvas px-3 py-2 text-left transition-colors hover:border-brand-500 hover:bg-row-hover"
            @dragstart="drag($event, b.kind)" @click="emit('pick', b.kind)">
            <div class="text-small font-semibold">{{ b.title }}</div>
            <div class="text-micro text-fog">{{ b.desc }}</div>
          </button>
        </template>
      </div>
      <p v-if="!groups.length" class="text-small text-steel">Không có khối nào khớp.</p>
    </div>
  </section>
</template>
