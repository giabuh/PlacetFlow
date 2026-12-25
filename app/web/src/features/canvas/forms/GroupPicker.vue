<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Groups as a chip combobox: the chosen ones are chips in the box, and typing opens a filtered list grouped by department.
     The list is in the page flow (not a floating layer), so a dialog's scroll area never clips it. Emits the new list of codes in the order of `choices`. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type PropType } from 'vue'
import { plain } from '../../../ui/table.ts'
import UiIcon from '../../../ui/UiIcon.vue'
import type { CanvasCatalogRole } from '../model/types.ts'

const props = defineProps({
  choices: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] },
  modelValue: { type: Array as PropType<string[]>, default: () => [] },
  idPrefix: { type: String, required: true },
  legend: { type: String, required: true },
  highlight: Boolean,
  autofocusFirst: Boolean,
  single: Boolean, // one group only: a choice replaces the last one and closes the list
  emptyWarn: { type: String, default: '' }, // shown in amber while nothing is chosen
})
const emit = defineEmits(['change'])
const root = ref<HTMLElement | null>(null)
const field = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const query = ref('')
const open = ref(false)
const act = ref(0)

const COMMON = 'Chung'
const dept = (r: CanvasCatalogRole) => String(r.phong_ban ?? '').trim()
const chosen = computed(() => props.choices.filter((r) => props.modelValue.includes(r.ma)))
// Departments in order of first appearance, the roles with none ("Chung") first.
const shown = computed(() => {
  const f = plain(query.value).trim()
  const hit = props.choices.filter((r) => !f || plain(r.ten).includes(f) || plain(dept(r)).includes(f))
  const order = [...new Set(hit.map(dept))].sort((a, b) => Number(b === '') - Number(a === ''))
  return order.map((d) => ({ name: d || COMMON, roles: hit.filter((r) => dept(r) === d) }))
})
const flat = computed(() => shown.value.flatMap((g) => g.roles))
const optId = (r: CanvasCatalogRole) => `${props.idPrefix}-o-${r.ma}`
const activeId = computed(() => (open.value && flat.value[act.value] ? optId(flat.value[act.value]) : undefined))
const listId = computed(() => `${props.idPrefix}-list`)
const legendId = computed(() => `${props.idPrefix}-legend`)

// The name cut around the typed text, found without diacritics; the cut is on the original letters.
function parts(name: string, q: string): [string, string, string] {
  const f = plain(q).trim()
  if (!f) return [name, '', '']
  let folded = ''
  const at: number[] = []
  for (let i = 0; i < name.length; i++) for (const c of plain(name[i])) { folded += c; at.push(i) }
  const i = folded.indexOf(f)
  if (i < 0) return [name, '', '']
  const from = at[i]
  const to = at[i + f.length - 1] + 1
  return [name.slice(0, from), name.slice(from, to), name.slice(to)]
}

const change = (ma: string, on: boolean) => emit('change', props.choices.map((r) => r.ma).filter((m) => (m === ma ? on : props.modelValue.includes(m))))
const toggle = (r: CanvasCatalogRole) => {
  if (!props.single) return change(r.ma, !props.modelValue.includes(r.ma))
  emit('change', [r.ma])
  hide()
}
const show = () => { open.value = true }
const hide = () => { listen(false); leaving = false; open.value = false; query.value = ''; act.value = 0 }
// A press outside takes the focus on mouse down. The list is in the page flow, so closing it then would move what is being
// pressed from under the mouse and lose the click: it closes once the click has landed.
let pressed = false
let leaving = false
const down = () => { pressed = true }
const up = () => { pressed = false; if (leaving) setTimeout(() => { if (leaving) hide() }) }
const blur = () => { if (pressed) leaving = true; else hide() }
const focus = () => { leaving = false; listen(true); show() }
function listen(on: boolean) {
  const set = on ? document.addEventListener : document.removeEventListener
  set.call(document, 'mousedown', down, true)
  set.call(document, 'mouseup', up, true)
}
onBeforeUnmount(() => listen(false))
const type = (e: Event) => { query.value = (e.target as HTMLInputElement).value; act.value = 0; open.value = true }
const clear = () => { emit('change', []); field.value?.focus?.() } // the button goes away with the last group
function drop(ma: string) { change(ma, false); field.value?.focus?.() }

function key(e: KeyboardEvent) {
  const last = flat.value.length - 1
  if (e.key === 'ArrowDown') { e.preventDefault(); if (open.value) act.value = Math.min(act.value + 1, last); else show() }
  else if (e.key === 'ArrowUp') { e.preventDefault(); act.value = Math.max(act.value - 1, 0) }
  // Enter never submits the dialog's form from here.
  else if (e.key === 'Enter') { e.preventDefault(); if (!open.value) show(); else if (flat.value[act.value]) toggle(flat.value[act.value]) }
  // The first Esc closes the list only: UiDialog (ui/modal.ts) leaves an Esc alone while an aria-haspopup control is expanded.
  else if (e.key === 'Escape') { if (open.value) { e.preventDefault(); e.stopPropagation(); open.value = false } }
  else if (e.key === 'Backspace' && !query.value && chosen.value.length) { change(chosen.value[chosen.value.length - 1].ma, false) }
}

