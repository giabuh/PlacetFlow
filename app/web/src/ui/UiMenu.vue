<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The less frequent actions of a page or a row, behind ⋯. Each item is a verb; a destructive one stands last and red. Arrow keys move,
     Esc closes and gives the focus back. The list is fixed under the button, so no box cuts it off. -->
<script setup lang="ts" generic="V extends string">
import { nextTick, onBeforeUnmount, ref, watch, type CSSProperties } from 'vue'
import UiIconButton from './UiIconButton.vue'

const props = defineProps<{ id?: string; label: string; items: readonly { id: V; label: string; danger?: boolean }[]; disabled?: boolean }>()
const emit = defineEmits<{ select: [id: V] }>()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const pos = ref<CSSProperties>({})
const buttons = () => [...list.value?.querySelectorAll?.<HTMLElement>('button') ?? []]
async function toggle() {
  open.value = !open.value
  if (!open.value) return
  const r = root.value?.getBoundingClientRect?.()
  if (r) {
    // Towards the middle of the page, and upwards when there is more room there.
    const { clientWidth: w, clientHeight: h } = document.documentElement
    const up = r.bottom > h - r.top
    pos.value = { ...(up ? { bottom: `${h - r.top + 4}px` } : { top: `${r.bottom + 4}px` }), ...(r.left + r.right < w ? { left: `${r.left}px` } : { right: `${w - r.right}px` }), maxHeight: `${(up ? r.top : h - r.bottom) - 12}px` }
  }
  await nextTick()
  buttons()[0]?.focus()
}
function close(back = true) {
  open.value = false
  if (back) root.value?.querySelector?.('button')?.focus()
}
// Closed first: what the item opens takes the focus and gives it back to the button.
function choose(id: V) {
  close()
  emit('select', id)
}
function onKey(e: KeyboardEvent) {
  const all = buttons(), at = all.indexOf(document.activeElement as HTMLElement)
  const to = { ArrowDown: (at + 1) % all.length, ArrowUp: (at - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key]
  if (to !== undefined) { e.preventDefault(); all[to]?.focus() }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
  else if (e.key === 'Tab') close(false)
}
const outside = (e: Event) => { if (!root.value?.contains(e.target as Node | null) && !list.value?.contains(e.target as Node | null)) close(false) }
const moved = () => close(false)
function listen(on: boolean) {
  const m = on ? 'addEventListener' : 'removeEventListener'
  document[m]('mousedown', outside)
  globalThis[m]?.('scroll', moved)
  globalThis[m]?.('resize', moved)
}
watch(open, listen)
watch(() => props.disabled, (d) => { if (d) open.value = false })
onBeforeUnmount(() => listen(false))
</script>

<template>
  <span ref="root" class="inline-flex shrink-0 grow-0!">
    <UiIconButton :id="id" icon="ellipsis" variant="secondary" :label="label" :disabled="disabled" aria-haspopup="menu" :aria-expanded="open" @click="toggle" />
    <Teleport to="body">
      <div v-if="open" ref="list" role="menu" :aria-label="label" class="fixed z-50 flex min-w-52 flex-col overflow-y-auto rounded-button border border-ash bg-canvas p-1.5 shadow-overlay" :style="pos" @keydown="onKey">
        <button v-for="x in items" :key="x.id" type="button" role="menuitem" tabindex="-1" class="min-h-9 cursor-pointer rounded-input px-2.5 py-1.5 text-left text-body pointer-coarse:min-h-11"
          :class="x.danger ? 'text-red hover:bg-red-tint focus:bg-red-tint' : 'text-charcoal hover:bg-paper focus:bg-paper'" @click="choose(x.id)">{{ x.label }}</button>
      </div>
    </Teleport>
  </span>
</template>
