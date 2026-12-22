<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Something the address names cannot be shown. Always says why and where to go next. -->
<script setup lang="ts">
import UiButton from '../../ui/UiButton.vue'
import UiPanel from '../../ui/UiPanel.vue'

defineProps<{ title: string; text: string; back: string; retry?: boolean; busy?: boolean }>()
const emit = defineEmits<{ back: []; retry: [] }>()
</script>

<template>
  <UiPanel :title="title">
    <p class="max-w-prose text-body text-steel" role="alert">{{ text }}</p>
    <div class="mt-4 flex flex-wrap gap-2">
      <UiButton v-if="retry" variant="primary" :disabled="busy" @click="emit('retry')">Thử lại</UiButton>
      <UiButton :variant="retry ? 'secondary' : 'primary'" @click="emit('back')">{{ back }}</UiButton>
    </div>
  </UiPanel>
</template>
