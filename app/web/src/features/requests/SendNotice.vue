<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What went wrong with a send, beside the button that sent it: a refusal, or an answer that never came. -->
<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps<{ problem: string; unsure: { state: 'unknown' | 'open'; reason?: string } | null; busy?: boolean }>()
defineEmits<{ check: [] }>()
const box = ref<HTMLElement | null>(null)
watch(() => [props.problem, props.unsure], async () => {
  if (!props.problem && !props.unsure) return
  await nextTick()
  box.value?.scrollIntoView?.({ block: 'center' })
}, { immediate: true })
</script>

<template>
  <div v-if="problem || unsure" ref="box" class="flex flex-col gap-4">
    <UiAlert v-if="problem" tone="error"><p class="max-w-prose wrap-anywhere">{{ problem }}</p></UiAlert>
    <UiAlert v-if="unsure" tone="wait" role="alert">
      <template v-if="unsure.state === 'unknown'">
        <p v-if="unsure.reason" class="max-w-prose wrap-anywhere">{{ unsure.reason }}</p>
        <p class="max-w-prose">Chưa rõ lần gửi vừa rồi đã được nhận chưa. Nội dung vẫn còn ở đây. Hãy kiểm tra trước khi gửi lại.</p>
        <UiButton variant="primary" class="mt-3" :disabled="busy" @click="$emit('check')">Kiểm tra lại</UiButton>
      </template>
      <p v-else class="max-w-prose">Bước này vẫn đang chờ bạn, nên lần gửi trước chưa được nhận. Bạn có thể gửi lại.</p>
    </UiAlert>
  </div>
</template>
