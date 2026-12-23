<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The two views of one draft: the workflow, and the application made from it. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { T } from '../../../core/terms.ts'
import UiSegment from '../../../ui/UiSegment.vue'

defineProps({ view: { type: String as PropType<'flow' | 'app'>, required: true } })
const emit = defineEmits(['change'])
</script>

<template>
  <UiSegment id="c-view" :model-value="view" label="Phần đang thiết kế" :items="[{ id: 'flow', label: T('quyTrinh') }, { id: 'app', label: 'Giao diện' }]" @update:model-value="emit('change', $event)" />
</template>
