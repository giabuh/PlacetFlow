<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Drawn over one block of the page being designed: its outline, its name (also the grip and the keyboard stop), and the
     buttons that add a block beside it. An empty container gets room to receive its first block. -->
<script setup lang="ts">
import FieldKindIcon from '../canvas/components/FieldKindIcon.vue'

defineProps<{ id: string; name: string; label: string; selected: boolean; hovered: boolean; stop: boolean; faulty: boolean; empty: boolean; readonly: boolean }>()
const emit = defineEmits<{ grab: [event: PointerEvent]; add: [where: 'before' | 'after' | 'inside'] }>()
const ADD = 'pointer-events-auto absolute left-1/2 z-20 grid size-7 -translate-x-1/2 cursor-pointer place-items-center rounded-pill border-2 border-canvas bg-blue text-canvas shadow-subtle hover:bg-blue-deep'
</script>

<template>
  <button v-if="empty" :id="`pb-inside-${id}`" type="button" :disabled="readonly"
    class="flex min-h-16 w-full cursor-pointer items-center justify-center rounded-md border border-dashed border-smoke bg-paper-soft px-3 text-small text-steel hover:border-blue hover:text-blue disabled:cursor-default"
    @click.stop="emit('add', 'inside')">{{ readonly ? 'Chưa có khối' : 'Thêm khối vào đây' }}</button>
  <span class="pointer-events-none absolute -inset-1 z-10 rounded-md border-2"
    :class="selected ? 'border-blue' : faulty ? 'border-red' : hovered ? 'border-dashed border-brand-500' : 'border-transparent'"></span>
  <button :id="`pb-block-${id}`" type="button" :data-handle="id" :aria-label="label" :aria-current="selected ? 'true' : undefined" :tabindex="stop ? 0 : -1"
    class="absolute -top-6 flex h-6 max-w-full touch-none items-center gap-1 rounded-button px-2 text-micro font-semibold focus-visible:opacity-100"
    :class="[selected ? 'left-2 z-20 bg-blue text-canvas' : hovered ? 'right-2 z-10 border border-smoke bg-canvas text-charcoal' : 'pointer-events-none left-2 border border-smoke bg-canvas text-charcoal opacity-0', !readonly && 'cursor-grab']"
    @pointerdown="emit('grab', $event)">
    <FieldKindIcon v-if="!readonly" name="grip" /><span class="truncate">{{ name }}</span>
  </button>
  <template v-if="selected && !readonly">
    <button id="pb-before" type="button" aria-label="Thêm khối phía trước" title="Thêm khối phía trước" class="-top-5" :class="ADD" @click.stop="emit('add', 'before')"><FieldKindIcon name="plus" /></button>
    <button id="pb-after" type="button" aria-label="Thêm khối phía sau" title="Thêm khối phía sau" class="-bottom-5" :class="ADD" @click.stop="emit('add', 'after')"><FieldKindIcon name="plus" /></button>
  </template>
</template>
