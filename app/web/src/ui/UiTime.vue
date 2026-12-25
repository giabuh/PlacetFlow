<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A time of the day a person chooses, never type="time": that one follows the language of the browser and says "08:00 AM". v-model: HH:MM.
     Every half hour is offered, and a stored time between them. The id goes to the control. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiSelect from './UiSelect.vue'

defineProps<{ id: string; disabled?: boolean }>()
const time = defineModel<string>({ default: '' })
const HALVES = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const options = computed(() => [...new Set([...HALVES, ...(time.value ? [time.value] : [])])].sort().map((value) => ({ value, label: value })))
</script>

<template>
  <UiSelect :id="id" v-model="time" :options="options" :disabled="disabled" placeholder="Chọn giờ" />
</template>
