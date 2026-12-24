<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Nạp / Xuất gói" (spec §5.9, §8.5). `ask(path, body)` does the call (api.ts cannot load in a test). With `entryId` it is the picker of one
     "?" chip. `inline` is for a test, as in DeployDialog. -->
<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch, type PropType } from 'vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { t } from '../../../core/terms.ts'
import { input } from '../../../ui/classes.ts'
import UiIcon from '../../../ui/UiIcon.vue'
import { readPicked, type PickedFile } from '../model/zip-read.ts'
import { choicesFor, labelOfKind, mappingOf, validKey } from '../model/import-state.ts'
import type { CanvasCatalog, CanvasGraph, CanvasUnresolved } from '../model/types.ts'
import type { ImportAnswer } from './types.ts'

type AskPostFn = (path: string, body: unknown) => Promise<unknown>

const props = defineProps({
  open: Boolean, graph: { type: Object as PropType<CanvasGraph>, required: true }, catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  ask: { type: Function as PropType<AskPostFn>, required: true }, entryId: { type: String, default: '' }, inline: Boolean,
  canEditSource: Boolean, // the draft may be edited as text
  // An import the screen already read (the start card's files), shown as if picked here.
  answer: { type: Object as PropType<ImportAnswer | null>, default: null },
})
const emit = defineEmits(['open', 'close', 'pack', 'source'])

const result = shallowRef<ImportAnswer | null>(props.answer)
const picks = reactive<Record<string, string>>({})
const badKey = reactive<Record<string, boolean>>({})
const error = ref('')
const busy = ref(false)
const exportError = ref('')
const exporting = ref(false)

const current = computed(() => (props.entryId ? { graph: props.graph, diagram: null } : result.value))
const entries = computed(() => {
  const g = current.value?.graph
  if (!g || g.viewOnly) return []
  const all = g.imports?.unresolved ?? []
  return props.entryId ? all.filter((u) => u.id === props.entryId) : all
})
const clear = () => { for (const k of Object.keys(picks)) delete picks[k]; for (const k of Object.keys(badKey)) delete badKey[k] }
// Full mode's picks belong to `result`, not to the screen's graph; one entry's pick can go stale with the graph.
watch(() => [props.entryId, props.entryId ? props.graph : null], clear)
const choices = (u: CanvasUnresolved): { value: string; label: string }[] => choicesFor(u, current.value!.graph, props.catalog)
const labelOf = (u: CanvasUnresolved) => (u.kind === 'key' ? picks[u.id] : choices(u).find((c) => c.value === picks[u.id])?.label)

