<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Các bước": the process as cards that read as sentences and are edited in place, beside what people will see. The same draft,
     findings and undo as the drawing: every change leaves as graph ops. -->
<script setup lang="ts">
import { computed, nextTick, provide, ref, shallowRef, type PropType } from 'vue'
import { t, T } from '../../../core/terms.ts'
import { toast } from '../../../ui/toast.ts'
import UiIcon from '../../../ui/UiIcon.vue'
import type { FocusTarget, UiCatalog } from '../forms/form-props.ts'
import type { FreePort } from '../model/insert.ts'
import { TELL_TOKEN, firstEnd } from '../model/blocks.ts'
import { cannotRemove } from '../model/ops.ts'
import { flatSteps, stepList, stepNumbers } from '../model/step-list.ts'
import { addBetweenOps, insideOf, removeStepOps, tidy } from '../model/step-ops.ts'
import { stepSentences, stillAsked } from '../model/step-view.ts'
import type { CanvasDataMap, CanvasFinding, CanvasGraph, GraphOp } from '../model/types.ts'
import StepPreview from './StepPreview.vue'
import StepResults from './StepResults.vue'
import StepRow from './StepRow.vue'
import { STEPS, type StepEditorRef } from './steps-context.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<UiCatalog>, default: (): UiCatalog => ({ roles: [], sources: [] }) },
  findings: { type: Array as PropType<CanvasFinding[]>, default: () => [] },
  dataMap: { type: Object as PropType<CanvasDataMap>, default: () => ({}) },
  userRoles: { type: Array as PropType<string[]>, default: () => [] },
  aiCriteria: { type: Array as PropType<string[]>, default: () => [] },
  opened: { type: String as PropType<string | null>, default: null }, // the step being edited
  alone: Boolean, // the dry-run stands where the preview would
  readonly: Boolean, // a phone shows the steps and changes nothing
})
const emit = defineEmits<{ ops: [GraphOp[]]; select: [string | null]; pick: [CanvasFinding]; fix: [GraphOp[]]; ack: [string]; drawing: [string] }>()
const list = computed(() => stepList(props.graph))
const adding = ref<string | null>(null)
const editor = shallowRef<StepEditorRef | null>(null)

// What belongs to no card: the name of the process, who manages it, an end nothing leads to.
const asked = computed(() => props.findings.filter((f) => stillAsked(f, props.graph)))
const rest = computed(() => { const cards = stepNumbers(list.value); return asked.value.filter((f) => f.severity === 'error' && (!f.node || !cards.has(f.node))) })
const show = (id: string) => document.getElementById(`step-${id}`)
async function openSetup(target: FocusTarget | null = null) {
  await nextTick()
  if (props.opened) show(props.opened)?.scrollIntoView?.({ block: 'start' })
  await editor.value?.openSetup(target)
}
defineExpose({ openSetup })
function add(ways: FreePort[], kind: string) {
  if (kind === TELL_TOKEN) {
    const result = firstEnd(props.graph)
    if (!result) return toast({ title: `${T('quyTrinh')} chưa có kết quả nào. Cho bước cuối chuyển tới “Được duyệt” trước.`, tone: 'bad' })
    adding.value = null
    if (props.opened !== result) emit('select', result)
    return void openSetup()
  }
  try {
    const { id, ops } = addBetweenOps(props.graph, ways, kind)
    emit('ops', tidy(props.graph, ops))
    adding.value = null
    emit('select', id)
    void openSetup()
  } catch (err) { toast({ title: (err as Error).message, tone: 'bad' }) }
}
async function remove(id: string) {
  const also = insideOf(props.graph, id)
  const why = cannotRemove(props.graph, [id, ...also])
  if (why) return toast({ title: why, tone: 'bad' })
  const order = [...flatSteps(list.value.steps), ...list.value.loose.flatMap(flatSteps)].map((s) => s.id)
  const before = order[order.indexOf(id) - 1]
  const name = stepSentences(props.graph, props.catalog).get(id)!.name
  emit('ops', tidy(props.graph, removeStepOps(props.graph, id, also)))
  emit('select', null)
  toast({ title: `Đã xóa bước “${name}”${also.length ? ` và ${also.length} bước bên trong` : ''}`, message: 'Bấm Hoàn tác để lấy lại.' })
  await nextTick()
  if (before) show(before)?.focus?.({ preventScroll: true })
}
provide(STEPS, {
  props, asked, adding, editor, add, remove,
  numbers: computed(() => stepNumbers(list.value)),
  said: computed(() => stepSentences(props.graph, props.catalog)),
  toggle: (id) => { emit('select', props.opened === id ? null : id) },
  ops: (ops) => emit('ops', tidy(props.graph, ops)),
  pick: (f) => emit('pick', f),
  fix: (ops) => emit('fix', ops),
  ack: (key) => emit('ack', key),
  drawing: (id) => emit('drawing', id),
})
</script>

<template>
  <div class="mx-auto grid w-full items-start gap-6" :class="alone ? 'max-w-4xl' : readonly ? 'max-w-wide' : 'max-w-wide md:grid-cols-5'">
    <div class="flex min-w-0 flex-col gap-6" :class="!readonly && !alone && 'md:col-span-3'">
      <ul v-if="rest.length && !readonly" class="flex flex-col items-start gap-2">
        <li v-for="(f, i) in rest" :key="i">
          <button type="button" :data-ask="f.code" class="flex cursor-pointer items-start gap-2 text-left text-body font-semibold text-amber hover:underline" @click="emit('pick', f)"><UiIcon name="triangle-alert" class="mt-1 shrink-0" />{{ f.message }}</button>
        </li>
      </ul>
      <StepRow :row="list.steps" />
      <section v-if="list.loose.length" aria-labelledby="steps-loose" class="flex flex-col gap-3">
        <h3 id="steps-loose" class="text-title font-semibold">Chưa nối vào {{ t('quyTrinh') }}</h3>
        <p class="text-body text-slate">Chưa bước nào dẫn tới các bước này. Chọn chúng ở mục “chuyển tới” của một bước khác, hoặc xóa đi.</p>
        <StepRow v-for="row in list.loose" :key="row[0]!.id" :row="row" />
      </section>
      <StepResults />
    </div>
    <StepPreview v-if="!readonly && !alone" class="md:sticky md:top-0 md:col-span-2" :graph="graph" :catalog="catalog" :data-map="dataMap" :opened="opened" />
  </div>
</template>
