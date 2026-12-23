<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What was typed on a step that no longer waits for this person: readable until they let it go. record: only of that case. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import { closedStep, dropAnswers, lostAnswers } from './step-answers.ts'

const props = defineProps<{ record?: string }>()
const lost = computed(() => lostAnswers(props.record))
</script>

<template>
  <div v-if="lost.length" class="flex flex-col gap-4">
  <UiAlert v-for="[id, a] in lost" :key="id" tone="wait">
    <p class="font-semibold wrap-anywhere">Nội dung bạn đã điền ở bước “{{ a.step }}”{{ a.title && record === undefined ? ` · ${a.title}` : '' }}</p>
    <p v-if="!closedStep || a.shown.length" class="mt-1 max-w-prose">{{ closedStep ? '' : 'Bước này không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành, hoặc lần gửi trước của bạn đã được nhận. ' }}{{ a.shown.length ? 'Hãy chép lại phần còn cần trước khi bỏ.' : '' }}</p>
    <dl v-if="a.shown.length" class="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
      <div v-for="(f, i) in a.shown" :key="i" class="min-w-0"><dt class="text-small text-steel">{{ f.name }}</dt><dd class="font-medium whitespace-pre-line wrap-anywhere">{{ f.value }}</dd></div>
    </dl>
    <UiButton size="sm" class="mt-3" @click="dropAnswers(id)">Bỏ nội dung này</UiButton>
  </UiAlert>
  </div>
</template>
