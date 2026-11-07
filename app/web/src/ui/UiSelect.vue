<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Styled replacement for a native <select>: v-model, options [{ value, label }]. A button with role=combobox keeps focus; the
     list is a popover under it (absolute, so a card does not clip it; it scrolls when long). `id` goes on the button, so a
     <label for> (UiField) names it. -->
<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount, useId } from 'vue'
import { input } from './classes.js'

const props = defineProps({ modelValue: { default: '' }, options: { type: Array, default: () => [] }, disabled: Boolean, id: String, placeholder: String })
const emit = defineEmits(['update:modelValue'])
const uid = useId()
const root = ref(null)
const open = ref(false)
const active = ref(-1)
const index = computed(() => props.options.findIndex((o) => o.value === props.modelValue))
const label = computed(() => props.options[index.value]?.label ?? props.placeholder ?? '')
const optionId = (i) => `${uid}-o${i}`

function show() {
  if (props.disabled || open.value) return
  open.value = true
  active.value = Math.max(index.value, 0)
}
function pick(i) {
  const option = props.options[i]
  if (option) emit('update:modelValue', option.value)
  open.value = false
}
function move(i) {
  active.value = Math.min(Math.max(i, 0), props.options.length - 1)
  nextTick(() => document.getElementById?.(optionId(active.value))?.scrollIntoView?.({ block: 'nearest' }))
}
function onKey(e) {
  const k = e.key
  if (k === 'Tab') { open.value = false; return }
  if (k === 'Escape') { if (open.value) { e.preventDefault(); e.stopPropagation(); open.value = false } return }
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) { e.preventDefault(); show() }
    return
  }
  if (k === 'Enter' || k === ' ') pick(active.value)
  else if (k === 'ArrowDown') move(active.value + 1)
  else if (k === 'ArrowUp') move(active.value - 1)
  else if (k === 'Home') move(0)
  else if (k === 'End') move(props.options.length - 1)
  else return
  e.preventDefault()
}
const outside = (e) => { if (!root.value?.contains(e.target)) open.value = false }
watch(open, (on) => document[on ? 'addEventListener' : 'removeEventListener']('mousedown', outside))
watch(() => props.disabled, (d) => { if (d) open.value = false })
onBeforeUnmount(() => document.removeEventListener('mousedown', outside))
</script>

<template>
  <div ref="root" class="relative min-w-0">
    <button :id="id" type="button" role="combobox" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="open ? `${uid}-list` : undefined"
      :aria-activedescendant="open && active >= 0 ? optionId(active) : undefined" :disabled="disabled"
      :class="[input, 'flex cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-55']"
      @click="open ? (open = false) : show()" @keydown="onKey">
      <span class="truncate" :class="index < 0 && 'text-silver'">{{ label }}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        class="size-4 shrink-0 text-fog transition-transform" :class="open && 'rotate-180'"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <ul v-if="open" :id="`${uid}-list`" role="listbox" tabindex="-1"
      class="absolute inset-x-0 top-full z-20 mt-1 max-h-60 min-w-max overflow-auto rounded-input border border-smoke bg-canvas py-1 shadow-overlay">
      <li v-for="(o, i) in options" :id="optionId(i)" :key="o.value" role="option" :aria-selected="i === index"
        class="flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-body text-charcoal"
        :class="[i === active && 'bg-row-hover', i === index && 'font-semibold text-blue']"
        @mousemove="active = i" @mousedown.prevent @click="pick(i)">
        <span>{{ o.label }}</span>
        <svg v-if="i === index" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-4 shrink-0"><path d="M20 6 9 17l-5-5" /></svg>
      </li>
    </ul>
  </div>
</template>
