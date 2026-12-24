<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Styled replacement for a native <select>: v-model, options [{ value, label, disabled? }]; '' is a real value. A button with
     role=combobox keeps focus; the list is a position:fixed popover computed from the button's rect (so an overflow-auto panel
     or card never clips it), flipped above when there is no room below, closed on a scroll that moves the button and on resize. Typing the first letters moves to that option.
     Props: required (aria-required + a hidden native input so a <form> still blocks an
     empty submit), placeholder, disabled, id (on the button, so <label for> names it), ariaLabel (on the button).
     Attrs: inheritAttrs stays on, so `class` (w-auto, sm:w-40, ...) lands on the ROOT div; aria-label is a prop because it
     must name the button, not the div. The list is teleported to body: a dialog's translate would otherwise become its fixed containing block. The root is block-level: add `inline-block` in class for a shrink-to-fit select. -->
<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, useId, type CSSProperties, type PropType } from 'vue'
import { input } from './classes.ts'
import UiIcon from './UiIcon.vue'
import { plain } from './table.ts'

type SelectValue = string | number
type SelectOption = { value: SelectValue; label: string; disabled?: boolean }

const props = defineProps({ modelValue: { default: '' as SelectValue }, options: { type: Array as PropType<SelectOption[]>, default: () => [] }, disabled: Boolean, id: String, placeholder: String, invalid: Boolean, required: Boolean, ariaLabel: String, autofocus: Boolean })
const emit = defineEmits(['update:modelValue'])
const uid = useId()
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const open = ref(false)
const active = ref(-1)
const pos = ref<CSSProperties>({})
let placed: DOMRect | undefined
const index = computed(() => props.options.findIndex((o) => o.value === props.modelValue))
const label = computed(() => props.options[index.value]?.label ?? props.placeholder ?? '')
const optionId = (i: number) => `${uid}-o${i}`

const off = (i: number) => !props.options[i] || !!props.options[i].disabled
// Next enabled option from i going by step, or -1.
const seek = (i: number, step: number) => { for (; i >= 0 && i < props.options.length; i += step) if (!off(i)) return i; return -1 }
function place() {
  const r = placed = root.value?.getBoundingClientRect?.()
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
// Typing letters goes to the first option that starts with them, accents or not; one letter again and again walks through its options.
let typed = '', typedAt = 0
function type(letter: string) {
  const now = Date.now()
  typed = now - typedAt > 800 ? letter : typed + letter
  typedAt = now
  const same = [...typed].every((c) => c === typed[0]), text = plain(same ? typed[0] : typed), n = props.options.length
  const from = active.value + (same ? 1 : 0)
  for (let i = 0; i < n; i++) {
    const at = (Math.max(from, 0) + i) % n
    if (!off(at) && plain(props.options[at]!.label).startsWith(text)) return move(at, 1)
  }
}
function onKey(e: KeyboardEvent) {
  const k = e.key
  if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && (k !== ' ' || (open.value && Date.now() - typedAt < 800))) {
    e.preventDefault()
    if (!open.value) { show(); active.value = index.value }
    type(k)
    return
  }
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
// Only a scroll that moved the field leaves the list in the wrong place; another part of the page may scroll, and the last event of an
// earlier scroll arrives after the press.
function scrolled(e: Event) {
  const r = root.value?.getBoundingClientRect?.()
  if (list.value?.contains?.(e.target as Node | null) || (r && r.top === placed?.top && r.left === placed.left)) return
  open.value = false
}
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
      :class="[input, 'flex cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-55']"
      @click="open ? (open = false) : show()" @keydown="onKey">
      <span class="truncate" :class="index < 0 && 'text-fog'">{{ label }}</span>
      <UiIcon name="chevron-down" class="text-fog transition-transform" :class="open && 'rotate-180'" />
    </button>
    <Teleport to="body"><ul v-if="open" ref="list" :id="`${uid}-list`" role="listbox" tabindex="-1"
      class="fixed z-50 w-max overflow-auto rounded-input border border-field bg-canvas py-1 shadow-overlay" :style="pos">
      <li v-for="(o, i) in options" :id="optionId(i)" :key="o.value" role="option" :aria-selected="i === index" :aria-disabled="o.disabled || undefined"
        class="flex min-h-9 items-center justify-between gap-3 px-3 py-1.5 text-body pointer-coarse:min-h-11"
        :class="[o.disabled ? 'cursor-not-allowed text-silver' : i === index ? 'cursor-pointer font-semibold text-blue-deep' : 'cursor-pointer text-charcoal', i === active && !o.disabled && 'bg-row-hover']"
        @mousemove="o.disabled || (active = i)" @mousedown.prevent @click="pick(i)">
        <span>{{ o.label }}</span>
        <UiIcon v-if="i === index" name="check" />
      </li>
    </ul></Teleport>
  </div>
</template>
