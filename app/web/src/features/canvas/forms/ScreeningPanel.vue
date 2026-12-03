<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The AI screening block's Tổng quan: what the AI checks and reads as label/value rows, and the editor (ScreeningForm) dialog, opened by openSetup. -->
<script setup lang="ts">
import { computed, ref, shallowRef, type PropType } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { labelsFor } from '../model/label-ctx.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import type { StartNode } from '../model/types.ts'
import { formProps, type FocusTarget } from './form-props.ts'
import ScreeningForm from './ScreeningForm.vue'

const props = defineProps({ ...formProps, aiCriteria: { type: Array as PropType<string[]>, default: () => [] } })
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
const sc = computed(() => props.graph.screening ?? { criteria: [], normal: [], fields: [], context: [], attachment: false })
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const fieldNames = computed(() => (props.graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []).filter((f) => sc.value.fields.includes(f.id)).map((f) => (f.name?.trim() ? f.name : UNNAMED_FIELD)))
const SECTIONS = computed(() => [
  { id: 'criteria', title: 'Tiêu chí', list: sc.value.criteria, none: 'Chưa có tiêu chí' },
  { id: 'normal', title: 'Trường hợp bình thường', list: sc.value.normal },
  { id: 'fields', title: 'Mục AI được đọc', list: fieldNames.value },
  { id: 'context', title: 'Dữ liệu kèm theo', list: sc.value.context.map((id) => labelOf.value(id)) },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="aiCriteria.length && !sc.criteria.length" id="i-sc-offer" class="text-small text-violet">Trợ lý gợi ý {{ aiCriteria.length }} tiêu chí. Mở thiết lập AI để xem.</p>
    <template v-for="s in SECTIONS" :key="s.id">
      <section v-if="s.list.length || s.none" :id="`i-scs-${s.id}`" class="flex flex-col gap-1">
        <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ s.title }}</h3>
        <ul v-if="s.list.length" class="flex list-disc flex-col gap-1 pl-5 text-body"><li v-for="(x, i) in s.list" :key="i">{{ x }}</li></ul>
        <p v-else class="text-body text-fog">{{ s.none }}</p>
      </section>
    </template>
    <section class="flex flex-col gap-1">
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Đọc tệp đính kèm</h3>
      <p id="i-scs-att" class="text-body">{{ sc.attachment ? 'Có' : 'Không' }}</p>
    </section>
    <UiDialog full info :open="open" title="Sàng lọc AI" @close="(open = false, target = null)">
      <ScreeningForm v-if="open" v-bind="props" :focus-target="target" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