watch([act, open], async () => {
  await nextTick()
  list.value?.querySelector?.('[aria-selected][data-active]')?.scrollIntoView?.({ block: 'nearest' })
})

defineExpose({
  focusFirst() {
    root.value?.scrollIntoView?.({ block: 'center' })
    field.value?.focus?.()
  },
})
</script>

<template>
  <fieldset ref="root" class="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0" :class="highlight && 'rounded-card border! border-blue bg-blue-tint/50 p-3!'">
    <legend :id="legendId" class="mb-1.5 p-0 text-small font-medium text-charcoal">{{ legend }}</legend>
    <div class="flex cursor-text flex-wrap items-center gap-1.5 rounded-input border border-field bg-canvas p-1.5 focus-frame" @click="field?.focus?.()">
      <span v-for="r in chosen" :key="r.ma" :title="dept(r) ? `${r.ten} – ${dept(r)}` : r.ten" class="inline-flex max-w-full items-center gap-0.5 rounded-pill border border-blue/30 bg-blue-tint py-0.5 pr-0.5 pl-2.5 text-small font-medium text-blue-deep">
        <span class="truncate">{{ r.ten }}</span>
        <span v-if="r.nobody" class="shrink-0 text-amber">· chưa có ai</span>
        <button type="button" class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-pill hover:bg-canvas" :aria-label="`Bỏ ${r.ten}`" @click.stop="drop(r.ma)"><UiIcon name="x" class="size-4" /></button>
      </span>
      <input ref="field" :id="`${idPrefix}-q`" :data-autofocus="autofocusFirst ? '' : undefined" type="text" role="combobox" autocomplete="off" class="h-7 min-w-30 flex-1 basis-35 border-0 bg-transparent px-1 text-body text-charcoal outline-none placeholder:text-silver"
        aria-autocomplete="list" aria-haspopup="listbox" :aria-expanded="open ? 'true' : 'false'" :aria-controls="listId" :aria-activedescendant="activeId" :aria-labelledby="legendId"
        :placeholder="single ? (chosen.length ? 'Đổi nhóm…' : 'Tìm và chọn nhóm…') : chosen.length ? 'Thêm nhóm…' : 'Tìm và thêm nhóm…'" :value="query" @focus="focus" @click="single && show()" @blur="blur" @input="type" @keydown="key" />
      <ul v-if="open" :id="listId" ref="list" role="listbox" tabindex="-1" :aria-multiselectable="single ? undefined : 'true'" :aria-labelledby="legendId" class="-mx-1.5 mt-1 -mb-1.5 max-h-65 basis-full overflow-y-auto rounded-b-input border-t border-field bg-canvas py-1" @mousedown.prevent>
        <li v-if="!flat.length" class="px-3 py-3 text-small text-fog">Không có nhóm nào khớp “{{ query.trim() }}”.</li>
        <template v-for="g in shown" :key="g.name">
          <li role="presentation" class="sticky -top-1 border-t border-ash bg-canvas px-3 pt-2 pb-1 text-micro font-semibold text-fog first:border-t-0">{{ g.name }}</li>
          <li v-for="r in g.roles" :id="optId(r)" :key="r.ma" role="option" :aria-selected="modelValue.includes(r.ma) ? 'true' : 'false'" :data-active="flat[act]?.ma === r.ma ? '' : undefined"
            class="group flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-body text-charcoal" :class="flat[act]?.ma === r.ma && 'bg-paper'" @click="act = flat.indexOf(r); toggle(r)">
            <input :type="single ? 'radio' : 'checkbox'" tabindex="-1" aria-hidden="true" class="pointer-events-none shrink-0" :checked="modelValue.includes(r.ma)" />
            <span><template v-for="(p, i) in parts(r.ten, query)" :key="i"><mark v-if="i === 1" class="bg-transparent font-semibold text-blue-deep">{{ p }}</mark><template v-else>{{ p }}</template></template></span>
            <span v-if="r.nobody" class="ml-auto shrink-0 text-small text-amber">Chưa có ai trong nhóm</span>
          </li>
        </template>
      </ul>
    </div>
    <div v-if="!single" class="flex items-center justify-between text-micro text-fog">
      <span v-if="chosen.length">{{ chosen.length }} / {{ choices.length }} nhóm</span>
      <span v-else>{{ choices.length }} nhóm để chọn</span>
      <button v-if="chosen.length" type="button" class="cursor-pointer underline hover:text-charcoal" @click="clear">Bỏ hết</button>
    </div>
    <p v-if="emptyWarn && !chosen.length" class="m-0 rounded-button bg-amber-tint px-2 py-1 text-small text-amber">{{ emptyWarn }}</p>
  </fieldset>
</template>
