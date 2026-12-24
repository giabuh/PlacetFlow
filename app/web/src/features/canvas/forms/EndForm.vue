<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The end block: approved or rejected, and who is told. -->
<script setup lang="ts">
import type { EndNode } from '../model/types.ts'
import { formProps, type FormProps } from './form-props.ts'
import ToldGroups from './ToldGroups.vue'

const props = defineProps(formProps as FormProps<EndNode>)
const emit = defineEmits(['ops'])
const OUTCOMES = [{ value: 'approved', label: 'Được duyệt' }, { value: 'rejected', label: 'Bị từ chối' }]
const set = (value: string) => emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.outcome', value }])
</script>

<template>
  <div class="flex min-w-0 flex-col gap-5">
  <fieldset class="flex flex-col gap-1.5">
    <legend class="text-small font-medium">Kết quả</legend>
    <label v-for="o in OUTCOMES" :key="o.value" class="flex items-center gap-2 text-body">
      <input :id="`i-out-${o.value}`" type="radio" name="i-out" :checked="node.props.outcome === o.value" @change="set(o.value)" />
      {{ o.label }}
    </label>
  </fieldset>
  <ToldGroups :node="node" :catalog="catalog" @ops="emit('ops', $event)" />
  </div>
</template>
