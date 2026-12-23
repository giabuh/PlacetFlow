<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Why a step closed under the person who was on it, where they land next. It takes the focus, which reads it once, and stays until they leave. -->
<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import UiAlert from '../../ui/UiAlert.vue'
import { closedStep } from './step-answers.ts'

const box = ref<HTMLElement | null>(null), said = ref<HTMLElement | null>(null)
watch(closedStep, async (now) => {
  if (!now) return
  await nextTick()
  box.value?.scrollIntoView?.({ block: 'nearest' })
  said.value?.focus?.({ preventScroll: true })
}, { immediate: true })
onBeforeUnmount(() => { closedStep.value = '' })
</script>

<template>
  <!-- No live region: the focus reads it, and it would be said twice. -->
  <div v-if="closedStep" ref="box" class="scroll-mt-below-topbar">
    <UiAlert role="group"><p ref="said" tabindex="-1" class="max-w-prose wrap-anywhere focus:outline-none">{{ closedStep }}</p></UiAlert>
  </div>
</template>
