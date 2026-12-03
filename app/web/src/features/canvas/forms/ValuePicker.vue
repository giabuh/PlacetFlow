<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cell of a Lựa chọn column: a search combobox over the column's own values, org groups and other sources. Typing a new name offers "Tạo"; the parent adds the picked entry to the column's list. No code is ever shown.
     The popup is teleported to body as position:fixed from the button's rect (as UiSelect does), so an overflow-x-auto row or a dialog never clips it; flipped above when there is no room below. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type CSSProperties, type PropType } from 'vue'
import { t } from '../../../core/terms.ts'
import { control } from '../../../ui/classes.ts'
import ValueIcon from './ValueIcon.vue'
import { sameName, slugCode, valueLabel, valueOfCell } from '../model/output-values.ts'
import type { CanvasCatalogRole, CanvasOutputValue, CanvasTableOutput } from '../model/types.ts'

type FieldChoiceItem = { field: string; fieldLabel: string; code: string; label: string }
type DataVarItem = { var: string; label: string }
type PickerEntry = CanvasOutputValue & { code?: string | number | boolean; var?: string }
type PickerItem = { label: string; icon?: string; entry: PickerEntry }
type PickerSection = { title: string; items: PickerItem[]; note?: string; extra?: number }
type PickerRow = { id?: string; label?: string; entry?: PickerEntry; run: () => void }

const props = defineProps({
  id: { type: String, required: true },
  output: { type: Object as PropType<CanvasTableOutput>, required: true },
  roles: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] },
  fieldChoices: { type: Array as PropType<FieldChoiceItem[]>, default: () => [] },
  dataVars: { type: Array as PropType<DataVarItem[]>, default: () => [] },
  modelValue: { type: String, default: '' },
  autofocus: { type: Boolean, default: false },
})
const emit = defineEmits(['pick'])
const LIMIT = 5
const open = ref(false)
const q = ref('')
const more = ref(false)
const all = ref(false)
const active = ref(0)
const moved = ref(false) // the arrow keys have moved the highlight since the last typing
const root = ref<HTMLElement | null>(null)
const btn = ref<HTMLButtonElement | null>(null)
const pop = ref<HTMLElement | null>(null)
const pos = ref<CSSProperties>({})
defineExpose({
  focus: () => btn.value?.focus?.(),
  scrollIntoView: (opts?: boolean | ScrollIntoViewOptions) => (root.value ?? btn.value)?.scrollIntoView?.(opts),
})

const values = computed(() => props.output.values ?? [])
const current = computed(() => valueOfCell(props.output, props.modelValue))
const gone = computed(() => props.modelValue !== '' && !current.value)
const shown = computed(() => (current.value ? valueLabel(current.value, props.roles) : gone.value ? '(đã bị xoá)' : 'Chọn…'))
// Slug folds case and accents, so a substring of it is a search that ignores both.
const typed = computed(() => q.value.trim())
const needle = computed(() => slugCode(q.value, []))
const has = (label: string) => !typed.value || (isNum.value ? String(label).includes(typed.value.replace(',', '.')) : slugCode(label, []).includes(needle.value))
const same = (label: string) => (isNum.value ? typedNum.value !== null && Number(label) === typedNum.value : sameName(label, typed.value))
const searching = computed(() => more.value || typed.value !== '')
const isNum = computed(() => props.output.type === 'number')
// A number is its own value: typed text is read as a number (`,` or `.`), never slugged.
const typedNum = computed(() => (/^-?\d+([.,]\d+)?$/.test(typed.value) ? Number(typed.value.replace(',', '.')) : null))
const dataOk = computed(() => props.output.type === 'string')

