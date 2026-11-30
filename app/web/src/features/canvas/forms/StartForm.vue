<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The start block: the fields the sender fills in. -->
<script setup lang="ts">
// @ts-nocheck
import FieldsEditor from './FieldsEditor.vue'
import { formProps } from './form-props.ts'

defineProps(formProps)
const emit = defineEmits(['ops'])
</script>

<template>
  <FieldsEditor :graph="graph" :node="node" @ops="emit('ops', $event)" />
</template>
