<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The start block: the fields the sender fills in. -->
<script setup lang="ts">
import type { StartNode } from '../model/types.ts'
import FieldsEditor from './FieldsEditor.vue'
import { formProps, type FormProps } from './form-props.ts'

defineProps(formProps as FormProps<StartNode>)
const emit = defineEmits(['ops'])
</script>

<template>
  <FieldsEditor :graph="graph" :node="node" @ops="emit('ops', $event)" />
</template>
