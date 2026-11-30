<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The issuing step: the document template, and the quota ledger it reads (shown only). -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import { t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import DocPreview from '../components/DocPreview.vue'
import { docPreviewOf } from '../model/doc-preview.ts'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { formProps, type FocusableEl, type FocusTarget } from './form-props.ts'
import { MISSING_TEMPLATE } from '../model/labels.ts'
import { labelsFor } from '../model/label-ctx.ts'

const props = defineProps({ ...formProps, focusTarget: { type: Object as PropType<FocusTarget | null>, default: null } })
const emit = defineEmits(['ops'])
const templateSel = ref<FocusableEl | null>(null)
const doc = computed(() => props.graph.document ?? { template: null, ledger: null })
const templateOptions = computed(() => [
  ...(doc.value.template === null ? [{ value: '', label: 'Chọn mẫu…' }] : []),
  ...(known.value ? [] : [{ value: doc.value.template as string, label: MISSING_TEMPLATE }]),
  ...(props.catalog.templates ?? []).map((x) => ({ value: x.code as string, label: x.label as string })),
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
const setTemplate = (template: string) => emit('ops', [{ op: 'setProcess', path: 'document', value: { ...doc.value, template } }])

async function applyFocus() {
  if (!props.focusTarget) return
  await nextTick()
  await nextTick()
  templateSel.value?.scrollIntoView?.({ block: 'center' })
  templateSel.value?.focus?.()
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="focusTarget?.title" id="i-doc-guide" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
      <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
      <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
    </div>
    <UiField id="i-doc-template" :label="`Mẫu ${t('vanBan')}`">
      <UiSelect ref="templateSel" id="i-doc-template" compact :autofocus="Boolean(focusTarget)" :model-value="doc.template ?? ''" :options="templateOptions" @update:model-value="setTemplate" />
    </UiField>
    <p id="i-doc-ledger" class="text-body text-charcoal">{{ ledger }}</p>
    <UiButton v-if="preview.title" id="i-doc-preview" @click="open = true">Xem trước {{ t('vanBan') }}</UiButton>
    <p v-else-if="!known" id="i-doc-nopreview" class="text-small text-fog">{{ `${MISSING_TEMPLATE}, hãy chọn mẫu khác` }}</p>
    <p v-else id="i-doc-nopreview" class="text-small text-fog">Chưa chọn mẫu {{ t('vanBan') }}</p>
    <UiDialog info wide :open="open" :title="preview.title ?? ''" @close="open = false"><DocPreview :preview="preview" /></UiDialog>
  </div>
</template>
