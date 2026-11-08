<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The revise block: which start fields the sender may change. The block holds copies of them. -->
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
  <fieldset class="flex flex-col gap-1.5">
    <legend class="text-small font-medium">Mục được sửa</legend>
    <p v-if="!startFields.length" class="text-small text-fog">Khối {{ T('nguoiGui') }} nộp {{ t('hoSo') }} chưa có mục nào.</p>
    <UiButton v-if="startFields.length" id="i-rf-pick" @click="picking = true">Chọn mục được sửa</UiButton>
    <label v-for="f in startFields" :key="f.id" class="flex items-center gap-2 text-body">
      <input :id="`i-rf-${f.id}`" type="checkbox" :checked="node.props.fields.some((x) => x.id === f.id)" @change="toggle(f.id, $event.target.checked)" />
      {{ f.name?.trim() ? f.name : UNNAMED_FIELD }}
    </label>
    <ReviseFieldPicker :open="picking" :title="node.name || titleOf(node.kind)" :fields="startFields" :chosen="node.props.fields.map((x) => x.id)" @toggle="toggle" @close="picking = false" />
  </fieldset>
</template>