const sections = computed(() => {
  const list: PickerSection[] = []
  const add = (title: string, items: PickerItem[], note?: string) => items.length && list.push({ title, items, note })
  const listed = (v: { from: string; code?: string | number | boolean; var?: string }) => values.value.some((x) => x.from === v.from && x.code === v.code && (x as PickerEntry).var === v.var)
  if (!more.value) {
    add('ĐÃ DÙNG Ở CỘT NÀY', values.value.filter((v) => has(valueLabel(v, props.roles))).map((v) => ({ label: valueLabel(v, props.roles), icon: v.from === 'group' ? 'group' : v.from === 'data' ? 'data' : '', entry: v })))
    const rest = props.roles.filter((r) => !listed({ from: 'group', code: r.ma }) && has(r.ten))
    const cut = typed.value || all.value ? rest : rest.slice(0, LIMIT)
    add('NHÓM TRONG TỔ CHỨC', cut.map((r) => ({ label: r.ten, icon: 'group', entry: { from: 'group', code: r.ma, label: '' } })))
    if (cut.length < rest.length) list.at(-1)!.extra = rest.length - cut.length
  }
  if (searching.value) {
    const byField = new Map<string, FieldChoiceItem[]>()
    for (const c of props.fieldChoices) {
      if (listed({ from: 'choice', code: c.code }) || !has(c.label)) continue
      byField.set(c.field, [...(byField.get(c.field) ?? []), c])
    }
    for (const [field, cs] of byField) add(`LỰA CHỌN CỦA TRƯỜNG “${cs[0].fieldLabel}”`, cs.map((c) => ({ label: c.label, entry: { from: 'choice', code: c.code, field, label: c.label } })))
    if (dataOk.value) add('THEO DỮ LIỆU', props.dataVars.filter((d) => !listed({ from: 'data', var: d.var }) && has(d.label)).map((d) => ({ label: d.label, icon: 'data', entry: { from: 'data', var: d.var, label: d.label } })), `Mỗi ${t('deNghi')} ra một nhóm khác. Dùng được cho khối Duyệt, không so được ở Rẽ nhánh.`)
  }
  return list
})
const known = computed(() => [...values.value.map((v) => valueLabel(v, props.roles)), ...props.roles.map((r) => r.ten), ...props.fieldChoices.map((c) => c.label), ...(dataOk.value ? props.dataVars.map((d) => d.label) : [])])
// Booleans cannot gain values; a number needs a valid number.
const canCreate = computed(() => typed.value !== '' && props.output.type !== 'boolean' && (!isNum.value || typedNum.value !== null) && !known.value.some(same))
const hasOther = computed(() => props.fieldChoices.length > 0 || (dataOk.value && props.dataVars.length > 0))
// Every row in keyboard order: values, then "Nguồn khác…", then "Tạo".
const rows = computed((): PickerRow[] => [
  ...sections.value.flatMap((s) => s.items.map((it) => ({ ...it, run: () => choose(it.entry) }))),
  ...(!searching.value && hasOther.value ? [{ id: 'more', run: () => { more.value = true; active.value = 0 } }] : []),
  ...(canCreate.value ? [{ id: 'new', run: () => choose(isNum.value ? { from: 'custom', code: typedNum.value as number, label: '' } : { from: 'custom', code: slugCode(typed.value, [...values.value.map((v) => v.code as string), ...props.roles.map((r) => r.ma)]), label: typed.value }) }] : []),
])
const rowAt = computed(() => new Map(rows.value.map((r, i) => [r.entry, i])))

function choose(entry: PickerEntry) {
  emit('pick', entry)
  close()
}
function close() {
  open.value = false
  q.value = ''
  more.value = false
  all.value = false
}
function place() {
  const r = root.value?.getBoundingClientRect?.()
  if (!r) return
  const h = globalThis.innerHeight || 0, w = globalThis.innerWidth || 0
  const below = h - r.bottom, flip = below < 360 && r.top > below
  pos.value = {
    left: `${Math.max(8, w ? Math.min(r.left, w - 272) : r.left)}px`, minWidth: `${r.width}px`,
    maxHeight: `${Math.max(160, (flip ? r.top : below) - 8)}px`,
    ...(flip ? { bottom: `${h - r.top + 4}px` } : { top: `${r.bottom + 4}px` }),
  }
}
// A scroll inside the popup's own list leaves it where it is.
const scrolled = (e: Event) => { if (!pop.value?.contains?.(e.target as Node | null)) place() }
function listen(on: boolean) {
  const m = on ? 'addEventListener' : 'removeEventListener'
  globalThis[m]?.('scroll', scrolled, true)
  globalThis[m]?.('resize', place)
}
watch(open, listen)
onBeforeUnmount(() => listen(false))
async function show() {
  place()
  open.value = true
  active.value = Math.max(0, values.value.findIndex((v) => v === current.value))
  await nextTick()
  document.getElementById(`${props.id}-q`)?.focus({ preventScroll: true })
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation?.(); close(); document.getElementById(props.id)?.focus(); return }
  if (e.key === 'Enter') {
    e.preventDefault?.()
    // Typed text that names a listed value picks it; otherwise it creates, unless the arrow keys chose a row.
    const same1 = typed.value && rows.value.find((r) => r.label !== undefined && same(r.label))
    const make = typed.value && !moved.value && canCreate.value && rows.value.at(-1)
    ;(same1 || make || rows.value[active.value])?.run()
    return
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key as 'ArrowDown' | 'ArrowUp']
  if (!step || !rows.value.length) return
  e.preventDefault?.()
  moved.value = true
  active.value = (active.value + step + rows.value.length) % rows.value.length
}
const typedNow = (e: Event) => { q.value = (e.target as HTMLInputElement).value; active.value = 0; moved.value = false }
// The popup lives in body, so focus leaving the button or the popup closes only when it lands outside both.
const away = (e: FocusEvent) => { if (!root.value?.contains?.(e.relatedTarget as Node | null) && !pop.value?.contains?.(e.relatedTarget as Node | null)) close() }
const optionClass = (i: number | undefined) => ['flex w-full cursor-pointer items-center gap-2 rounded-input px-2.5 py-1.5 text-left text-body', i === active.value ? 'bg-blue-tint text-blue' : 'hover:bg-paper']
</script>

