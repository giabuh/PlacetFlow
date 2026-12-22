<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A row of blocks on a 12-column grid. Containers hold another row, so this component nests in itself. -->
<script setup lang="ts">
import { computed, inject } from 'vue'
import type { ResolvedBlock } from '../../../../server/studio/app.ts'
import { VALUES, usePage } from './context.ts'
import { SPAN, shows, widthOf } from './layout.ts'
import { findBlock } from './shape.ts'
import { blocks as leaves } from './blocks/index.ts'
import SectionBlock from './blocks/SectionBlock.vue'
import TabsBlock from './blocks/TabsBlock.vue'

const props = defineProps<{ blocks: ResolvedBlock[]; split?: boolean; bare?: boolean }>()
defineSlots<{ block?(p: { block: ResolvedBlock }): unknown; form?(p: { block: ResolvedBlock }): unknown }>()
const page = usePage()
const values = inject(VALUES)!
const known = (type: string) => type === 'section' || type === 'columns' || type === 'tabs' || Object.hasOwn(leaves, type)
// A form, or what holds it, is never hidden: the step could not be finished, and what was typed would be lost. The Page Builder keeps a hidden block in sight: it must stay selectable to be changed.
const placed = computed(() => props.blocks.filter((b) => known(b.type))
  .map((block) => ({ block, off: !findBlock([block], 'form') && !shows(block, page.value.device, values.value) }))
  .filter((p) => page.value.designing || !p.off))
</script>

<template>
  <div class="grid grid-cols-12 items-start gap-4">
    <div v-for="{ block: b, off } in placed" :key="b.id" :data-block="b.id" :data-off="off || undefined"
      class="relative min-w-0" :class="[SPAN[widthOf(b, page.device, split ? placed.length : 1)], off && 'opacity-55']">
      <SectionBlock v-if="b.type === 'section'" :block="b" :bare="bare">
        <Blocks :blocks="b.children ?? []">
          <template v-if="$slots.block" #block="p"><slot name="block" v-bind="p" /></template>
          <template v-if="$slots.form" #form="p"><slot name="form" v-bind="p" /></template>
        </Blocks>
      </SectionBlock>
      <Blocks v-else-if="b.type === 'columns'" :blocks="b.children ?? []" split>
        <template v-if="$slots.block" #block="p"><slot name="block" v-bind="p" /></template>
        <template v-if="$slots.form" #form="p"><slot name="form" v-bind="p" /></template>
      </Blocks>
      <TabsBlock v-else-if="b.type === 'tabs'" :block="b" v-slot="{ child }">
        <Blocks :blocks="[child]" bare>
          <template v-if="$slots.block" #block="p"><slot name="block" v-bind="p" /></template>
          <template v-if="$slots.form" #form="p"><slot name="form" v-bind="p" /></template>
        </Blocks>
      </TabsBlock>
      <slot v-else-if="b.type === 'form' && $slots.form && !page.designing" name="form" :block="b" />
      <component :is="leaves[b.type]" v-else :block="b" :inert="page.designing || undefined" />
      <slot name="block" :block="b" />
    </div>
  </div>
</template>
