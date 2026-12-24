<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The grouped, searchable list of block kinds, shared by the docked palette and the insert picker; a block is picked by click or, in the palette, dragged. -->
<script setup lang="ts">
import { computed } from 'vue'
import { TELL_TOKEN, blockToken, findBlocks, livePlugins } from '../model/blocks.ts'

const props = defineProps({ query: { type: String, default: '' }, withEnd: Boolean, port: { type: String, default: undefined }, drags: Boolean })
const emit = defineEmits(['pick', 'drag'])
const groups = computed(() => findBlocks(props.query, { plugins: livePlugins.value, ends: props.withEnd, port: props.port }))
// A press that moves more than 4px hands the drag to the board (`drag`); the click that ends it then picks nothing.
let press: { kind: string | null; x: number; y: number; card: HTMLElement | null } | null = null
let dragged = false
function down(e: PointerEvent, kind: string | null) {
  if (!props.drags || e.button !== 0 || kind === TELL_TOKEN) return
  press = { kind, x: e.clientX, y: e.clientY, card: e.currentTarget as HTMLElement | null }
  dragged = false
  try { press.card?.setPointerCapture?.(e.pointerId) } catch { /* the pointer is gone already */ }
}
function move(e: PointerEvent) {
  if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 4) return
  dragged = true
  emit('drag', { kind: press.kind, event: e, card: press.card })
  press = null
}
const click = (kind: string | null) => { if (dragged) dragged = false; else emit('pick', kind) }
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-for="g in groups" :key="g.group" class="flex flex-col gap-1.5">
      <h3 class="text-label font-bold tracking-wider uppercase text-fog">{{ g.group }}</h3>
      <template v-for="b in g.blocks" :key="b.plugin ?? b.title">
        <div v-if="g.disabled" aria-disabled="true" class="rounded-md border border-ash px-3 py-2 opacity-55">
          <div class="text-small font-semibold">{{ b.title }}</div>
          <div class="text-micro text-fog">{{ b.desc }}</div>
        </div>
        <button v-else type="button"
          class="rounded-md border border-ash bg-canvas px-3 py-2 text-left transition-colors hover:border-blue hover:bg-row-hover"
          :class="drags && b.kind !== TELL_TOKEN ? 'cursor-grab touch-none select-none' : 'cursor-pointer'"
          @pointerdown="down($event, blockToken(b))" @pointermove="move" @pointerup="press = null" @pointercancel="press = null" @click="click(blockToken(b))">
          <div class="text-small font-semibold">{{ b.title }}</div>
          <div class="text-micro text-fog">{{ b.desc }}</div>
          <div v-if="b.tag" class="text-micro text-fog">{{ b.tag }}</div>
        </button>
      </template>
    </div>
    <p v-if="!groups.length" class="text-small text-steel">Không có bước nào khớp.</p>
  </div>
</template>
