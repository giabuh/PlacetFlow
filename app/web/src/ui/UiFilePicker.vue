<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- File picker with a Vietnamese look: a drop zone that is also the button. The native input stays in the DOM (visually hidden,
     same id/accept/multiple) so a test can still set files on it. Emits `files` (an array of File); remount it (:key) to reset. -->
<script setup>
import { computed, ref } from 'vue'
import UiAlert from './UiAlert.vue'
import { KINDS, kindOf, sizeLabel, sortFiles } from './file-kind.js'

// `review(files)` (optional) returns { summary, hint } for the caller's own rules; the picker only lists and flags kinds.
const props = defineProps({ accept: String, multiple: Boolean, id: String, disabled: Boolean, label: { type: String, default: 'Chọn tệp' }, hint: String, review: Function })
const emit = defineEmits(['files'])

const input = ref(null)
const files = ref([])
const dragging = ref(false)
let adding = false // "Thêm tệp" merges into the list; any other choice replaces it
const rows = computed(() => files.value.map((f) => ({ f, kind: kindOf(f.name), key: `${f.name}:${f.size}:${f.lastModified}` })))
const verdict = computed(() => props.review?.(files.value) ?? {})
const sync = () => { // keeps the hidden input's FileList equal to the list; browsers without DataTransfer(), or a stubbed input, just keep the list
  try { const dt = new DataTransfer(); files.value.forEach((f) => dt.items.add(f)); input.value.files = dt.files } catch { /* list stays the source of truth */ }
}
const set = (list) => {
  files.value = sortFiles(list)
  sync()
  emit('files', files.value)
}
const give = (list) => {
  const next = Array.from(list ?? [])
  const merged = adding ? [...files.value, ...next.filter((n) => !files.value.some((f) => f.name === n.name))] : next
  adding = false
  set(merged)
}
const pick = (add = false) => { if (!props.disabled) { adding = add && props.multiple; input.value?.click() } }
const remove = (i) => set(files.value.filter((_, j) => j !== i))
const onDrop = (e) => { dragging.value = false; if (!props.disabled) give(props.multiple ? e.dataTransfer?.files : [...(e.dataTransfer?.files ?? [])].slice(0, 1)) }
const svg = 'size-5 shrink-0'
</script>

<template>
  <div class="flex flex-col gap-2">
    <input :id="id" ref="input" type="file" :accept="accept" :multiple="multiple" :disabled="disabled" tabindex="-1" aria-hidden="true" class="sr-only" @change="give($event.target.files)" />
    <div v-if="!files.length" role="button" tabindex="0" :aria-label="label" :aria-disabled="disabled || undefined"
      class="flex cursor-pointer flex-col items-center gap-2 rounded-button border border-dashed border-smoke p-4 text-center text-small text-fog transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-blue aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
      :class="dragging ? 'border-blue bg-paper' : ''"
      @click="pick()" @keydown.enter.prevent="pick()" @keydown.space.prevent="pick()"
      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
      <span class="inline-flex h-9 items-center rounded-full border-2 border-ash bg-canvas px-3.5 text-body font-semibold text-charcoal">Chọn tệp</span>
      <span class="max-w-full break-words">Chưa chọn tệp</span>
      <span v-if="hint">{{ hint }}</span>
    </div>
    <div v-else class="flex flex-col gap-2 rounded-button border border-smoke p-3" :class="dragging ? 'border-blue bg-paper' : ''"
      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" class="min-w-0 text-small font-semibold text-charcoal">{{ verdict.summary || `${files.length} tệp` }}</p>
        <div v-if="!disabled" class="flex shrink-0 gap-3 text-small">
          <button v-if="multiple" type="button" class="font-medium text-blue-deep underline focus-visible:outline-2 focus-visible:outline-blue" @click="pick(true)">Thêm tệp</button>
          <button v-else type="button" class="font-medium text-blue-deep underline focus-visible:outline-2 focus-visible:outline-blue" @click="pick()">Chọn lại</button>
          <button type="button" class="font-medium text-blue-deep underline focus-visible:outline-2 focus-visible:outline-blue" @click="set([])">Xóa hết</button>
        </div>
      </div>
      <ul aria-label="Tệp đã chọn" class="m-0 flex list-none flex-col gap-1.5 p-0">
        <li v-for="(r, i) in rows" :key="r.key" class="flex min-w-0 items-center gap-2.5 rounded-input border border-ash bg-canvas px-2 py-1.5">
          <span class="inline-flex size-8 shrink-0 items-center justify-center rounded-input" :class="KINDS[r.kind].tone">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :class="svg">
              <component :is="tag" v-for="([tag, attrs], n) in KINDS[r.kind].icon" :key="n" v-bind="attrs" />
            </svg>
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-small font-medium text-charcoal" :title="r.f.name">{{ r.f.name }}</span>
            <span v-if="r.kind === 'other'" class="block text-micro text-amber">Định dạng không dùng được</span>
          </span>
          <span class="shrink-0 text-micro text-fog">{{ sizeLabel(r.f.size) }}</span>
          <button v-if="!disabled" type="button" :aria-label="`Bỏ tệp ${r.f.name}`" class="inline-flex size-7 shrink-0 items-center justify-center rounded-input text-fog hover:bg-paper hover:text-charcoal focus-visible:outline-2 focus-visible:outline-blue" @click="remove(i)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" class="size-4"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </li>
      </ul>
      <UiAlert v-if="verdict.hint" tone="wait">{{ verdict.hint }}</UiAlert>
      <span v-if="hint" class="text-small text-fog">{{ hint }}</span>
    </div>
  </div>
</template>
