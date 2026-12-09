<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The editor of step 3: what a person checks before installing a suggested process, in the order they read it. It takes
     the board's place in the detail pane, so the page does not grow. It only emits graph ops (`edit`) and `done`; publishing a
     service and keeping records for a while are set on the canvas after the install. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { CanvasCatalogRole, CanvasGraph, GraphOp } from '../canvas/model/types.ts'
import { titleOf } from '../canvas/model/blocks.ts'
import { roleChoices } from '../canvas/model/managers.ts'
import { cleanOps } from '../canvas/model/text.ts'
import { input } from '../../ui/classes.ts'
import { t, T, capitalize } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import GroupPicker from '../canvas/forms/GroupPicker.vue'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  roles: { type: Array as PropType<CanvasCatalogRole[]>, required: true },
  managerChoices: { type: Array as PropType<CanvasCatalogRole[]>, required: true },
  idPrefix: { type: String, required: true },
})
const emit = defineEmits(['edit', 'done'])
const set = (path: string, value: unknown) => emit('edit', cleanOps([{ op: 'setProcess', path: `process.${path}`, value }]))
const everyone = computed(() => props.graph.process.starters === null)
const steps = computed(() => props.graph.nodes.filter((n) => n.kind === 'approval' || n.kind === 'approvalTask'))
const choices = computed(() => roleChoices(props.roles))
const segment = (on: boolean) => (on ? 'border-blue bg-blue-tint text-blue-deep' : 'border-smoke bg-canvas text-charcoal hover:border-blue')
</script>

<template>
  <section class="flex flex-col gap-5 rounded-card border border-ash bg-canvas p-4" :aria-label="`Sửa ${t('quyTrinh')}`">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h4 class="font-semibold">Sửa {{ t('quyTrinh') }}</h4>
      <UiButton variant="primary" @click="emit('done')">Xong</UiButton>
    </div>

    <div class="grid gap-4 md:grid-cols-2">
      <UiField :id="`${idPrefix}-name`" label="Tên">
        <input :id="`${idPrefix}-name`" :class="input" maxlength="200" :value="graph.process.name" @change="set('name', ($event.target as HTMLInputElement).value)" />
      </UiField>
      <UiField :id="`${idPrefix}-dept`" :label="T('phongBan')">
        <input :id="`${idPrefix}-dept`" :class="input" maxlength="80" :value="graph.process.department" @change="set('department', ($event.target as HTMLInputElement).value)" />
      </UiField>
    </div>

    <div class="flex flex-col gap-2 border-t border-ash pt-4" role="radiogroup" :aria-labelledby="`${idPrefix}-who`">
      <p :id="`${idPrefix}-who`" class="text-small font-semibold text-charcoal">Ai được gửi</p>
      <div class="flex flex-wrap gap-2">
        <label class="inline-flex min-h-9 cursor-pointer items-center rounded-pill border px-3 py-1.5 text-small has-focus-visible:shadow-ring" :class="segment(everyone)">
          <input :id="`${idPrefix}-all`" type="radio" class="sr-only" :name="`${idPrefix}-starters`" :checked="everyone" @change="set('starters', null)" />Mọi người
        </label>
        <label class="inline-flex min-h-9 cursor-pointer items-center rounded-pill border px-3 py-1.5 text-small has-focus-visible:shadow-ring" :class="segment(!everyone)">
          <input :id="`${idPrefix}-some`" type="radio" class="sr-only" :name="`${idPrefix}-starters`" :checked="!everyone" @change="set('starters', [])" />Chỉ một số nhóm
        </label>
      </div>
      <GroupPicker v-if="!everyone" :id-prefix="`${idPrefix}-st`" legend="Nhóm được gửi" empty-warn="Chưa chọn nhóm nào: chưa ai gửi được." :choices="choices" :model-value="graph.process.starters as string[]" @change="set('starters', $event)" />
    </div>

    <div class="flex flex-col gap-4 border-t border-ash pt-4">
      <template v-for="n in steps" :key="n.id">
        <GroupPicker v-if="!n.props.groupFrom" :id-prefix="`${idPrefix}-${n.id}`" empty-warn="Chưa chọn nhóm nào." :legend="`${capitalize(t('nguoiDuyet'))} bước “${n.name || titleOf(n.kind)}”`" :choices="choices"
          :model-value="n.props.groups ?? []" @change="emit('edit', [{ op: 'setProps', id: n.id, path: 'props.groups', value: $event.length ? $event : null }] as GraphOp[])" />
        <p v-else class="text-small text-steel wrap-anywhere">Bước “{{ n.name || titleOf(n.kind) }}”: {{ t('nguoiDuyet') }} lấy theo dữ liệu, sửa trên khung vẽ sau khi cài.</p>
      </template>
    </div>

    <div class="border-t border-ash pt-4">
      <GroupPicker :id-prefix="`${idPrefix}-mgr`" legend="Nhóm quản lý" empty-warn="Chưa có nhóm quản lý nào." :choices="roleChoices(managerChoices)" :model-value="graph.process.managers" @change="set('managers', $event)" />
    </div>
  </section>
</template>
