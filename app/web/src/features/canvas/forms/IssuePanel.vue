<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issue and issueTask blocks in the sidebar: the ledger line (the template is a facts row) and the IssueForm dialog, opened by openSetup. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import DocPreview from '../components/DocPreview.vue'
import { docPreviewOf } from '../model/doc-preview.ts'
import { labelsFor } from '../model/label-ctx.ts'
import { titleOf } from '../model/blocks.ts'
import { formProps, type FocusTarget } from './form-props.ts'
import IssueForm from './IssueForm.vue'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const open = ref(false)
const target = shallowRef<FocusTarget | null>(null)
let seq = 0
function openSetup(focus: FocusTarget | null = null) {
  target.value = focus ? { ...focus, _seq: ++seq } : null
  open.value = true
}
defineExpose({ openSetup })
const previewing = ref(false)
const doc = computed(() => props.graph.document ?? { template: null, ledger: null })
const ledger = computed(() => {
  if (!doc.value.ledger) return 'Không dùng'
  const labelOf = labelsFor(props.graph, props.catalog)
  return `${labelOf(doc.value.ledger.amount)} theo ${labelOf(doc.value.ledger.unit)}`
})
const preview = computed(() => docPreviewOf(props.graph, props.catalog))
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="doc.template === null" id="i-docs-template" class="text-small text-fog">Chưa chọn mẫu {{ t('vanBan') }}</p>
    <section class="flex flex-col gap-1">
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Sổ định mức</h3>
      <p id="i-docs-ledger" class="text-body text-charcoal">{{ ledger }}</p>
    </section>
    <UiButton v-if="preview.title" id="i-docs-preview" @click="previewing = true">Xem trước {{ t('vanBan') }}</UiButton>
    <UiDialog info wide :open="previewing" :title="preview.title ?? ''" @close="previewing = false"><DocPreview :preview="preview" /></UiDialog>
    <UiDialog full info :open="open" :title="node.name || titleOf(node.kind)" @close="(open = false, target = null)">
      <IssueForm v-if="open" v-bind="props" :focus-target="target" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
