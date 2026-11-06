<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The issuing step: the document template, and the quota ledger it reads (shown only). -->
<script setup>
import { computed } from 'vue'
import { t } from '../../../core/terms.js'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.js'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const doc = computed(() => props.graph.document ?? { template: null, ledger: null })
const known = computed(() => doc.value.template === null || props.catalog.templates?.some((x) => x.code === doc.value.template))
const ledger = computed(() => (doc.value.ledger ? `Sổ định mức: ${doc.value.ledger.amount} theo ${doc.value.ledger.unit}` : 'Không dùng sổ định mức'))
// Whole-object write: graph.document may be null on an imported graph.
const setTemplate = (template) => emit('ops', [{ op: 'setProcess', path: 'document', value: { ...doc.value, template } }])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiField id="i-doc-template" :label="`Mẫu ${t('vanBan')}`">
      <select id="i-doc-template" :class="control" @change="setTemplate($event.target.value)">
        <option v-if="doc.template === null" value="" selected>Chọn mẫu…</option>
        <option v-if="!known" :value="doc.template" selected>{{ doc.template }}</option>
        <option v-for="x in catalog.templates ?? []" :key="x.code" :value="x.code" :selected="x.code === doc.template">{{ x.label }}</option>
      </select>
    </UiField>
    <p id="i-doc-ledger" class="text-body text-charcoal">{{ ledger }}</p>
  </div>
</template>
