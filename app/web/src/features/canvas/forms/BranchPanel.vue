<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The branch block's Tổng quan: a read-only sentence per branch, and the editor (BranchForm) dialog, opened by openSetup. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { branchWord, valueNamer } from '../model/labels.ts'
import { labelsFor, labelCtx } from '../model/label-ctx.ts'
import { sentenceOf } from '../model/sentences.ts'
import type { BranchNode, CanvasBranchRow } from '../model/types.ts'
import { formProps, type FocusTarget, type FormProps } from './form-props.ts'
import BranchForm from './BranchForm.vue'

const props = defineProps(formProps as FormProps<BranchNode>)
const emit = defineEmits(['ops'])
// Opens only through openSetup, never on selecting the block.
const open = ref(false)
const target = shallowRef<FocusTarget | null>(null)
let seq = 0
function openSetup(focus: FocusTarget | null = null) {
  target.value = focus ? { ...focus, _seq: ++seq } : null
  open.value = true
}
defineExpose({ openSetup })
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const valueOf = computed(() => valueNamer(props.graph, labelCtx(props.catalog)))
const rows = computed(() => props.node.props.rows)
const sentence = (r: CanvasBranchRow) => r.when.map((c) => sentenceOf(c, labelOf.value, valueOf.value)).join(' và ')
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="!rows.length" id="i-b-none" class="text-body text-fog">Chưa có điều kiện</p>
    <section v-for="(r, i) in rows" :key="r.id" class="flex flex-col gap-1" :aria-label="branchWord(i)">
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ branchWord(i) }}</h3>
      <p :id="`i-bs-${i}`" class="text-body">{{ sentence(r) }}</p>
      <p v-if="r.reason" class="text-small text-fog">Lý do chuyển cấp: {{ r.reason }}</p>
    </section>
    <section v-if="node.props.otherwise" class="flex flex-col gap-1">
      <h3 id="i-bs-otherwise" class="text-label font-semibold uppercase tracking-wider text-fog">Còn lại</h3>
    </section>
    <UiDialog full info :open="open" title="Điều kiện chuyển nhánh" @close="(open = false, target = null)">
      <BranchForm v-if="open" v-bind="props" :focus-target="target" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
