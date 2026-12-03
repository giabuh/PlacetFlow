<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Live studio preview of the form: click or Enter selects a field, drag reorders or drops a new kind. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import Fields from '../../requests/Fields.vue'
import { KINDS, KIND_MIME, isDeviceKind, toFormFields } from '../model/form-fields.ts'
import type { CanvasField } from '../model/types.ts'
import FieldKindIcon from './FieldKindIcon.vue'

defineProps({ fields: { type: Array as PropType<CanvasField[]>, required: true }, selected: { type: String as PropType<string | null>, default: null } })
const emit = defineEmits(['select', 'drop', 'move'])
const values = ref<Record<string, string>>({})
const over = ref<number | null>(null)
const KIND_LABEL: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.value, k.label]))
const DEVICE_PLACEHOLDER: Record<string, string> = {
  photo: 'Chụp hoặc chọn tối đa 5 ảnh từ thiết bị',
  signature: 'Ký tay trực tiếp trên khung vẽ',
  location: 'Tự động lấy tọa độ hiện tại của thiết bị',
  scan: 'Quét mã QR hoặc mã vạch bằng camera',
}
function start(event: DragEvent, i: number) {
  event.dataTransfer?.setData('text/plain', `move:${i}`)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
function drop(event: DragEvent, index: number) {
  over.value = null
  const kind = event.dataTransfer?.getData(KIND_MIME)
  const moved = /^move:(\d+)$/.exec(event.dataTransfer?.getData('text/plain') ?? '')
  if (kind) emit('drop', { type: kind, index })
  else if (moved) emit('move', { from: Number(moved[1]), to: Number(moved[1]) < index ? index - 1 : index })
}
</script>

<template>
  <div class="mx-auto flex min-h-40 w-full max-w-2xl flex-col gap-2.5 rounded-lg border border-card-border bg-canvas p-4 shadow-lift md:p-5"
    @dragover.prevent @drop.prevent="drop($event, fields.length)">
    <div v-if="!fields.length" class="flex min-h-36 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-smoke bg-paper-soft px-4 py-8 text-center">
      <p class="text-body font-medium text-slate">Chưa có mục nào trong biểu mẫu</p>
      <p class="text-small text-fog">Bấm hoặc kéo một loại ô từ cột bên trái thả vào đây.</p>
    </div>
    <div v-for="(f, i) in fields" :key="f.id" :id="`fp-${f.id}`" :data-field-id="f.id" role="button" tabindex="0" draggable="true" :aria-pressed="selected === f.id"
      :aria-label="`Chọn ô ${f.name || 'chưa đặt tên'}`"
      class="group relative flex cursor-pointer flex-col gap-2 rounded-md border px-3.5 py-2.5 transition-colors transition-shadow focus-visible:shadow-focus"
      :class="[
        selected === f.id ? 'border-blue bg-blue-tint/40 shadow-focus' : 'border-ash bg-canvas hover:border-smoke-hover hover:bg-paper-soft/60',
        over === i && 'border-t-2 border-t-blue',
      ]"
      @click="emit('select', f.id)" @keydown.enter.self.prevent="emit('select', f.id)" @keydown.space.self.prevent="emit('select', f.id)"
      @dragstart="start($event, i)" @dragover.prevent="over = i" @dragleave="over = null" @drop.prevent.stop="drop($event, i)">
      <div class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5 text-label font-semibold tabular-nums transition-colors" :class="selected === f.id ? 'text-blue' : 'text-fog group-hover:text-steel'" aria-hidden="true">
          <FieldKindIcon name="grip" class="cursor-grab" />
          <span>#{{ i + 1 }}</span>
        </span>
        <div class="flex items-center gap-1.5">
          <span v-if="f.id === 'title'" class="inline-flex items-center gap-1 rounded-pill bg-paper px-2 py-0.5 text-label font-medium text-fog">
            <FieldKindIcon name="lock" class="size-3" />Cố định
          </span>
          <span class="inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-label font-semibold transition-colors"
            :class="selected === f.id ? 'bg-blue-tint text-blue-deep' : 'bg-paper text-steel'">
            <FieldKindIcon :name="f.type" class="size-3" />{{ KIND_LABEL[f.type] ?? f.type }}
          </span>
        </div>
      </div>
      <fieldset inert class="m-0 grid min-w-0 gap-2 border-0 p-0">
        <div v-if="isDeviceKind(f.type)" class="flex flex-col gap-1.5">
          <p class="text-small font-semibold text-charcoal">
            {{ f.name || 'Chưa đặt tên' }}<span v-if="f.required" class="ml-0.5 text-red">*</span>
          </p>
          <div class="flex items-center gap-3 rounded-input border border-dashed border-smoke bg-paper-soft px-3 py-2.5 text-small text-fog">
            <span class="grid size-8 shrink-0 place-items-center rounded-button border border-ash bg-canvas text-steel">
              <FieldKindIcon :name="f.type" />
            </span>
            <span class="min-w-0 truncate">{{ DEVICE_PLACEHOLDER[f.type] }}</span>
          </div>
          <small v-if="f.hint" class="text-micro text-fog">{{ f.hint }}</small>
        </div>
        <Fields v-else v-model="values" :fields="toFormFields([f])" />
      </fieldset>
    </div>
  </div>
</template>
