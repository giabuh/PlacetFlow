<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The grouped, searchable list of block kinds, shared by the docked palette and the insert picker; a block is picked by click or dragged. -->
<script setup>
import { computed } from 'vue'
import { END_ITEM, PALETTE } from '../model/blocks.js'

const props = defineProps({ query: { type: String, default: '' }, withEnd: Boolean })
const emit = defineEmits(['pick'])
const groups = computed(() => {
  const needle = props.query.trim().toLowerCase()
  const all = [...PALETTE(), ...(props.withEnd ? [{ group: END_ITEM.title, blocks: [END_ITEM] }] : [])]
  return all
    .map((g) => ({ ...g, blocks: g.blocks.filter((b) => !needle || `${b.title} ${b.desc}`.toLowerCase().includes(needle)) }))
    .filter((g) => g.blocks.length)
})
const drag = (e, kind) => {
  e.dataTransfer.setData('application/x-dxos-block', kind)
  e.dataTransfer.effectAllowed = 'move'
}
</script>

<template>
  <div class="flex flex-col gap-4">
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
</template>
