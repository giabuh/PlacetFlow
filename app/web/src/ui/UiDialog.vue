<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Modal confirmation. Focus moves in on open and back to the opener on close; Esc closes this layer only. -->
<script setup>
import { ref, watch, nextTick, useId, onBeforeUnmount } from 'vue'
import UiButton from './UiButton.vue'

const props = defineProps({
  open: Boolean,
  title: { type: String, required: true },
  description: String,
  danger: Boolean,
  confirmLabel: { type: String, default: 'Xác nhận' },
  confirmDisabled: Boolean,
  busy: Boolean,
})
const emit = defineEmits(['close', 'confirm'])
const box = ref(null)
const id = useId()
let opener = null

// While open, the page behind (#app; the dialog is teleported outside it) is inert, so Tab cannot leave the dialog,
// and Esc is caught on the document before any other layer sees it.
function onKey(event) {
  if (event.key !== 'Escape') return
  event.stopPropagation()
  event.preventDefault()
  emit('close')
}
function release() {
  const app = document.getElementById('app')
  if (app) app.inert = false
  document.removeEventListener('keydown', onKey, true)
}

watch(() => props.open, async (open) => {
  if (!open) {
    release()
    return opener?.focus?.()
  }
  opener = document.activeElement
  const app = document.getElementById('app')
  if (app) app.inert = true
  document.addEventListener('keydown', onKey, true)
  await nextTick()
  ;(box.value.querySelector('input, textarea, select') ?? box.value.querySelector('[data-confirm]'))?.focus()
})
onBeforeUnmount(release)
</script>

<template>
  <Teleport to="body">
    <template v-if="open">
      <div class="fixed inset-0 z-50 bg-ink/32" aria-hidden="true" @click="emit('close')"></div>
      <form ref="box" :role="danger ? 'alertdialog' : 'dialog'" aria-modal="true" :aria-labelledby="id"
        class="fixed inset-x-3.5 top-1/2 z-50 mx-auto max-w-dialog -translate-y-1/2 rounded-lg border border-ash bg-canvas shadow-pop"
        @submit.prevent="emit('confirm')">
        <div class="flex flex-col gap-3 p-5.5">
          <div v-if="danger" class="grid size-10.5 place-items-center rounded-pill bg-red-tint font-semibold text-red" aria-hidden="true">!</div>
          <h3 :id="id" class="text-title font-semibold">{{ title }}</h3>
          <p v-if="description" class="text-body text-fog">{{ description }}</p>
          <slot />
        </div>
        <div class="flex justify-end gap-2 border-t border-ash px-5.5 py-3.5">
          <UiButton @click="emit('close')">Hủy</UiButton>
          <UiButton type="submit" data-confirm :variant="danger ? 'danger' : 'primary'" :disabled="confirmDisabled || busy">{{ confirmLabel }}</UiButton>
        </div>
      </form>
    </template>
  </Teleport>
</template>
