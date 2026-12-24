<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The first step: who may send, and what they fill in. The form itself is built in its own large dialog. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiSegment from '../../../ui/UiSegment.vue'
import FormBuilder from '../components/FormBuilder.vue'
import { KINDS, withReturnForms } from '../model/form-fields.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import { roleChoices } from '../model/managers.ts'
import type { StartNode } from '../model/types.ts'
import { formProps, type FocusTarget, type FormProps } from './form-props.ts'
import GroupPicker from './GroupPicker.vue'

const props = defineProps(formProps as FormProps<StartNode>)
const emit = defineEmits(['ops'])
const starters = computed(() => props.graph.process.starters)
const open = computed(() => !!props.graph.process.congKhai) // residents send without an account; who else may is in the process settings
const setStarters = (value: string[] | null) => emit('ops', [{ op: 'setProcess', path: 'process.starters', value }])
const builder = ref(false)
const target = shallowRef<FocusTarget | null>(null)
let seq = 0
function openSetup(focus: FocusTarget | null = null) {
  target.value = focus ? { ...focus, _seq: ++seq } : null
  builder.value = true
}
defineExpose({ openSetup })
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="open" class="text-small text-slate">Người dân gửi được mà không cần tài khoản.</p>
    <div v-else class="flex flex-col gap-2">
      <p class="text-small font-medium">Ai được gửi</p>
      <UiSegment id="i-send" class="self-start" label="Ai được gửi" :items="[{ id: 'all', label: 'Mọi người' }, { id: 'some', label: 'Chọn nhóm' }]"
        :model-value="starters === null ? 'all' : 'some'" @update:model-value="($event === 'all') !== (starters === null) && setStarters($event === 'all' ? null : [])" />
      <GroupPicker v-if="starters !== null" id-prefix="i-st" legend="Nhóm được gửi" :choices="roleChoices(catalog.roles)" :model-value="starters" @change="setStarters($event)" />
    </div>
    <div class="flex flex-col gap-2">
      <p class="text-small font-medium">{{ `Biểu mẫu ${t('nguoiGui')}` }}</p>
      <ul class="flex flex-col gap-1 text-body">
        <li v-for="f in node.props.fields" :key="f.id" class="wrap-anywhere">
          {{ f.name?.trim() ? f.name : UNNAMED_FIELD }} <span class="text-small text-fog">({{ KINDS.find((k) => k.value === f.type)?.label }}{{ f.required ? ', bắt buộc' : '' }})</span>
        </li>
      </ul>
      <UiButton id="i-open-builder" icon="pencil" class="self-start" @click="openSetup()">Sửa biểu mẫu</UiButton>
    </div>
    <FormBuilder :open="builder" :graph="graph" :node="node" :findings="findings" :focus-target="target" @ops="emit('ops', withReturnForms(graph, $event))" @close="(builder = false, target = null)" />
  </div>
</template>
