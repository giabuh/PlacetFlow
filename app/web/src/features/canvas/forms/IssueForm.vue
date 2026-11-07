<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The issuing step: the document template, and the quota ledger it reads (shown only). -->
<script setup>
import { computed } from 'vue'
import { t } from '../../../core/terms.js'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const doc = computed(() => props.graph.document ?? { template: null, ledger: null })
const templateOptions = computed(() => [
  ...(doc.value.template === null ? [{ value: '', label: 'Chọn mẫu…' }] : []),
  ...(known.value ? [] : [{ value: doc.value.template, label: doc.value.template }]),
  ...(props.catalog.templates ?? []).map((x) => ({ value: x.code, label: x.label })),
])
const known = computed(() => doc.value.template === null || props.catalog.templates?.some((x) => x.code === doc.value.template))
const ledger = computed(() => (doc.value.ledger ? `Sổ định mức: ${doc.value.ledger.amount} theo ${doc.value.ledger.unit}` : 'Không dùng sổ định mức'))
// Whole-object write: graph.document may be null on an imported graph.
const setTemplate = (template) => emit('ops', [{ op: 'setProcess', path: 'document', value: { ...doc.value, template } }])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiField id="i-doc-template" :label="`Mẫu ${t('vanBan')}`">
      <UiSelect id="i-doc-template" compact :model-value="doc.template ?? ''" :options="templateOptions" @update:model-value="setTemplate" />
    </UiField>
    <p id="i-doc-ledger" class="text-body text-charcoal">{{ ledger }}</p>
  </div>
</template>
