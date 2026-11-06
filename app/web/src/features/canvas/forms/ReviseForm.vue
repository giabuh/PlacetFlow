<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The revise block: which start fields the sender may change. The block holds copies of them. -->
<script setup>
import { computed } from 'vue'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const startFields = computed(() => props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? [])
function toggle(id, on) {
  const value = startFields.value.filter((f) => (f.id === id ? on : props.node.props.fields.some((x) => x.id === f.id))).map(({ meaning, ...f }) => structuredClone(f))
  emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.fields', value }])
}
</script>

<template>
  <fieldset class="flex flex-col gap-1.5">
    <legend class="text-small font-medium">Mục được sửa</legend>
    <p v-if="!startFields.length" class="text-small text-fog">Khối Bắt đầu chưa có mục nào.</p>
    <label v-for="f in startFields" :key="f.id" class="flex items-center gap-2 text-body">
      <input :id="`i-rf-${f.id}`" type="checkbox" :checked="node.props.fields.some((x) => x.id === f.id)" @change="toggle(f.id, $event.target.checked)" />
      {{ f.name || f.id }}
    </label>
  </fieldset>
</template>