<template>
  <div ref="root" class="relative" @focusout="away">
    <button :id="id" ref="btn" type="button" :data-autofocus="autofocus ? '' : undefined" :class="[control, 'flex items-center justify-between gap-2 text-left', gone && 'border-red text-red']" aria-haspopup="listbox" :aria-expanded="open" @click="open ? close() : show()">
      <span class="truncate">{{ shown }}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-4 shrink-0 text-fog"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <Teleport to="body"><div v-if="open" ref="pop" class="fixed z-50 flex min-w-64 flex-col gap-0.5 rounded-card border border-ash bg-canvas p-1.5 shadow-pop" :style="pos" @focusout="away">
      <button v-if="more" :id="`${id}-back`" type="button" class="flex items-center gap-1.5 rounded-input px-2.5 py-1.5 text-small text-fog hover:bg-paper" @click="more = false; active = 0">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-4"><path d="m15 18-6-6 6-6" /></svg>Quay lại
      </button>
      <input :id="`${id}-q`" :value="q" :class="control" type="text" role="combobox" aria-label="Tìm hoặc gõ tên mới" autocomplete="off" aria-autocomplete="list" aria-expanded="true" :aria-controls="`${id}-list`" :aria-activedescendant="rows.length ? `${id}-${rows[active]?.id ? rows[active].id : `o${active}`}` : undefined" @input="typedNow" @keydown="key" />
      <div :id="`${id}-list`" role="listbox" :aria-label="shown" class="flex max-h-72 min-h-0 flex-col gap-0.5 overflow-y-auto" @mousedown.prevent>
        <template v-for="s in sections" :key="s.title">
          <div class="px-2.5 pt-2 text-small font-semibold tracking-wide text-fog">{{ s.title }}</div>
          <div v-for="it in s.items" :id="`${id}-o${rowAt.get(it.entry)}`" :key="it.label + (it.entry.code ?? it.entry.var)" role="option" tabindex="-1" :aria-selected="it.entry === current" :class="optionClass(rowAt.get(it.entry))" @click="choose(it.entry)">
            <ValueIcon v-if="it.icon" :kind="it.icon" class="size-4 shrink-0 text-fog" />
            <span class="min-w-0 grow wrap-anywhere">{{ it.label }}</span>
          </div>
          <button v-if="s.extra" :id="`${id}-all`" type="button" class="rounded-input px-2.5 py-1.5 text-left text-small text-blue hover:underline" @click="all = true">{{ `Xem thêm ${s.extra} nhóm` }}</button>
          <p v-if="s.note" class="px-2.5 pb-1 text-small text-fog">{{ s.note }}</p>
        </template>
        <div v-if="!searching && hasOther" :id="`${id}-more`" :class="[optionClass(rows.length - 1 - (canCreate ? 1 : 0)), 'mt-1 border-t border-ash']" role="option" tabindex="-1" :aria-selected="false" @click="more = true; active = 0">Nguồn khác…</div>
        <div v-if="canCreate" :id="`${id}-new`" role="option" tabindex="-1" :aria-selected="active === rows.length - 1" :class="[optionClass(rows.length - 1), 'mt-1 border-t border-ash']" @click="rows.at(-1)!.run()">
          <span aria-hidden="true">↵</span><span>{{ `Tạo “${typed}”` }}</span>
        </div>
      </div>
    </div></Teleport>
  </div>
</template>
