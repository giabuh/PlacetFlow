<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Steps of a long form, free to move between: each is a real button with its error count as text. Not UiStepCards, which is
     a read-only list whose spoken states ("Đã xong") would be false here. Below 760px a one-row strip that scrolls inside
     its own frame, so the page never scrolls sideways. -->
<script setup lang="ts">
import { ref, watch, nextTick, type PropType } from 'vue'
import UiIcon from './UiIcon.vue'

type FormStep = { id: string; name: string; errors?: number }

const props = defineProps({ steps: { type: Array as PropType<FormStep[]>, required: true }, current: { type: String, required: true },
  checked: { type: Boolean, default: false } }) // checked: the form was validated, so a step with no error may say so
const emit = defineEmits(['select'])
const strip = ref<HTMLElement | null>(null)

// The strip follows the current step; scrollIntoView is not used because it would also scroll the page.
watch(() => props.current, async () => {
  await nextTick()
  const box = strip.value
  const on = box?.querySelector<HTMLElement>('[aria-current="step"]')
  if (on) box!.scrollLeft = on.offsetLeft - (box!.clientWidth - on.offsetWidth) / 2
})
</script>

<template>
  <nav aria-label="Các bước của biểu mẫu">
    <ol ref="strip" class="relative flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
      <li v-for="(step, i) in steps" :key="step.id" class="shrink-0">
        <button type="button" :aria-current="step.id === current ? 'step' : undefined"
          class="flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-button border px-3 text-body font-medium"
          :class="step.id === current ? 'border-blue bg-blue-tint text-blue-deep' : 'border-field bg-canvas text-charcoal hover:border-steel hover:bg-paper'"
          @click="emit('select', step.id)">
          <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-pill text-small" :class="step.id === current ? 'bg-blue text-canvas' : 'bg-paper text-fog'">{{ i + 1 }}</span>
          <span>{{ step.name }}</span>
          <span v-if="checked && !step.errors" class="text-green"><UiIcon name="check" /><span class="sr-only">không có lỗi</span></span>
          <span v-if="step.errors" class="rounded-pill bg-red-tint px-2 text-small text-red-deep">{{ step.errors }} lỗi</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
