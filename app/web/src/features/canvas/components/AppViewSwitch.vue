<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The two views of one draft: the workflow, and the application made from it. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { T } from '../../../core/terms.ts'

defineProps({ view: { type: String as PropType<'flow' | 'app'>, required: true } })
const emit = defineEmits(['change'])
const seg = 'h-8 cursor-pointer rounded-button px-3 text-body font-medium text-slate focus-visible:shadow-ring aria-pressed:bg-canvas aria-pressed:text-charcoal aria-pressed:shadow-sm'
</script>

<template>
  <div role="group" aria-label="Phần đang thiết kế" class="inline-grid w-fit shrink-0 grid-cols-2 gap-0.5 rounded-button bg-paper p-0.5">
    <button id="c-view-flow" type="button" :aria-pressed="view === 'flow'" :class="seg" @click="emit('change', 'flow')">{{ T('quyTrinh') }}</button>
    <button id="c-view-app" type="button" :aria-pressed="view === 'app'" :class="seg" @click="emit('change', 'app')">Giao diện</button>
  </div>
</template>
