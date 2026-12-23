<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The detail pane of step 3: one suggested process to review. Its name, the AI's reason and approver, what the check found,
     Sửa / Vẽ lại, then its small board, or the editor in the board's place. Ticking belongs to the list beside it. Nothing here writes: the parent applies the
     edits it emits (`edit` as graph ops) and redraws (`redraw` with the description to draw from). -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { CanvasCatalog, CanvasCatalogRole } from '../canvas/model/types.ts'
import { roleChoices } from '../canvas/model/managers.ts'
import { textarea } from '../../ui/classes.ts'
import { config, t, capitalize } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import MiniCanvas from '../canvas/components/MiniCanvas.vue'
import PackProcessEditor from './PackProcessEditor.vue'
import type { PackCard } from './drafts.ts'

const props = defineProps({
  card: { type: Object as PropType<PackCard>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog & { roles: CanvasCatalogRole[] }>, required: true },
  userRoles: { type: Array as PropType<string[]>, required: true },
  busy: String,
  index: { type: Number, default: 0 }, // keeps the textarea id valid whatever the process is called
})
const emit = defineEmits(['edit', 'redraw'])
const editing = ref(false)
const warned = ref(false) // Vẽ lại throws the person's edits away: say so once
const description = ref(props.card.proposal.moTaVe)

const WAITING: Partial<Record<PackCard['status'], string>> = { queued: 'Chờ lượt', drawing: 'Đang vẽ…', waiting: 'AI đang nghỉ, sẽ vẽ tiếp…' }
const errors = computed(() => (props.card.findings ?? []).filter((f) => f.severity === 'error'))
const warnings = computed(() => (props.card.findings ?? []).filter((f) => f.severity !== 'error'))
const drawing = computed(() => ['queued', 'drawing', 'waiting'].includes(props.card.status))
const locked = computed(() => props.card.status === 'installed') // already in the system: no edit or redraw may undo that
const mine = computed(() => roleChoices(props.catalog.roles).filter((r) => props.userRoles.includes(r.ma)))
const redraw = () => {
  if (props.card.edited && !warned.value) { warned.value = true; return }
  warned.value = false
  editing.value = false
  emit('redraw', description.value)
}
</script>
<template>
  <article class="flex min-w-0 flex-col gap-3 rounded-card border border-ash bg-canvas p-4">
    <header class="flex flex-col gap-1.5 wrap-anywhere">
      <h3 class="text-lead font-semibold">{{ card.graph?.process.name || card.proposal.ten }}</h3>
      <p>{{ card.proposal.lyDo }}</p>
      <p class="text-small text-steel"><span class="font-medium">{{ capitalize(t('nguoiDuyet')) }}:</span> {{ card.proposal.nguoiDuyet }}</p>
      <p v-if="card.message && card.status !== 'failed' && card.status !== 'install-failed'" class="text-small text-steel">{{ card.message }}</p>
    </header>

    <UiAlert v-if="card.status === 'errors'" tone="error">
      <p class="font-semibold">{{ errors.length }} lỗi cần sửa trước khi cài:</p>
      <ul class="mt-1 list-disc pl-5 wrap-anywhere"><li v-for="f in errors" :key="f.code + f.message">{{ f.message }}</li></ul>
      <p class="mt-1">Bấm Sửa để chỉnh, ví dụ chọn nhóm cho bước duyệt.</p>
    </UiAlert>
    <UiAlert v-else-if="card.status === 'failed'" tone="error">
      <p class="wrap-anywhere">{{ card.message }}</p>
      <p class="mt-1">Bấm Vẽ lại để AI vẽ lần nữa.</p>
    </UiAlert>
    <UiAlert v-else-if="card.status === 'install-failed'" tone="error">
      <p class="wrap-anywhere">Chưa cài được<template v-if="card.message">: {{ card.message }}</template></p>
    </UiAlert>
    <p v-else-if="card.status === 'exists'" class="text-small text-steel">Đã có {{ t('quyTrinh') }} này trong hệ thống, nên không cài thêm.</p>
    <p v-else-if="card.status === 'ready'" class="flex items-start gap-1.5 font-medium text-green" role="status"><UiIcon name="check" class="mt-0.5" /><span>Sẵn sàng để cài</span></p>
    <p v-else-if="card.status === 'installed'" class="flex items-start gap-1.5 font-medium text-green" role="status"><UiIcon name="check" class="mt-0.5" /><span>Đã cài</span></p>
    <UiAlert v-if="warnings.length" tone="wait">
      <ul class="list-disc pl-5 wrap-anywhere"><li v-for="f in warnings" :key="f.code + f.message">{{ f.message }}</li></ul>
    </UiAlert>

    <div class="flex flex-wrap items-center gap-2">
      <UiButton :variant="editing ? 'primary' : 'secondary'" :disabled="!!busy || !card.graph || locked" :aria-expanded="editing" :aria-label="`Sửa ${card.proposal.ten}`" @click="editing = !editing">{{ editing ? 'Xem bản vẽ' : 'Sửa' }}</UiButton>
      <UiButton v-if="config.ai" variant="secondary" :disabled="!!busy || drawing || locked" :aria-label="`Vẽ lại ${card.proposal.ten}`" @click="redraw">Vẽ lại</UiButton>
      <UiDisclosure v-if="config.ai" summary="Mô tả AI dùng khi vẽ lại" class="min-w-0 basis-full">
        <UiField class="mt-2" :id="`pc-desc-${index}`" label="Mô tả để AI vẽ lại">
          <textarea :id="`pc-desc-${index}`" :class="textarea" rows="3" v-model="description"></textarea>
        </UiField>
      </UiDisclosure>
    </div>
    <p v-if="warned" class="text-small text-amber" role="status">Bản bạn đã sửa sẽ mất. Bấm Vẽ lại lần nữa để vẽ lại.</p>

    <PackProcessEditor v-if="editing && card.graph && !locked" :graph="card.graph" :roles="catalog.roles" :manager-choices="mine" :id-prefix="`pc-${index}`"
      @edit="emit('edit', $event)" @done="editing = false" />
    <MiniCanvas v-else-if="card.graph" :description="card.proposal.moTaVe" :drawn="{ graph: card.graph, input: card.input }" :extra-roles="catalog.roles" />
    <div v-else-if="drawing" class="grid h-mini-board place-items-center rounded-card border border-ash bg-paper text-steel" role="status">{{ WAITING[card.status] }}</div>
  </article>
</template>
