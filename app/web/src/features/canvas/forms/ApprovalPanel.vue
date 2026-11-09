<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Approval, approvalTask and staff blocks in the sidebar: a read-only summary and a button that opens ApprovalForm in a dialog. -->
<script setup>
import { computed, ref } from 'vue'
import { t } from '../../../core/terms.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { roleNamer } from '../model/managers.js'
import { labelsFor } from '../model/label-ctx.js'
import { titleOf } from '../model/blocks.js'
import { approvalSentence } from '../model/summary.js'
import { UNNAMED_FIELD } from '../model/labels.js'
import { KINDS } from '../model/form-fields.js'
import { formProps } from './form-props.js'
import ApprovalForm from './ApprovalForm.vue'
import ApprovalValues from './ApprovalValues.vue'
import { resultOutput } from './approval-result.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const open = ref(false)
const staff = computed(() => props.node.kind === 'staff')
const sentence = computed(() => approvalSentence(props.node, props.graph, props.catalog))
const resultOut = computed(() => resultOutput(props.graph, props.node.props.groupFrom))
const who = computed(() => {
  const { groupFrom, groups } = props.node.props
  if (groupFrom) return `Theo ${labelsFor(props.graph, props.catalog)(groupFrom)}`
  return (groups ?? []).map(roleNamer(props.catalog.roles)).join(', ')
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <template v-if="staff">
      <p id="i-apps-who" class="text-body">{{ who ? `Người xử lý: ${who}` : 'Chưa chọn ai xử lý' }}</p>
      <ul class="flex flex-col gap-1 text-body">
        <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }} <span class="text-small text-fog">({{ KINDS.find((k) => k.value === f.type)?.label }}{{ f.required ? ', bắt buộc' : '' }})</span></li>
      </ul>
    </template>
    <p v-else id="i-apps-sentence" class="rounded-card bg-canvas p-3 text-body">{{ sentence }}</p>
    <ApprovalValues v-if="resultOut?.values" id="i-apps-values" :output="resultOut" :graph="graph" :catalog="catalog" />
    <div><UiButton id="i-open-approval" variant="primary" @click="open = true">{{ staff ? 'Sửa người xử lý' : `Sửa ${t('nguoiDuyet')}` }}</UiButton></div>
    <UiDialog full info :open="open" :title="node.name || titleOf(node.kind)" @close="open = false">
      <ApprovalForm v-if="open" v-bind="props" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
