<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sender form as a preview where each field is a toggle: the ones the sender may change get a ring and a chip. Inputs are inert. -->
<script setup lang="ts">
import { nextTick, ref, watch, type PropType } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import Fields from '../../requests/Fields.vue'
import { UNNAMED_FIELD } from '../model/labels.ts'
import { toFormFields } from '../model/form-fields.ts'
import type { CanvasField } from '../model/types.ts'
import type { FocusTarget } from '../forms/form-props.ts'

const props = defineProps({
  open: Boolean,
  fields: { type: Array as PropType<CanvasField[]>, required: true },
  chosen: { type: Array as PropType<string[]>, required: true },
  title: { type: String, default: '' },
  focusTarget: { type: Object as PropType<FocusTarget | null>, default: null },
})
const emit = defineEmits(['toggle', 'close'])
const values = ref<Record<string, string>>({})
const itemRefs = new Map<string, HTMLElement>()
const bindRef = (id: string, el: unknown) => { if (el) itemRefs.set(id, el as HTMLElement); else itemRefs.delete(id) }
// The dialog focuses its first input, which is inert here: land on the targeted or first field wrapper instead, once the dialog's own focus has run.
watch(() => [props.open, props.focusTarget], async ([o]) => {
  if (!o) return
  await nextTick()
  const targetId = props.focusTarget?.fieldId && props.fields.some((f) => f.id === props.focusTarget!.fieldId)
    ? props.focusTarget.fieldId
    : props.fields[0]?.id
  const el = document.getElementById?.(`rp-${targetId}`) || (targetId && itemRefs.get(targetId)) as HTMLElement | undefined
  el?.scrollIntoView?.({ block: 'center' })
  el?.focus?.()
}, { flush: 'post' })
const on = (id: string) => props.chosen.includes(id)
</script>

<template>
  <UiDialog :open="open" full info :title="title" @close="emit('close')">
    <div class="flex flex-col gap-2">
      <div v-if="focusTarget?.title" id="rp-guide" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
        <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
        <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
      </div>
      <div v-for="f in fields" :key="f.id" :ref="(el) => bindRef(f.id, el)" :id="`rp-${f.id}`" :data-field-id="f.id" :data-autofocus="focusTarget?.fieldId === f.id ? '' : undefined" role="button" tabindex="0" :aria-pressed="on(f.id)"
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
