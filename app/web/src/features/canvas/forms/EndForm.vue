<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The end block: approved or rejected. -->
<script setup lang="ts">
import type { EndNode } from '../model/types.ts'
import { formProps, type FormProps } from './form-props.ts'

const props = defineProps(formProps as FormProps<EndNode>)
const emit = defineEmits(['ops'])
const OUTCOMES = [{ value: 'approved', label: 'Được duyệt' }, { value: 'rejected', label: 'Bị từ chối' }]
const set = (value: string) => emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.outcome', value }])
</script>

<template>
  <fieldset class="flex flex-col gap-1.5">
    <legend class="text-small font-medium">Kết quả</legend>
    <label v-for="o in OUTCOMES" :key="o.value" class="flex items-center gap-2 text-body">
      <input :id="`i-out-${o.value}`" type="radio" name="i-out" :checked="node.props.outcome === o.value" @change="set(o.value)" />
      {{ o.label }}
    </label>
  </fieldset>
</template>
