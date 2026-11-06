<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The block palette: a searchable card of block kinds to drag onto the board or pick, collapsed to a + rail while a block is edited. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { PALETTE } from '../model/blocks.js'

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
const drag = (e, kind) => {
  e.dataTransfer.setData('application/x-dxos-block', kind)
  e.dataTransfer.effectAllowed = 'move'
}
</script>

<template>
  <div v-if="!open" class="flex flex-col gap-2 rounded-card border border-smoke bg-canvas p-1.5 shadow-subtle">
    <button type="button" aria-label="Thêm khối" class="size-9 cursor-pointer rounded-button border border-smoke bg-canvas text-heading hover:bg-paper" @click="open = true">＋</button>
  </div>
  <section v-else aria-label="Thêm khối" class="flex max-h-side w-64 flex-col gap-3 overflow-y-auto rounded-card border border-smoke bg-canvas p-3 shadow-subtle">
    <div class="flex items-center gap-2">
      <input v-model="q" type="search" aria-label="Tìm khối" placeholder="Tìm khối"
        class="h-9 min-w-0 flex-1 rounded-input border border-smoke bg-canvas px-3 text-body">
      <button type="button" aria-label="Thu gọn" class="size-9 shrink-0 cursor-pointer rounded-button border border-smoke bg-canvas hover:bg-paper" @click="open = false; emit('cancel')">×</button>
    </div>
    <p v-if="attach" class="text-small text-steel">
      Chọn khối để nối sau cổng này.
      <button type="button" class="cursor-pointer text-blue hover:underline" @click="emit('cancel')">Bỏ qua</button>
    </p>
    <div v-for="g in groups" :key="g.group" class="flex flex-col gap-1.5">
      <h3 class="text-micro font-semibold text-fog">{{ g.group }}</h3>
      <template v-for="b in g.blocks" :key="b.title">
        <div v-if="g.disabled" aria-disabled="true" class="rounded-button border border-ash px-3 py-2 opacity-55">
          <div class="text-body font-medium">{{ b.title }}</div>
          <div class="text-small text-steel">{{ b.desc }}</div>
        </div>
        <button v-else type="button" draggable="true" class="cursor-grab rounded-button border border-ash bg-canvas px-3 py-2 text-left hover:bg-paper"
          @dragstart="drag($event, b.kind)" @click="emit('pick', b.kind)">
          <div class="text-body font-medium">{{ b.title }}</div>
          <div class="text-small text-steel">{{ b.desc }}</div>
        </button>
      </template>
    </div>
    <p v-if="!groups.length" class="text-small text-steel">Không có khối nào khớp.</p>
  </section>
</template>
