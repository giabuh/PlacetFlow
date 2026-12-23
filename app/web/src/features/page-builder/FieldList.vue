<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The fields a block shows: order, labels and hiding, as changes on top of the workflow's own list. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { FlowField } from '../../../../server/studio/app.ts'
import type { FieldRule } from '../../../../server/studio/workspace.ts'
import { t } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import FieldKindIcon from '../canvas/components/FieldKindIcon.vue'
import { fieldRows, hideField, moveField, relabelField } from './fields.ts'

const props = defineProps<{ offered: FlowField[]; rule?: FieldRule; form: boolean; readonly: boolean }>()
const emit = defineEmits<{ change: [rule: FieldRule | undefined, renamed?: { id: string; box: HTMLInputElement }] }>()
const rows = computed(() => fieldRows(props.offered, props.rule))
const list = ref<HTMLElement | null>(null)
const held = ref<{ id: string; to: number } | null>(null)

const move = (id: string, to: number) => emit('change', moveField(props.offered, props.rule, id, to))
function rename(id: string, name: string, event: Event) {
  const box = event.target as HTMLInputElement
  const label = box.value.trim()
  emit('change', relabelField(props.rule, id, label === name ? '' : label), { id, box })
}
function track(e: PointerEvent) {
  if (!held.value) return
  e.preventDefault()
  const others = [...list.value!.querySelectorAll<HTMLElement>('[data-field]')].filter((el) => el.dataset.field !== held.value!.id)
  held.value.to = others.filter((el) => { const r = el.getBoundingClientRect(); return e.clientY > r.y + r.height / 2 }).length
}
function finish() {
  const done = held.value
  stop()
  if (done && rows.value.findIndex((r) => r.id === done.id) !== done.to) move(done.id, done.to)
}
const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); stop() } }
// As in drag.ts: a drag by finger must not end as a fling.
const hold = (e: Event) => e.preventDefault()
function listen(on: boolean) {
  const m = on ? 'addEventListener' : 'removeEventListener'
  document[m]('pointermove', track as EventListener)
  document[m]('pointerup', finish)
  document[m]('pointercancel', stop)
  document[m]('keydown', cancel as EventListener, true)
  document[m]('touchmove', hold, { passive: false })
}
function stop() { if (held.value) listen(false); held.value = null }
function grab(e: PointerEvent, id: string, at: number) {
  if (e.button !== 0 || props.readonly) return
  held.value = { id, to: at }
  listen(true)
}
onBeforeUnmount(stop)
// The line shows where the held row lands among the others.
const mark = (at: number) => {
  if (!held.value) return ''
  const from = rows.value.findIndex((r) => r.id === held.value!.id)
  if (at === from) return 'opacity-45'
  const place = at > from ? at - 1 : at
  return place === held.value.to ? 'border-t-blue' : place === held.value.to - 1 && place === rows.value.length - 2 ? 'border-b-blue' : ''
}
const ICON = 'grid size-8 shrink-0 cursor-pointer place-items-center rounded-button text-steel hover:bg-paper disabled:cursor-not-allowed disabled:opacity-35'
</script>

<template>
  <p v-if="!rows.length" class="text-small text-fog">{{ form ? 'Bước này chưa có mục nào để điền.' : 'Chưa có mục nào được nhập trước trang này.' }}</p>
  <ul v-else ref="list" aria-label="Các mục" class="flex flex-col">
    <li v-for="(r, i) in rows" :key="r.id" :data-field="r.id" class="flex flex-col border-y-2 border-transparent py-1" :class="mark(i)">
      <div class="flex items-center gap-1">
        <span v-if="!readonly" class="grid h-8 w-5 shrink-0 cursor-grab touch-none place-items-center text-fog" @pointerdown="grab($event, r.id, i)"><FieldKindIcon name="grip" /></span>
        <input :id="`pb-field-${r.id}`" :aria-label="`Tên hiển thị của ${r.name}`" :class="[input, r.hidden && 'line-through']" class="min-w-0 flex-1" maxlength="60" :value="r.label || r.name" @change="rename(r.id, r.name, $event)" />
        <button :id="`pb-field-${r.id}-up`" type="button" :class="ICON" :aria-label="`Chuyển ${r.name} lên`" :disabled="i === 0" @click="move(r.id, i - 1)"><FieldKindIcon name="up" /></button>
        <button :id="`pb-field-${r.id}-down`" type="button" :class="ICON" :aria-label="`Chuyển ${r.name} xuống`" :disabled="i === rows.length - 1" @click="move(r.id, i + 1)"><FieldKindIcon name="down" /></button>
      </div>
      <div class="flex items-center justify-between gap-2 pl-6 text-micro text-fog">
        <span class="min-w-0 truncate">{{ r.hidden ? 'Đang ẩn' : r.follows ? `Theo ${t('quyTrinh')}` : r.label ? `Tên gốc: ${r.name}` : 'Đã đổi vị trí' }}</span>
        <span v-if="form && r.required && !r.hidden">Bắt buộc</span>
        <button v-else :id="`pb-field-${r.id}-hide`" type="button" class="min-h-6 shrink-0 cursor-pointer px-1 font-semibold text-blue hover:underline disabled:cursor-not-allowed disabled:opacity-55"
          :aria-label="`${r.hidden ? 'Hiện lại' : 'Ẩn'} ${r.name}`" @click="emit('change', hideField(rule, r.id, !r.hidden))">{{ r.hidden ? 'Hiện lại' : 'Ẩn' }}</button>
      </div>
    </li>
  </ul>
  <p v-if="rows.some((r) => r.hidden)" class="mt-1 text-micro text-steel">Ẩn không phải là chặn xem: người có quyền vẫn đọc được mục này ở nơi khác.</p>
</template>
