<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The revise block in the sidebar: the chosen start fields as a read-only list and a button that opens the field picker. -->
<script setup>
import { computed, ref } from 'vue'
import { formProps } from './form-props.js'
import { UNNAMED_FIELD } from '../model/labels.js'
import { T, t } from '../../../core/terms.js'
import UiButton from '../../../ui/UiButton.vue'
import { titleOf } from '../model/blocks.js'
import ReviseFieldPicker from '../components/ReviseFieldPicker.vue'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const startFields = computed(() => props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? [])
const picking = ref(false)
function toggle(id, on) {
  const value = startFields.value.filter((f) => (f.id === id ? on : props.node.props.fields.some((x) => x.id === f.id))).map(({ meaning, ...f }) => structuredClone(f))
  emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.fields', value }])
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <p v-if="!startFields.length" class="text-small text-fog">Khối {{ T('nguoiGui') }} nộp {{ t('hoSo') }} chưa có mục nào.</p>
    <template v-else>
      <h3 class="text-small font-medium">Mục được sửa</h3>
      <p v-if="!node.props.fields.length" id="i-revs-none" class="text-small text-fog">Chưa chọn mục nào</p>
      <ul v-else id="i-revs-list" class="flex flex-col gap-1 text-body">
        <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }}</li>
      </ul>
      <div><UiButton id="i-open-revise" variant="primary" @click="picking = true">Chọn mục được sửa</UiButton></div>
    </template>
    <ReviseFieldPicker :open="picking" :title="node.name || titleOf(node.kind)" :fields="startFields" :chosen="node.props.fields.map((x) => x.id)" @toggle="toggle" @close="picking = false" />
  </div>
</template>
