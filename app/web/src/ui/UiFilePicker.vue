<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- File picker with a Vietnamese look: a drop zone that is also the button. The native input stays in the DOM (visually hidden,
     same id/accept/multiple) so a test can still set files on it. Emits `files` (an array of File); remount it (:key) to reset. -->
<script setup>
import { ref } from 'vue'

const props = defineProps({ accept: String, multiple: Boolean, id: String, disabled: Boolean, label: { type: String, default: 'Chọn tệp' }, hint: String })
const emit = defineEmits(['files'])

const input = ref(null)
const names = ref('')
const dragging = ref(false)
const give = (list) => { const files = Array.from(list ?? []); names.value = files.map((f) => f.name).join(', '); emit('files', files) }
const pick = () => { if (!props.disabled) input.value?.click() }
const onDrop = (e) => { dragging.value = false; if (!props.disabled) give(props.multiple ? e.dataTransfer?.files : [...(e.dataTransfer?.files ?? [])].slice(0, 1)) }
</script>

<template>
  <div>
    <input :id="id" ref="input" type="file" :accept="accept" :multiple="multiple" :disabled="disabled" tabindex="-1" aria-hidden="true" class="sr-only" @change="give($event.target.files)" />
    <div role="button" tabindex="0" :aria-label="label" :aria-disabled="disabled || undefined"
      class="flex cursor-pointer flex-col items-center gap-2 rounded-button border border-dashed border-smoke p-4 text-center text-small text-fog transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-blue aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
      :class="dragging ? 'border-blue bg-paper' : ''"
      @click="pick" @keydown.enter.prevent="pick" @keydown.space.prevent="pick"
      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
      <span class="inline-flex h-9 items-center rounded-full border-2 border-ash bg-canvas px-3.5 text-body font-semibold text-charcoal">Chọn tệp</span>
      <span class="max-w-full break-words">{{ names || 'Chưa chọn tệp' }}</span>
      <span v-if="hint">{{ hint }}</span>
    </div>
  </div>
</template>
