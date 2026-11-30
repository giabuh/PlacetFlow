<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The revise block in the sidebar: the chosen start fields as a read-only list; openSetup opens the field picker. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { ReviseNode, StartNode } from '../model/types.ts'
import { formProps, type FocusTarget, type FormProps } from './form-props.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import { T, t } from '../../../core/terms.ts'
import { titleOf } from '../model/blocks.ts'
import ReviseFieldPicker from '../components/ReviseFieldPicker.vue'

const props = defineProps(formProps as FormProps<ReviseNode>)
const emit = defineEmits(['ops'])
const startFields = computed(() => props.graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? [])
const picking = ref(false)
const target = shallowRef<FocusTarget | null>(null)
let seq = 0
function openSetup(focus: FocusTarget | null = null) {
  target.value = focus ? { ...focus, _seq: ++seq } : null
  picking.value = true
}
defineExpose({ openSetup })
function toggle(id: string, on: boolean) {
  const value = startFields.value.filter((f) => (f.id === id ? on : props.node.props.fields.some((x) => x.id === f.id))).map(({ meaning, ...f }) => structuredClone(f))
  emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.fields', value }])
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <p v-if="!startFields.length" class="text-small text-fog">Khối {{ T('nguoiGui') }} nộp {{ t('hoSo') }} chưa có mục nào.</p>
    <template v-else>
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Mục được sửa</h3>
      <p v-if="!node.props.fields.length" id="i-revs-none" class="text-small text-fog">Chưa chọn mục nào</p>
      <ul v-else id="i-revs-list" class="flex flex-col gap-1 text-body">
        <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }}</li>
      </ul>
    </template>
    <ReviseFieldPicker :open="picking" :title="node.name || titleOf(node.kind)" :fields="startFields" :chosen="node.props.fields.map((x) => x.id)" :focus-target="target" @toggle="toggle" @close="(picking = false, target = null)" />
  </div>
</template>