const pick = (u: CanvasUnresolved, value: string) => {
  const bad = u.kind === 'key' && value !== '' && !validKey(value)
  badKey[u.id] = bad
  picks[u.id] = bad ? '' : value
}
const run = async (work: () => Promise<void>) => {
  busy.value = true
  error.value = ''
  try { await work() } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
}
const load = (files: ArrayLike<File>) => run(async () => {
  result.value = null
  clear()
  const out = await props.ask('/admin/canvas/import', { files: await readPicked(Array.from(files) as unknown as PickedFile[]) }) as ImportAnswer
  result.value = { graph: out.graph, diagram: out.diagram ?? null }
})
const fileInput = ref<HTMLInputElement | null>(null)
const picked = ref('')
const dragging = ref(false)
const named = (files: ArrayLike<{ name: string }>) => { picked.value = Array.from(files).map((f) => f.name).join(', ') }
const onFiles = (e: Event) => { const files = Array.from((e.target as HTMLInputElement).files ?? []); (e.target as HTMLInputElement).value = ''; named(files); return load(files) }
const onDrop = (e: DragEvent) => { e.preventDefault(); dragging.value = false; named(e.dataTransfer?.files ?? []); load(e.dataTransfer?.files ?? []) }
const openIt = () => run(async () => {
  let { graph, diagram } = current.value!
  const ids = new Set(entries.value.map((u) => u.id))
  const mapping = mappingOf(Object.fromEntries(Object.entries(picks).filter(([k]) => ids.has(k))))
  if (Object.keys(mapping).length) graph = (await props.ask('/admin/canvas/remap', { graph, mapping }) as { graph: CanvasGraph }).graph
  emit('open', { graph, diagram })
})
const download = async () => {
  if (exporting.value) return
  exporting.value = true
  exportError.value = ''
  try {
    const blob = await props.ask('/admin/canvas/export', { graph: props.graph }) as Blob
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${props.graph.process.key || 'quy-trinh'}.zip`
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  } catch (e) { exportError.value = (e as Error).message } finally { exporting.value = false }
}
const dialog = () => ({ open: props.open, title: props.entryId ? 'Thay giá trị' : 'Nhập và xuất', confirmLabel: 'Xong', busy: busy.value, onClose: () => emit('close'), onConfirm: () => emit('close') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <div class="flex flex-col gap-4">
      <section v-if="!entryId" class="flex flex-col gap-2">
        <h3 class="text-body font-medium">Nhập từ tệp</h3>
        <input id="imp-file" ref="fileInput" type="file" accept=".zip,.xml,.dmn" multiple tabindex="-1" aria-hidden="true" class="sr-only" @change="onFiles" />
        <div id="imp-drop" role="button" tabindex="0" aria-label="Chọn tệp để nhập"
          class="flex cursor-pointer flex-col items-center gap-2 rounded-button border border-dashed border-field p-4 text-center text-small text-fog transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-blue"
          :class="dragging ? 'border-blue bg-paper' : ''"
          @click="fileInput?.click()" @keydown.enter.prevent="fileInput?.click()" @keydown.space.prevent="fileInput?.click()"
          @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop="onDrop">
          <span class="inline-flex h-9 items-center rounded-full border border-ash bg-canvas px-3.5 text-body font-semibold text-charcoal">Chọn tệp</span>
          <span class="max-w-full break-words">{{ picked || 'Chưa chọn tệp' }}</span>
          <span>Hoặc kéo tệp .zip hoặc .bpmn20.xml và .dmn vào đây</span>
        </div>
      </section>
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>

      <section v-if="current" class="flex flex-col gap-2">
        <template v-if="current.graph.viewOnly">
          <p class="text-body">Chỉ xem được, không sửa được ở đây:</p>
          <ul class="list-disc pl-5 text-body"><li v-for="r in current.graph.viewOnly.reasons" :key="r">{{ r }}</li></ul>
        </template>
        <div v-for="u in entries" :key="u.id" class="flex flex-col gap-1 rounded-button border border-field p-2.5">
          <p class="text-body"><span class="font-medium">{{ labelOfKind(u.kind) }}</span>: {{ u.value }}</p>
          <template v-if="u.kind === 'key'">
            <input :id="`imp-pick-${u.id}`" :class="input" maxlength="20" :placeholder="`Mã ${t('quyTrinh')}`" :value="picks[u.id] ?? ''" @change="pick(u, ($event.target as HTMLInputElement).value)" />
            <p v-if="badKey[u.id]" class="text-small text-red">{{ `Mã ${t('quyTrinh')} chỉ gồm chữ thường không dấu, số và dấu gạch ngang, tối đa 20 ký tự` }}</p>
          </template>
          <p v-else-if="!choices(u).length" class="text-small text-fog">Không có lựa chọn phù hợp trong hệ thống này</p>
          <UiSelect v-else :id="`imp-pick-${u.id}`" :options="[{ value: '', label: 'Chọn…' }, ...choices(u)]" :model-value="picks[u.id] ?? ''" @update:model-value="pick(u, $event)" />
          <p v-if="picks[u.id]" :id="`imp-done-${u.id}`" class="flex items-start gap-1.5 text-small text-green"><UiIcon name="check" class="mt-0.5 size-4" /><span class="min-w-0 wrap-anywhere">{{ labelOf(u) }}</span></p>
        </div>
        <template v-if="!entryId && current.graph.dropped?.length">
          <p class="text-body">Phần bị bỏ khi đọc:</p>
          <ul class="list-disc pl-5 text-small"><li v-for="d in current.graph.dropped" :key="d">{{ d }}</li></ul>
        </template>
        <div><UiButton id="imp-open" variant="primary" :disabled="busy || (!!entryId && !Object.keys(mappingOf(picks)).length)" @click="openIt">{{ entryId ? 'Thay' : 'Mở thành bản nháp' }}</UiButton></div>
      </section>

      <section v-if="!entryId" class="flex flex-col gap-2">
        <h3 class="text-body font-medium">Xuất ra tệp</h3>
        <div class="flex flex-wrap gap-2"><UiButton id="imp-pack" @click="emit('pack')">Xuất gói ứng dụng</UiButton><UiButton id="imp-export" :disabled="exporting" @click="download">{{ `Tải gói ${t('quyTrinh')} về máy` }}</UiButton></div>
        <UiAlert v-if="exportError" tone="error">{{ exportError }}</UiAlert>
      </section>
      <UiDisclosure v-if="!entryId && canEditSource" summary="Chi tiết kỹ thuật">
        <UiButton id="imp-json" @click="emit('source')">Sửa JSON</UiButton>
      </UiDisclosure>
    </div>
  </component>
</template>
