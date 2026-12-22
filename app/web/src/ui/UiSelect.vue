<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Styled replacement for a native <select>: v-model, options [{ value, label, disabled? }]; '' is a real value. A button with
     role=combobox keeps focus; the list is a position:fixed popover computed from the button's rect (so an overflow-auto panel
     or card never clips it), flipped above when there is no room below, closed on scroll outside it and on resize.
     Props: compact (the canvas `control` look), required (aria-required + a hidden native input so a <form> still blocks an
     empty submit), placeholder, disabled, id (on the button, so <label for> names it), ariaLabel (on the button).
     Attrs: inheritAttrs stays on, so `class` (w-auto, sm:w-40, ...) lands on the ROOT div; aria-label is a prop because it
     must name the button, not the div. The list is teleported to body: a dialog's translate would otherwise become its fixed containing block. The root is block-level: add `inline-block` in class for a shrink-to-fit select. -->
<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, useId, type CSSProperties, type PropType } from 'vue'
import { input, control } from './classes.ts'

type SelectValue = string | number
type SelectOption = { value: SelectValue; label: string; disabled?: boolean }

const props = defineProps({ modelValue: { default: '' as SelectValue }, options: { type: Array as PropType<SelectOption[]>, default: () => [] }, disabled: Boolean, id: String, placeholder: String, compact: Boolean, invalid: Boolean, required: Boolean, ariaLabel: String, autofocus: Boolean })
const emit = defineEmits(['update:modelValue'])
const uid = useId()
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const open = ref(false)
const active = ref(-1)
const pos = ref<CSSProperties>({})
const index = computed(() => props.options.findIndex((o) => o.value === props.modelValue))
const label = computed(() => props.options[index.value]?.label ?? props.placeholder ?? '')
const optionId = (i: number) => `${uid}-o${i}`

const off = (i: number) => !props.options[i] || !!props.options[i].disabled
// Next enabled option from i going by step, or -1.
const seek = (i: number, step: number) => { for (; i >= 0 && i < props.options.length; i += step) if (!off(i)) return i; return -1 }
function place() {
  const r = root.value?.getBoundingClientRect?.()
  if (!r) return
  const below = (globalThis.innerHeight || 0) - r.bottom, flip = below < 240 && r.top > below
  pos.value = { left: `${r.left}px`, minWidth: `${r.width}px`, maxHeight: `${Math.min(240, Math.max(96, (flip ? r.top : below) - 8))}px`, ...(flip ? { bottom: `${globalThis.innerHeight - r.top + 4}px` } : { top: `${r.bottom + 4}px` }) }
}
function show() {
  if (props.disabled || open.value) return
  place()
  open.value = true
  active.value = off(index.value) ? seek(0, 1) : index.value
}
function pick(i: number) {
  if (off(i)) return
  const option = props.options[i]
  if (option) emit('update:modelValue', option.value)
  open.value = false
}
function move(i: number, step = i > active.value ? 1 : -1) {
  const n = seek(Math.min(Math.max(i, 0), props.options.length - 1), step)
  if (n >= 0) active.value = n
  nextTick(() => document.getElementById?.(optionId(active.value))?.scrollIntoView?.({ block: 'nearest' }))
}
function onKey(e: KeyboardEvent) {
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
  else if (k === 'Home') move(0, 1)
  else if (k === 'End') move(props.options.length - 1, -1)
  else return
  e.preventDefault()
}
const outside = (e: Event) => { if (!root.value?.contains(e.target as Node | null) && !list.value?.contains?.(e.target as Node | null)) open.value = false }
const scrolled = (e: Event) => { if (!list.value?.contains?.(e.target as Node | null)) open.value = false }
const close = () => { open.value = false }
function listen(on: boolean) {
  const m = on ? 'addEventListener' : 'removeEventListener'
  document[m]('mousedown', outside)
  globalThis[m]?.('scroll', scrolled, true)
  globalThis[m]?.('resize', close)
}
watch(open, listen)
watch(() => props.disabled, (d) => { if (d) open.value = false })
onBeforeUnmount(() => listen(false))
defineExpose({
  focus: () => trigger.value?.focus?.(),
  scrollIntoView: (opts?: boolean | ScrollIntoViewOptions) => trigger.value?.scrollIntoView?.(opts),
})
</script>

<template>
  <div ref="root" class="relative min-w-0">
    <input v-if="required" required :value="modelValue" tabindex="-1" aria-hidden="true" class="pointer-events-none absolute inset-0 size-full opacity-0" />
    <button ref="trigger" :id="id" :data-autofocus="autofocus ? '' : undefined" :aria-label="ariaLabel" :aria-required="required || undefined" :aria-invalid="invalid || undefined" :aria-describedby="invalid ? `${id}-error` : undefined" type="button" role="combobox" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="open ? `${uid}-list` : undefined"
      :aria-activedescendant="open && active >= 0 ? optionId(active) : undefined" :disabled="disabled"
      :class="[compact ? control : input, 'flex cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-55']"
      @click="open ? (open = false) : show()" @keydown="onKey">
      <span class="truncate" :class="index < 0 && 'text-silver'">{{ label }}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        class="size-4 shrink-0 text-fog transition-transform" :class="open && 'rotate-180'"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <Teleport to="body"><ul v-if="open" ref="list" :id="`${uid}-list`" role="listbox" tabindex="-1"
      class="fixed z-50 w-max overflow-auto rounded-input border border-smoke bg-canvas py-1 shadow-overlay" :style="pos">
      <li v-for="(o, i) in options" :id="optionId(i)" :key="o.value" role="option" :aria-selected="i === index" :aria-disabled="o.disabled || undefined"
        class="flex items-center justify-between gap-3 text-charcoal"
        :class="[compact ? 'px-2.5 py-1 text-small' : 'px-3 py-1.5 text-body', o.disabled ? 'cursor-not-allowed text-silver' : 'cursor-pointer', i === active && !o.disabled && 'bg-row-hover', i === index && 'font-semibold text-blue']"
        @mousemove="o.disabled || (active = i)" @mousedown.prevent @click="pick(i)">
        <span>{{ o.label }}</span>
        <svg v-if="i === index" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-4 shrink-0"><path d="M20 6 9 17l-5-5" /></svg>
      </li>
    </ul></Teleport>
  </div>
</template>
