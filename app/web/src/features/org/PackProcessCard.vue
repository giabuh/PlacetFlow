<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One suggested process in step 3 of the pack screen: tick, name, its small board, one status line, and Sửa / Vẽ lại.
     The reason, the approver text and the check details wait behind Chi tiết. Nothing here writes: the parent applies the
     edits it emits (`edit` as graph ops) and redraws (`redraw` with the description to draw from). -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { CanvasCatalog, CanvasCatalogRole, GraphOp } from '../canvas/model/types.ts'
import { titleOf } from '../canvas/model/blocks.ts'
import { roleChoices } from '../canvas/model/managers.ts'
import { textarea } from '../../ui/classes.ts'
import { t, capitalize } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import GroupPicker from '../canvas/forms/GroupPicker.vue'
import MiniCanvas from '../canvas/components/MiniCanvas.vue'
import ProcessInfoDialog from '../canvas/components/ProcessInfoDialog.vue'
import { canTick, type PackCard } from './drafts.ts'

const props = defineProps({
  card: { type: Object as PropType<PackCard>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog & { roles: CanvasCatalogRole[] }>, required: true },
  userRoles: { type: Array as PropType<string[]>, required: true },
  busy: String,
})
const emit = defineEmits(['tick', 'edit', 'redraw'])
const editing = ref(false)
const detail = ref(false)
const warned = ref(false) // Vẽ lại throws the person's edits away: say so once
const description = ref(props.card.proposal.moTaVe)

const STATUS: Record<PackCard['status'], string> = {
  queued: 'Chờ lượt', drawing: 'Đang vẽ…', waiting: 'AI đang nghỉ, sẽ vẽ tiếp…', ready: '✓ Sẵn sàng', errors: '', exists: `Đã có ${t('quyTrinh')} này`,
  failed: 'Vẽ không được', installed: '✓ Đã cài', 'install-failed': '⚠ Chưa cài được',
}
const errors = computed(() => (props.card.findings ?? []).filter((f) => f.severity === 'error'))
const status = computed(() => (props.card.status === 'errors' ? `⚠ ${errors.value.length} lỗi` : STATUS[props.card.status]))
const drawing = computed(() => ['queued', 'drawing', 'waiting'].includes(props.card.status))
const locked = computed(() => props.card.status === 'installed') // already in the system: no edit or redraw may undo that
const mine = computed(() => roleChoices(props.catalog.roles).filter((r) => props.userRoles.includes(r.ma)))
const steps = computed(() => (props.card.graph?.nodes ?? []).filter((n) => n.kind === 'approval' || n.kind === 'approvalTask'))
const redraw = () => {
  if (props.card.edited && !warned.value) { warned.value = true; return }
  warned.value = false
  editing.value = false
  emit('redraw', description.value)
}
</script>
<template>
  <article class="flex min-w-0 flex-col gap-2 rounded-card border border-ash bg-canvas p-3">
    <label class="flex min-w-0 items-start gap-2 font-semibold">
      <input type="checkbox" class="mt-1 shrink-0" :checked="card.ticked" :disabled="locked || (!canTick(card) && !card.ticked) || !!busy" :aria-label="`Chọn ${card.proposal.ten}`" @change="emit('tick', ($event.target as HTMLInputElement).checked)" />
      <span class="min-w-0 wrap-anywhere">{{ card.graph?.process.name || card.proposal.ten }}</span>
    </label>
    <MiniCanvas v-if="card.graph" :description="card.proposal.moTaVe" :drawn="{ graph: card.graph, input: card.input }" :extra-roles="catalog.roles" />
    <p class="text-small" :class="card.status === 'ready' || card.status === 'installed' ? 'text-green' : card.status === 'errors' || card.status === 'failed' || card.status === 'install-failed' ? 'text-red' : 'text-steel'" role="status">{{ status }}</p>
    <div class="flex flex-wrap items-center gap-3">
      <UiButton variant="link" :disabled="!!busy || !card.graph || locked" :aria-expanded="editing" :aria-label="`Sửa ${card.proposal.ten}`" @click="editing = !editing">Sửa</UiButton>
      <UiButton variant="link" :disabled="!!busy || drawing || locked" :aria-label="`Vẽ lại ${card.proposal.ten}`" @click="redraw">Vẽ lại</UiButton>
      <UiButton variant="link" :aria-expanded="detail" @click="detail = !detail">Chi tiết</UiButton>
    </div>
    <p v-if="warned" class="text-small text-amber" role="status">Bản bạn đã sửa sẽ mất. Bấm Vẽ lại lần nữa để vẽ lại.</p>
    <div v-if="detail" class="flex flex-col gap-1.5 rounded-input bg-paper-soft px-2.5 py-2 text-small wrap-anywhere">
      <p>{{ card.proposal.lyDo }}</p>
      <p><span class="font-medium">{{ capitalize(t('nguoiDuyet')) }}:</span> {{ card.proposal.nguoiDuyet }}</p>
      <p v-if="card.message">{{ card.message }}</p>
      <ul v-if="card.findings?.length" class="list-disc pl-5"><li v-for="f in card.findings" :key="f.code + f.message">{{ f.message }}</li></ul>
    </div>
    <div v-if="editing && card.graph && !locked" class="flex flex-col gap-3 border-t border-ash pt-3">
      <ProcessInfoDialog inline :graph="card.graph" :catalog="catalog" :manager-choices="mine" @ops="emit('edit', $event)" />
      <template v-for="n in steps" :key="n.id">
        <GroupPicker v-if="!n.props.groupFrom" :id-prefix="`pc-${n.id}`" :legend="`${n.name || titleOf(n.kind)}: nhóm`" :choices="roleChoices(catalog.roles)" :model-value="n.props.groups ?? []"
          @change="emit('edit', [{ op: 'setProps', id: n.id, path: 'props.groups', value: $event.length ? $event : null }] as GraphOp[])" />
        <p v-else class="text-small text-steel wrap-anywhere">{{ n.name || titleOf(n.kind) }}: {{ capitalize(t('nguoiDuyet')) }} theo dữ liệu, sửa trên khung vẽ.</p>
      </template>
      <UiField :id="`pc-desc-${card.proposal.ten}`" label="Mô tả để AI vẽ lại">
        <textarea :id="`pc-desc-${card.proposal.ten}`" :class="textarea" rows="4" v-model="description"></textarea>
      </UiField>
    </div>
  </article>
</template>
