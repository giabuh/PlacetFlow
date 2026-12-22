<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One level of the structure list. Nested levels are this component again. -->
<script setup lang="ts">
import type { Block } from '../../../../server/studio/workspace.ts'
import FieldKindIcon from '../canvas/components/FieldKindIcon.vue'
import { nameOf } from './catalog.ts'

defineProps<{ blocks: Block[]; selected: string | null; stop: string | null; faulty: Set<string>; readonly: boolean; level?: number }>()
const emit = defineEmits<{ grab: [event: PointerEvent, id: string]; pick: [id: string] }>()
</script>

<template>
  <ul :role="level ? 'group' : 'tree'" :aria-label="level ? undefined : 'Cấu trúc trang'" :class="level ? 'pl-4' : ''">
    <li v-for="b in blocks" :key="b.id" :data-row="b.id" role="none">
      <button :id="`pb-row-${b.id}`" type="button" role="treeitem" :data-handle="b.id" :aria-level="(level ?? 0) + 1" :aria-selected="b.id === selected" :tabindex="b.id === stop ? 0 : -1"
        class="flex min-h-9 w-full cursor-pointer items-center gap-1.5 rounded-button px-2 text-left text-small"
        :class="b.id === selected ? 'bg-blue-tint font-semibold text-blue-deep' : 'text-charcoal hover:bg-row-hover'"
        @click="emit('pick', b.id)" @pointerdown="emit('grab', $event, b.id)">
        <span v-if="!readonly" class="touch-none text-fog" data-grip><FieldKindIcon name="grip" /></span>
        <span class="min-w-0 flex-1 truncate">{{ nameOf(b) }}</span>
        <span v-if="faulty.has(b.id)" class="text-red"><FieldKindIcon name="alert" /><span class="sr-only">Cần sửa</span></span>
      </button>
      <BlockTree v-if="b.children?.length" :blocks="b.children" :selected="selected" :stop="stop" :faulty="faulty" :readonly="readonly" :level="(level ?? 0) + 1"
        @grab="(event, id) => emit('grab', event, id)" @pick="emit('pick', $event)" />
      <p v-else-if="b.children" class="pb-1 pl-8 text-micro text-fog">Chưa có khối</p>
    </li>
  </ul>
</template>
