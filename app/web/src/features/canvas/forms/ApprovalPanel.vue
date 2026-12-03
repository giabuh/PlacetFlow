<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Approval, approvalTask and staff blocks in the sidebar: what the facts rows do not say (the staff fields, who each result value goes to) and the dialog ApprovalForm, opened by openSetup. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import FormBuilder from '../components/FormBuilder.vue'
import { titleOf } from '../model/blocks.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import { KINDS } from '../model/form-fields.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasField, StaffNode } from '../model/types.ts'
import { formProps, type FocusTarget, type FormProps } from './form-props.ts'
import ApprovalForm from './ApprovalForm.vue'
import ApprovalValues from './ApprovalValues.vue'
import { resultOutput } from './approval-result.ts'

type ApprovalValue =
  | { from: 'custom'; code: string | number; label?: string; var?: never }
  | { from: 'group'; code: string; label?: string; var?: never }
  | { from: 'choice'; code: string; field: string; label?: string; var?: never }
  | { from: 'data'; var: string; label?: string; code?: undefined }

type ApprovalOutput = { values?: ApprovalValue[] }
type ApprovalPanelNode = (ApprovalNode | ApprovalTaskNode | StaffNode) & { props: { fields: CanvasField[] } }

const props = defineProps(formProps as FormProps<ApprovalPanelNode>)
const emit = defineEmits(['ops'])
const open = ref(false)
const focusTarget = shallowRef<FocusTarget | null>(null)
const staffBuilder = ref(false)
const staffFieldTarget = shallowRef<FocusTarget | null>(null)
let seq = 0
function openSetup(target: FocusTarget | null = null) {
  if (target?.kind === 'field' && props.node.kind === 'staff') {
    staffFieldTarget.value = { ...target, _seq: ++seq }
    staffBuilder.value = true
    return
  }
  focusTarget.value = target ? { ...target, _seq: ++seq } : null
  open.value = true
}
function close() {
  open.value = false
  focusTarget.value = null
}
defineExpose({ openSetup })
const staff = computed(() => props.node.kind === 'staff')
const resultOut = computed(() => resultOutput(props.graph, props.node.props.groupFrom) as ApprovalOutput | undefined)
</script>

<template>
  <div class="flex flex-col gap-4">
    <section v-if="staff" class="flex flex-col gap-1">
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Mục người xử lý nhập</h3>
      <ul id="i-apps-fields" class="flex flex-col gap-1 text-body">
        <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }} <span class="text-small text-fog">({{ KINDS.find((k) => k.value === f.type)?.label }}{{ f.required ? ', bắt buộc' : '' }})</span></li>
      </ul>
    </section>
    <ApprovalValues v-if="resultOut?.values" id="i-apps-values" :output="resultOut" :graph="graph" :catalog="catalog" />
    <UiDialog full info :open="open" :title="node.name || titleOf(node.kind)" @close="close">
      <ApprovalForm v-if="open" v-bind="props" :focus-target="focusTarget" @ops="emit('ops', $event)" />
    </UiDialog>
    <FormBuilder v-if="staff" :open="staffBuilder" :title="`Biểu mẫu ${node.name?.trim() ? node.name : titleOf(node.kind)}`" no-file no-meaning :graph="graph" :node="node" :findings="findings" :focus-target="staffFieldTarget" @ops="emit('ops', $event)" @close="(staffBuilder = false, staffFieldTarget = null)" />
  </div>
</template>
