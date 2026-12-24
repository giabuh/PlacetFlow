<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What people will see: the sender's form, or, while a step for somebody else is open, that person's screen. Only to look at. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { T, t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import Fields from '../../requests/Fields.vue'
import type { UiCatalog } from '../forms/form-props.ts'
import { DEVICE_KINDS, isDeviceKind, toFormFields } from '../model/form-fields.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import { labelOf, reviewerSees } from '../model/data-view.ts'
import { stepSentences } from '../model/step-view.ts'
import type { CanvasDataMap, CanvasGraph, StaffNode, StartNode } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<UiCatalog>, required: true },
  dataMap: { type: Object as PropType<CanvasDataMap>, required: true },
  opened: { type: String as PropType<string | null>, default: null },
})
const node = computed(() => props.graph.nodes.find((n) => n.id === props.opened))
const approval = computed(() => (node.value?.kind === 'approval' || node.value?.kind === 'approvalTask' ? node.value : null))
const form = computed(() => (node.value?.kind === 'staff' || node.value?.kind === 'revise' ? node.value : props.graph.nodes.find((n): n is StartNode => n.kind === 'start')!) as StartNode | StaffNode)
const title = computed(() => (approval.value ? `${T('nguoiDuyet')} sẽ thấy` : form.value.kind === 'staff' ? 'Người làm bước này sẽ thấy' : `${T('nguoiGui')} sẽ thấy`))
const fields = computed(() => form.value.props.fields.map((f) => ({ ...f, name: f.name?.trim() || UNNAMED_FIELD })))
const seen = computed(() => (approval.value ? reviewerSees(props.graph, props.dataMap, approval.value.id, props.catalog) : []))
const said = computed(() => stepSentences(props.graph, props.catalog))
const only = computed(() => (node.value ? said.value.get(node.value.id)?.only ?? '' : ''))
// Who the request passes after it was sent, with the cases a step is only for: the place where a step put in the wrong case shows.
const passes = computed(() => (form.value.kind === 'start' && !approval.value ? [...said.value.values()].filter((s) => ['approval', 'approvalTask', 'staff'].includes(s.kind)) : []))
</script>

<template>
  <section aria-labelledby="step-preview" class="flex flex-col gap-4 rounded-card border border-ash bg-canvas p-5">
    <h3 id="step-preview" class="text-title font-semibold">{{ title }}</h3>
    <p v-if="only" class="text-body font-medium">{{ only.replace(/^c/, 'C') }}.</p>
    <template v-if="approval">
      <p v-if="!seen.length" class="text-body text-slate">Chưa có mục nào.</p>
      <dl v-else class="flex flex-col gap-3">
        <div v-for="name in seen" :key="name" class="flex flex-col gap-1.5">
          <dt class="text-small font-semibold text-charcoal wrap-anywhere">{{ labelOf(graph, catalog, name) }}</dt>
          <dd class="h-3 w-3/5 rounded-pill bg-paper"><span class="sr-only">Nội dung đã điền</span></dd>
        </div>
      </dl>
      <div inert class="flex flex-wrap gap-2 border-t border-ash pt-4">
        <UiButton variant="primary">Duyệt</UiButton>
        <template v-if="approval.kind === 'approval'">
          <UiButton v-if="approval.props.decisions.includes('bo-sung')">Yêu cầu bổ sung</UiButton>
          <UiButton v-if="approval.props.decisions.includes('tu-choi')">Từ chối</UiButton>
        </template>
      </div>
    </template>
    <p v-else-if="!fields.length" class="text-body text-slate">Chưa có mục nào.</p>
    <fieldset v-else inert class="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
      <template v-for="f in fields" :key="f.id">
        <div v-if="isDeviceKind(f.type)" class="flex flex-col gap-1.5">
          <p class="text-small font-semibold">{{ f.name }}<span v-if="f.required" class="ml-0.5 text-red">*</span></p>
          <p class="rounded-input border border-dashed border-smoke px-3 py-2.5 text-small text-slate">{{ DEVICE_KINDS.find((k) => k.value === f.type)?.hint }}</p>
        </div>
        <Fields v-else :model-value="{}" :fields="toFormFields([f])" />
      </template>
    </fieldset>
    <div v-if="passes.length" class="flex flex-col gap-2 border-t border-ash pt-4">
      <h4 class="text-body font-semibold">Gửi xong, {{ t('deNghi') }} đi qua</h4>
      <ol class="flex list-decimal flex-col gap-2 pl-5 text-body">
        <li v-for="s in passes" :key="s.id" class="wrap-anywhere">{{ s.text }}<span v-if="s.only" class="block font-medium">{{ s.only.replace(/^c/, 'C') }}</span></li>
      </ol>
    </div>
  </section>
</template>
