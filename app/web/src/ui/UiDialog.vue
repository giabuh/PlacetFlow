<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Modal confirmation. Focus moves in on open and back to the opener on close; Esc closes this layer only. -->
<script setup lang="ts">
import { ref, useId, inject } from 'vue'
import UiButton from './UiButton.vue'
import { useModal } from './modal.ts'

const props = defineProps({
  open: Boolean,
  title: { type: String, required: true },
  description: String,
  danger: Boolean,
  confirmLabel: { type: String, default: 'Xác nhận' },
  cancelLabel: { type: String, default: 'Hủy' },
  // Instead of cancel: a destructive side action that is a plain button, never the confirm, so Enter and the first focus stay on the safe one.
  extraLabel: String,
  confirmDisabled: Boolean,
  busy: Boolean,
  // Roomier box for content like a preview.
  wide: Boolean,
  // Near-full-screen workspace (the form builder): 11/12 of the screen high, as wide as the largest container.
  full: Boolean,
  // Read-only dialog: one "Đóng" button instead of cancel and confirm.
  info: Boolean,
  // The info button's label and id, for a dialog whose one button reads "Xong".
  closeLabel: { type: String, default: 'Đóng' },
  closeId: String,
  // No close by backdrop or Esc, only by the button: for content that is shown once.
  persistent: Boolean,
})
const emit = defineEmits(['close', 'confirm', 'extra'])
// While the action runs, nothing closes the dialog: its answer, a refusal included, shows here, and closing would not stop it anyway.
const close = () => { if (!props.busy && !props.persistent) emit('close') }
const finish = () => (props.persistent ? emit('close') : close())
const box = ref<HTMLElement | null>(null)
const id = useId()
const legacy = inject('legacyTheme', false)

useModal(() => props.open, { box, close })
</script>

<template>
  <Teleport to="body">
    <div v-if="open" :data-theme-legacy="legacy ? '' : undefined">
      <div class="fixed inset-0 z-50" :class="legacy ? 'bg-ink/32' : 'bg-ink/45'" aria-hidden="true" @click="close"></div>
      <form ref="box" :role="danger ? 'alertdialog' : 'dialog'" aria-modal="true" :aria-labelledby="id" :aria-describedby="description ? `${id}-desc` : undefined"
        :class="[legacy
          ? 'fixed inset-x-3.5 top-1/2 z-50 mx-auto flex max-h-dialog max-w-dialog -translate-y-1/2 flex-col rounded-lg border border-ash bg-canvas shadow-pop'
          : 'fixed inset-x-3.5 top-1/2 z-50 mx-auto flex max-h-dialog max-w-dialog -translate-y-1/2 flex-col rounded-lg border-2 border-card-border bg-canvas shadow-overlay', wide && 'max-w-4xl!', full && 'h-11/12 max-w-wide!']"
        @submit.prevent="info ? finish() : emit('confirm')">
        <div class="flex min-h-0 grow flex-col gap-3 overflow-y-auto p-5.5">
          <div v-if="danger" class="grid size-10.5 place-items-center rounded-pill bg-red-tint font-semibold text-red" aria-hidden="true">!</div>
          <h3 :id="id" :class="legacy ? 'min-w-0 text-title font-semibold wrap-anywhere' : 'min-w-0 font-display text-title font-bold wrap-anywhere'">{{ title }}</h3>
          <p v-if="description" :id="`${id}-desc`" class="text-body text-fog">{{ description }}</p>
          <slot />
        </div>
        <div class="flex shrink-0 justify-end gap-2 border-t border-ash px-5.5 py-3.5">
          <UiButton v-if="info" :id="closeId" variant="primary" data-confirm @click="finish">{{ closeLabel }}</UiButton>
          <template v-else>
            <UiButton v-if="extraLabel" variant="link-danger" :disabled="busy" @click="emit('extra')">{{ extraLabel }}</UiButton>
            <UiButton v-else :disabled="busy" @click="close">{{ cancelLabel }}</UiButton>
            <UiButton type="submit" data-confirm :variant="danger ? 'danger' : 'primary'" :disabled="confirmDisabled || busy">{{ confirmLabel }}</UiButton>
          </template>
        </div>
      </form>
    </div>
  </Teleport>
</template>
