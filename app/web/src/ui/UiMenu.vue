<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The "⋯" of a row: what else can be done with it. `label` names the button for a screen reader ("Thao tác khác với Nghỉ phép").
     It opens in the top layer, so no box around it can cut it off. Focus is back on the button before `pick` says what was chosen, so a
     dialog opened from it gives the focus back there. -->
<script setup lang="ts" generic="V extends string">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import UiIconButton from './UiIconButton.vue'

export type MenuItem<V extends string = string> = { id: V; label: string; danger?: boolean; disabled?: boolean }
const props = defineProps<{ id?: string; label: string; items: readonly MenuItem<V>[]; disabled?: boolean }>()
const emit = defineEmits<{ pick: [id: V] }>()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const box = ref<HTMLElement | null>(null)
const place = ref<{ top?: string; bottom?: string; right: string }>({ right: '0px' })
const GAP = 4
const trigger = () => root.value?.querySelector<HTMLElement>('button')
const entries = () => [...(box.value?.querySelectorAll?.<HTMLElement>('button:not(:disabled)') ?? [])]

function close(back = true) {
  if (!open.value) return
  open.value = false
  listen(false)
  if (back) trigger()?.focus()
}
async function toggle() {
  if (open.value) return close()
  open.value = true
  listen(true)
  await nextTick()
  const at = trigger()?.getBoundingClientRect()
  box.value?.showPopover?.()
  if (at && box.value) {
    const { clientWidth, clientHeight } = document.documentElement
    const right = Math.max(GAP, clientWidth - at.right) + 'px'
    place.value = at.bottom + GAP + box.value.offsetHeight > clientHeight && at.top > clientHeight / 2 ? { bottom: clientHeight - at.top + GAP + 'px', right } : { top: at.bottom + GAP + 'px', right }
  }
  entries()[0]?.focus()
}
function choose(id: V) {
  close()
  emit('pick', id)
}
function onKey(e: KeyboardEvent) {
  const list = entries(), now = list.indexOf(document.activeElement as HTMLElement)
  const to = { ArrowDown: (now + 1) % list.length, ArrowUp: (now - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key]
  if (to !== undefined) { e.preventDefault(); list[to]?.focus() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } else if (e.key === 'Tab') close()
}
const outside = (e: Event) => { if (!root.value?.contains(e.target as Node | null)) close(false) }
// A page that scrolls would leave the menu behind.
const away = () => close(false)
function listen(on: boolean) {
  const f = on ? 'addEventListener' : 'removeEventListener'
  globalThis.document?.[f]?.('pointerdown', outside, true)
  globalThis.document?.[f]?.('scroll', away, true)
  globalThis.window?.[f]?.('resize', away)
}
onBeforeUnmount(() => listen(false))
</script>

<template>
  <span ref="root" class="inline-flex shrink-0 grow-0!">
    <UiIconButton :id="id" icon="ellipsis" :label="label" :disabled="disabled" aria-haspopup="menu" :aria-expanded="open ? 'true' : 'false'" @click="toggle" />
    <div v-if="open" ref="box" popover="manual" role="menu" :aria-label="label" :style="place"
      class="fixed inset-auto z-50 m-0 min-w-52 rounded-card border border-ash bg-canvas p-1 shadow-overlay" @keydown="onKey">
      <button v-for="i in props.items" :key="i.id" type="button" role="menuitem" tabindex="-1" :disabled="i.disabled" :data-item="i.id"
        class="flex min-h-10 w-full cursor-pointer items-center rounded-button px-3 text-left text-body hover:bg-paper pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:text-fog"
        :class="i.danger ? 'text-red-deep' : 'text-charcoal'" @click="choose(i.id)">{{ i.label }}</button>
    </div>
  </span>
</template>