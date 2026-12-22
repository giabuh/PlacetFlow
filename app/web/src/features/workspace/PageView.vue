<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One page of an application, drawn from its blocks. Slots:
     form ({ block }): the working form of a create or step page; without it the fields are shown as a sample.
     typed: what the form of this page holds right now, as a record would hold it; conditions follow it.
     block ({ block }): drawn over every block, nested ones included, for the Page Builder's handles. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import type { Device } from '../../../../server/studio/workspace.ts'
import type { ResolvedBlock, ResolvedPage } from '../../../../server/studio/app.ts'
import type { RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { BlockData } from './data.ts'
import { PAGE, VALUES } from './context.ts'
import { deviceOf } from './layout.ts'
import Blocks from './Blocks.vue'

const props = defineProps<{ page: ResolvedPage; app: WorkspaceView; data: BlockData; device?: Device; designing?: boolean; typed?: Record<string, RecordValue> }>()
defineSlots<{ block?(p: { block: ResolvedBlock }): unknown; form?(p: { block: ResolvedBlock }): unknown }>()

const measured = ref<Device>(typeof innerWidth === 'number' ? deviceOf(innerWidth) : 'desktop')
const measure = () => { measured.value = deviceOf(innerWidth) }
onMounted(() => globalThis.addEventListener?.('resize', measure))
onBeforeUnmount(() => globalThis.removeEventListener?.('resize', measure))

provide(PAGE, computed(() => ({ page: props.page, app: props.app, data: props.data, device: props.device ?? measured.value, designing: props.designing })))
provide(VALUES, computed(() => props.typed ? { ...props.data.record?.row.values, ...props.typed } : props.data.record?.row.values))
</script>

<template>
  <Blocks :blocks="page.blocks">
    <template v-if="$slots.block" #block="p"><slot name="block" v-bind="p" /></template>
    <template v-if="$slots.form" #form="p"><slot name="form" v-bind="p" /></template>
  </Blocks>
</template>
