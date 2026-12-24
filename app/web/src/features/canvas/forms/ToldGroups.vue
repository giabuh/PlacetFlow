<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Báo cho" (D62): the groups that are told of one result, and what they may then read. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { TOLD_READS } from '../../../../../server/canvas/sentences.ts'
import { labelCtx } from '../model/label-ctx.ts'
import type { EndNode, GraphOp } from '../model/types.ts'
import type { UiCatalog } from './form-props.ts'
import GroupPicker from './GroupPicker.vue'

const props = defineProps({ node: { type: Object as PropType<EndNode>, required: true }, catalog: { type: Object as PropType<UiCatalog>, required: true } })
const emit = defineEmits<{ ops: [GraphOp[]] }>()
const reads = computed(() => TOLD_READS(labelCtx(props.catalog)))
// Nobody told is no setting at all.
function set(groups: string[]) {
  const { tell: _, ...rest } = props.node.props
  emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props', value: { ...rest, ...(groups.length && { tell: groups }) } }])
}
const picker = ref<{ focusFirst: () => void } | null>(null)
defineExpose({ focusFirst: () => picker.value?.focusFirst() })
</script>

<template>
  <div class="flex min-w-0 flex-col gap-2">
    <GroupPicker ref="picker" legend="Báo cho" :id-prefix="`tell-${node.id}`" :choices="catalog.roles" :model-value="node.props.tell ?? []" @change="set" />
    <p class="text-small text-steel">{{ reads }}.</p>
  </div>
</template>
