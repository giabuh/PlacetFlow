<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One number of an application on the overview. Pressed it shows what it counts: the application's own list where the viewer sees all
     of it there, else the list beside the page. Nothing to show for a zero or a figure that does not exist. -->
<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ value: number | null; text: string; label: string; href?: string | null; bad?: boolean }>()
const emit = defineEmits<{ open: [] }>()
const look = computed(() => ['inline-flex min-h-6 min-w-6 cursor-pointer items-center font-semibold tabular-nums hover:underline', props.bad ? 'text-red-deep' : 'text-blue'])
</script>

<template>
  <span v-if="!value" class="text-fog tabular-nums">{{ value === null ? '—' : text }}</span>
  <a v-else-if="href" :href="href" :aria-label="`${label}: ${text}, mở danh sách`" :class="look">{{ text }}</a>
  <button v-else type="button" :aria-label="`${label}: ${text}, mở danh sách`" :class="look" @click="emit('open')">{{ text }}</button>
</template>
