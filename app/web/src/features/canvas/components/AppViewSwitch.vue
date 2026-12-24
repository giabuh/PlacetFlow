<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The views of one draft: its steps as a list, the same steps as a drawing, and the pages people use it through. -->
<script lang="ts">
export type EditorView = 'steps' | 'flow' | 'app'
</script>

<script setup lang="ts">
import type { PropType } from 'vue'
import UiSegment from '../../../ui/UiSegment.vue'

defineProps({ view: { type: String as PropType<EditorView>, required: true }, views: { type: Array as PropType<EditorView[]>, default: (): EditorView[] => ['steps', 'flow', 'app'] } })
const emit = defineEmits<{ change: [EditorView] }>()
const LABEL: Record<EditorView, string> = { steps: 'Các bước', flow: 'Sơ đồ', app: 'Giao diện' }
</script>

<template>
  <UiSegment id="c-view" :model-value="view" label="Cách xem" :items="views.map((id) => ({ id, label: LABEL[id] }))" @update:model-value="emit('change', $event)" />
</template>
