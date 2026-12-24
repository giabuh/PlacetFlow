<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The step that goes back to the sender: which of their own fields they may change. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, watch, type PropType } from 'vue'
import type { ReviseNode, StartNode } from '../model/types.ts'
import { formProps, type FocusTarget, type FormProps } from './form-props.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import { t } from '../../../core/terms.ts'

const props = defineProps({ ...formProps as FormProps<ReviseNode>, focusTarget: { type: Object as PropType<FocusTarget | null>, default: null } })
const emit = defineEmits(['ops'])
const fields = computed(() => props.graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? [])
const on = (id: string) => props.node.props.fields.some((x) => x.id === id)
function toggle(id: string, want: boolean) {
  const value = fields.value.filter((f) => (f.id === id ? want : on(f.id))).map(({ meaning: _, ...f }) => structuredClone(f))
  emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.fields', value }])
}
async function applyFocus() {
  if (!props.focusTarget) return
  await nextTick()
  await nextTick()
  const el = document.getElementById?.(`i-rev-${fields.value.find((f) => f.id === props.focusTarget?.fieldId)?.id ?? fields.value[0]?.id}`)
  el?.scrollIntoView?.({ block: 'center' })
  el?.focus?.()
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)
</script>

<template>
  <div class="flex flex-col gap-2">
    <div v-if="focusTarget?.title" id="i-rev-guide" class="rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
      <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
      <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
    </div>
    <p v-if="!fields.length" class="text-small text-fog">Biểu mẫu {{ t('nguoiGui') }} chưa có mục nào.</p>
    <fieldset v-else class="flex min-w-0 flex-col gap-2">
      <legend class="mb-2 text-small font-medium">Mục {{ t('nguoiGui') }} được sửa</legend>
      <label v-for="f in fields" :key="f.id" class="flex min-w-0 items-start gap-2 text-body">
        <input :id="`i-rev-${f.id}`" type="checkbox" class="mt-1 shrink-0" :checked="on(f.id)" @change="toggle(f.id, ($event.target as HTMLInputElement).checked)" />
        <span class="min-w-0 wrap-anywhere">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }}</span>
      </label>
    </fieldset>
  </div>
</template>
