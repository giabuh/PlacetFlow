<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sender form as a preview where each field is a toggle: the ones the sender may change get a ring and a chip. Inputs are inert. -->
<script setup>
import { nextTick, ref, watch } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import Fields from '../../requests/Fields.vue'
import { UNNAMED_FIELD } from '../model/labels.js'
import { toFormFields } from '../model/form-fields.js'

const props = defineProps({ open: Boolean, fields: { type: Array, required: true }, chosen: { type: Array, required: true }, title: { type: String, default: '' } })
const emit = defineEmits(['toggle', 'close'])
const values = ref({})
// The dialog focuses its first input, which is inert here: land on the first field wrapper instead, once the dialog's own focus has run.
watch(() => props.open, async (o) => {
  if (!o) return
  await nextTick()
  await nextTick()
  document.getElementById(`rp-${props.fields[0]?.id}`)?.focus()
}, { flush: 'post' })
const on = (id) => props.chosen.includes(id)
</script>

<template>
  <UiDialog :open="open" full info :title="title" @close="emit('close')">
    <div class="flex flex-col gap-2">
      <div v-for="f in fields" :key="f.id" :id="`rp-${f.id}`" role="button" tabindex="0" :aria-pressed="on(f.id)"
        :aria-label="`Chọn mục ${f.name?.trim() ? f.name : UNNAMED_FIELD}`"
        class="relative cursor-pointer rounded-card border p-3 focus-visible:shadow-ring"
        :class="on(f.id) ? 'border-blue ring-2 ring-blue' : 'border-ash hover:bg-paper'"
        @click="emit('toggle', f.id, !on(f.id))" @keydown.enter.self.prevent="emit('toggle', f.id, !on(f.id))" @keydown.space.self.prevent="emit('toggle', f.id, !on(f.id))">
        <span v-if="on(f.id)" :id="`rp-chip-${f.id}`" class="absolute right-2 top-2 rounded-card bg-blue px-2 text-small text-canvas">✓ Được sửa</span>
        <fieldset inert class="m-0 grid min-w-0 gap-3 border-0 p-0">
          <Fields v-model="values" :fields="toFormFields([f])" />
        </fieldset>
      </div>
    </div>
  </UiDialog>
</template>
