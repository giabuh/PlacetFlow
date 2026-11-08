<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The issuing step: the document template, and the quota ledger it reads (shown only). -->
<script setup>
import { computed, ref } from 'vue'
import { t } from '../../../core/terms.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import DocPreview from '../components/DocPreview.vue'
import { docPreviewOf } from '../model/doc-preview.js'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { formProps } from './form-props.js'
import { MISSING_TEMPLATE } from '../model/labels.js'
import { labelsFor } from '../model/label-ctx.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const doc = computed(() => props.graph.document ?? { template: null, ledger: null })
const templateOptions = computed(() => [
  ...(doc.value.template === null ? [{ value: '', label: 'Chọn mẫu…' }] : []),
  ...(known.value ? [] : [{ value: doc.value.template, label: MISSING_TEMPLATE }]),
  ...(props.catalog.templates ?? []).map((x) => ({ value: x.code, label: x.label })),
])
const known = computed(() => doc.value.template === null || props.catalog.templates?.some((x) => x.code === doc.value.template))
const ledger = computed(() => {
  if (!doc.value.ledger) return 'Không dùng sổ định mức'
  const labelOf = labelsFor(props.graph, props.catalog)
  return `Sổ định mức: ${labelOf(doc.value.ledger.amount)} theo ${labelOf(doc.value.ledger.unit)}`
})
const open = ref(false)
const preview = computed(() => docPreviewOf(props.graph, props.catalog))
// Whole-object write: graph.document may be null on an imported graph.
const setTemplate = (template) => emit('ops', [{ op: 'setProcess', path: 'document', value: { ...doc.value, template } }])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiField id="i-doc-template" :label="`Mẫu ${t('vanBan')}`">
      <UiSelect id="i-doc-template" compact :model-value="doc.template ?? ''" :options="templateOptions" @update:model-value="setTemplate" />
    </UiField>
    <p id="i-doc-ledger" class="text-body text-charcoal">{{ ledger }}</p>
    <UiButton v-if="preview.title" id="i-doc-preview" @click="open = true">Xem trước {{ t('vanBan') }}</UiButton>
    <p v-else-if="!known" id="i-doc-nopreview" class="text-small text-fog">{{ `${MISSING_TEMPLATE}, hãy chọn mẫu khác` }}</p>
    <p v-else id="i-doc-nopreview" class="text-small text-fog">Chưa chọn mẫu {{ t('vanBan') }}</p>
    <UiDialog info wide :open="open" :title="preview.title ?? ''" @close="open = false"><DocPreview :preview="preview" /></UiDialog>
  </div>
</template>
