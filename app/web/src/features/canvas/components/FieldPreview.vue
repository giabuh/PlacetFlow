<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sender form as the sender sees it (the real Fields.vue, inputs inert): click or Enter selects a field, drag reorders or drops a new kind. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import Fields from '../../requests/Fields.vue'
import { DEVICE_KINDS, KIND_MIME, isDeviceKind, toFormFields } from '../model/form-fields.ts'
import type { CanvasField } from '../model/types.ts'

defineProps({ fields: { type: Array as PropType<CanvasField[]>, required: true }, selected: { type: String as PropType<string | null>, default: null } })
const emit = defineEmits(['select', 'drop', 'move'])
const values = ref<Record<string, string>>({})
const over = ref<number | null>(null)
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
  <div class="flex min-h-40 flex-col gap-2" @dragover.prevent @drop.prevent="drop($event, fields.length)">
    <div v-for="(f, i) in fields" :key="f.id" :id="`fp-${f.id}`" :data-field-id="f.id" role="button" tabindex="0" draggable="true" :aria-pressed="selected === f.id"
      :aria-label="`Chọn ô ${f.name || 'chưa đặt tên'}`"
      class="cursor-pointer rounded-card border p-3 focus-visible:shadow-ring"
      :class="[selected === f.id ? 'border-blue ring-2 ring-blue' : 'border-ash hover:bg-paper', over === i && 'border-t-4 border-t-blue']"
      @click="emit('select', f.id)" @keydown.enter.self.prevent="emit('select', f.id)" @keydown.space.self.prevent="emit('select', f.id)"
      @dragstart="start($event, i)" @dragover.prevent="over = i" @dragleave="over = null" @drop.prevent.stop="drop($event, i)">
      <fieldset inert class="m-0 grid min-w-0 gap-3 border-0 p-0">
        <div v-if="isDeviceKind(f.type)" class="flex flex-col gap-1">
          <p class="text-body">
            <span aria-hidden="true">{{ DEVICE_KINDS.find((k) => k.value === f.type)!.icon }}</span>
            {{ f.name || 'Chưa đặt tên' }} <span class="text-small text-fog">({{ DEVICE_KINDS.find((k) => k.value === f.type)!.label }})</span>
          </p>
          <small v-if="f.hint" class="text-micro text-fog">{{ f.hint }}</small>
        </div>
        <Fields v-else v-model="values" :fields="toFormFields([f])" />
      </fieldset>
    </div>
  </div>
</template>
