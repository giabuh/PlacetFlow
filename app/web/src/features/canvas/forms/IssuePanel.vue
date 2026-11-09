<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issue and issueTask blocks in the sidebar: the chosen template, the ledger line and a button that opens IssueForm in a dialog. -->
<script setup>
import { computed, ref } from 'vue'
import { t } from '../../../core/terms.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import DocPreview from '../components/DocPreview.vue'
import { docPreviewOf } from '../model/doc-preview.js'
import { MISSING_TEMPLATE } from '../model/labels.js'
import { labelsFor } from '../model/label-ctx.js'
import { titleOf } from '../model/blocks.js'
import { formProps } from './form-props.js'
import IssueForm from './IssueForm.vue'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const open = ref(false)
const previewing = ref(false)
const doc = computed(() => props.graph.document ?? { template: null, ledger: null })
const chosen = computed(() => doc.value.template === null ? null : (props.catalog.templates ?? []).find((x) => x.code === doc.value.template)?.label ?? MISSING_TEMPLATE)
const ledger = computed(() => {
  if (!doc.value.ledger) return 'Không dùng sổ định mức'
  const labelOf = labelsFor(props.graph, props.catalog)
  return `Sổ định mức: ${labelOf(doc.value.ledger.amount)} theo ${labelOf(doc.value.ledger.unit)}`
})
const preview = computed(() => docPreviewOf(props.graph, props.catalog))
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="chosen" id="i-docs-template" class="text-body">{{ `Mẫu ${t('vanBan')}: ${chosen}` }}</p>
    <p v-else id="i-docs-template" class="text-small text-fog">Chưa chọn mẫu {{ t('vanBan') }}</p>
    <p id="i-docs-ledger" class="text-body text-charcoal">{{ ledger }}</p>
    <UiButton v-if="preview.title" id="i-docs-preview" @click="previewing = true">Xem trước {{ t('vanBan') }}</UiButton>
    <div><UiButton id="i-open-issue" variant="primary" @click="open = true">Chọn mẫu {{ t('vanBan') }}</UiButton></div>
    <UiDialog info wide :open="previewing" :title="preview.title ?? ''" @close="previewing = false"><DocPreview :preview="preview" /></UiDialog>
    <UiDialog full info :open="open" :title="node.name || titleOf(node.kind)" @close="open = false">
      <IssueForm v-if="open" v-bind="props" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
