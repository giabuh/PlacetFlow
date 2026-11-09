<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The branch block's Thiết lập tab: a read-only sentence per branch, and a button that opens the editor (BranchForm) in a dialog. -->
<script setup>
import { computed, ref } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { branchWord } from '../model/labels.js'
import { labelsFor } from '../model/label-ctx.js'
import { sentenceOf } from '../model/sentences.js'
import { roleNamer } from '../model/managers.js'
import { formProps } from './form-props.js'
import BranchForm from './BranchForm.vue'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
// Opens only from the button, never on selecting the block.
const open = ref(false)
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const roleOf = computed(() => roleNamer(props.catalog.roles))
const rows = computed(() => props.node.props.rows)
const sentence = (r) => r.when.map((c) => sentenceOf(c, labelOf.value, roleOf.value)).join(' và ')
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="!rows.length" id="i-b-none" class="text-body text-fog">Chưa có điều kiện</p>
    <section v-for="(r, i) in rows" :key="r.id" class="flex flex-col gap-1 rounded-card border border-ash p-3" :aria-label="branchWord(i)">
      <h3 class="text-small font-semibold">{{ branchWord(i) }}</h3>
      <p :id="`i-bs-${i}`" class="text-body">{{ sentence(r) }}</p>
      <p v-if="r.reason" class="text-small text-fog">Lý do chuyển cấp: {{ r.reason }}</p>
    </section>
    <p v-if="node.props.otherwise" id="i-bs-otherwise" class="rounded-card border border-ash p-3 text-small font-semibold">Còn lại</p>
    <div><UiButton id="i-open-branch" variant="primary" @click="open = true">Sửa điều kiện</UiButton></div>
    <UiDialog full info :open="open" title="Điều kiện chuyển nhánh" @close="open = false">
      <BranchForm v-if="open" v-bind="props" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
