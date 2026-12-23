<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A task beside the page: at the right on a wide screen, from the bottom on a phone (`full` fills the phone). The page behind
     is inert; Esc, the shade and × close it, except while `busy`, when its answer still has to show here. #footer holds the buttons,
     the main one last. `submit` fires on Enter in a field and on a type="submit" button of the footer. -->
<script setup lang="ts">
import { ref, useId } from 'vue'
import UiIconButton from './UiIconButton.vue'
import { useModal } from './modal.ts'

const props = defineProps<{ open: boolean; title: string; description?: string; busy?: boolean; full?: boolean }>()
const emit = defineEmits<{ close: []; submit: [] }>()
const close = () => { if (!props.busy) emit('close') }
const box = ref<HTMLElement | null>(null)
const id = useId()
useModal(() => props.open, { box, close })
</script>

<template>
  <Teleport to="body">
    <div v-if="open">
      <div class="fixed inset-0 z-50 bg-ink/45" aria-hidden="true" @click="close"></div>
      <form ref="box" role="dialog" aria-modal="true" :aria-labelledby="id" :aria-describedby="description ? `${id}-desc` : undefined" :aria-busy="busy || undefined"
        class="fixed z-50 flex flex-col bg-canvas shadow-overlay max-md:inset-x-0 max-md:bottom-0 md:inset-y-0 md:right-0 md:w-full md:max-w-sheet md:border-l md:border-ash"
        :class="full ? 'max-md:top-0' : 'max-md:max-h-sheet max-md:rounded-t-lg'" @submit.prevent="emit('submit')">
        <header class="flex shrink-0 items-start justify-between gap-3 border-b border-ash py-3 pr-3 pl-5">
          <div class="min-w-0 py-2">
            <h2 :id="id" tabindex="-1" data-dialog-title class="font-display text-title font-bold wrap-anywhere focus:outline-none">{{ title }}</h2>
            <p v-if="description" :id="`${id}-desc`" class="mt-1 text-small text-steel wrap-anywhere">{{ description }}</p>
          </div>
          <UiIconButton icon="x" label="Đóng" :disabled="busy" @click="close" />
        </header>
        <div class="flex min-h-0 grow flex-col gap-4 overflow-y-auto p-5"><slot /></div>
        <footer v-if="$slots.footer" class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-ash px-5 pt-3 pb-safe max-sm:*:grow"><slot name="footer" /></footer>
      </form>
    </div>
  </Teleport>
</template>
