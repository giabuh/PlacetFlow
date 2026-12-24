<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A text box that offers matches under it while the person types; the screen finds them. v-model: the typed text. options: what is offered
     now; note is a second line; aside: the last way out, not a match, apart from the others. @pick: the chosen value. The list opens on
     typing and on the arrow keys, Enter takes the marked one, Esc closes it. Attrs go to the box. -->
<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { input } from './classes.ts'
import UiIcon from './UiIcon.vue'

export type ComboOption = { value: string; label: string; note?: string; aside?: boolean }
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ options?: ComboOption[]; label: string }>(), { options: () => [] })
const text = defineModel<string>({ default: '' })
const emit = defineEmits<{ pick: [value: string]; leave: [] }>()
const uid = useId()
const box = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const open = ref(false)
const active = ref(-1)
const shown = computed(() => open.value && props.options.length > 0)
const optionId = (i: number) => `${uid}-o${i}`
const inSight = (id: string) => document.getElementById?.(id)?.scrollIntoView?.({ block: 'nearest' })

// The first match is marked, so Enter takes it; the way out never by itself.
watch(() => props.options, (now) => { active.value = now[0] && !now[0].aside ? 0 : -1 }, { immediate: true })
// The bar at the bottom of a page would cover a list that opens low.
watch(shown, (now) => { if (now) nextTick(() => list.value?.scrollIntoView?.({ block: 'nearest' })) })

function type(e: Event) {
  text.value = (e.target as HTMLInputElement).value
  open.value = true
}
function pick(o: ComboOption | undefined) {
  if (!o) return
  open.value = false
  emit('pick', o.value)
}
function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const n = props.options.length, step = e.key === 'ArrowDown' ? 1 : -1
    if (!shown.value) { open.value = true; return }
    active.value = active.value < 0 && step < 0 ? n - 1 : (active.value + step + n) % n
    nextTick(() => inSight(optionId(active.value)))
  } else if (e.key === 'Enter' && shown.value) {
    e.preventDefault()
    pick(props.options[active.value])
  } else if (e.key === 'Escape' && shown.value) {
    e.preventDefault()
    e.stopPropagation()
    open.value = false
  }
}
function leave() {
  open.value = false
  emit('leave')
}
defineExpose({ focus: () => box.value?.focus?.() })
</script>

<template>
  <div class="relative min-w-0">
    <input ref="box" v-bind="$attrs" type="text" role="combobox" autocomplete="off" aria-autocomplete="list" aria-haspopup="listbox" :aria-expanded="shown" :aria-controls="shown ? `${uid}-list` : undefined"
      :aria-activedescendant="shown && active >= 0 ? optionId(active) : undefined" :value="text" :class="[input, 'pr-10']" @input="type" @keydown="onKey" @blur="leave" />
    <UiIcon name="search" class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-fog" />
    <ul v-if="shown" :id="`${uid}-list`" ref="list" role="listbox" :aria-label="label" class="absolute inset-x-0 top-full z-30 mt-1 max-h-80 scroll-mb-24 overflow-y-auto rounded-input border border-field bg-canvas py-1 shadow-overlay" @mousedown.prevent>
      <li v-for="(o, i) in options" :id="optionId(i)" :key="o.value" role="option" :aria-selected="i === active" class="flex min-h-9 cursor-pointer flex-col justify-center px-3 py-1.5 pointer-coarse:min-h-11"
        :class="[i === active && 'bg-row-hover', o.aside && i && 'mt-1 border-t border-ash']" @mousemove="active = i" @click="pick(o)">
        <span class="text-body wrap-anywhere" :class="o.aside ? 'text-blue-deep' : 'text-charcoal'">{{ o.label }}</span>
        <span v-if="o.note" class="text-micro text-steel tabular-nums">{{ o.note }}</span>
      </li>
    </ul>
  </div>
</template>
