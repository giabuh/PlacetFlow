<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The AI screening step (graph.screening): what to check, what is normal, and what the AI may read. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import UiField from '../../../ui/UiField.vue'
import { textarea } from '../../../ui/classes.ts'
import { availableVars } from '../model/sentences.ts'
import type { CanvasScreening, StartNode } from '../model/types.ts'
import { formProps, type FocusTarget } from './form-props.ts'
import { STALE, UNNAMED_FIELD } from '../model/labels.ts'
import { cleanOps } from '../model/text.ts'
import UiButton from '../../../ui/UiButton.vue'

const props = defineProps({ ...formProps, aiCriteria: { type: Array as PropType<string[]>, default: () => [] }, focusTarget: { type: Object as PropType<FocusTarget | null>, default: null } })
const emit = defineEmits(['ops'])
const sc = computed(() => props.graph.screening ?? { criteria: [], normal: [], fields: [], context: [], attachment: false })
const fields = computed(() => (props.graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []).filter((f) => f.type !== 'file'))
// Lookup columns that reach this block on every path, by their source; stored entries that no longer do stay listed so nothing is dropped.
const columns = computed((): { id: string; label: string; group: string; gone?: boolean }[] => {
  const here = availableVars(props.graph, props.catalog, props.dataMap, props.node.id).filter((v) => v.group.startsWith('Từ Tra dữ liệu') && !v.id.endsWith('_found'))
  const gone = sc.value.context.filter((id) => !here.some((v) => v.id === id)).map((id) => ({ id, label: STALE, group: '', gone: true }))
  return [...here, ...gone]
})
const hasFile = computed(() => (props.graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []).some((f) => f.type === 'file' && f.required))
// Whole-object write: graph.screening may be null on an imported graph.
const set = <K extends keyof CanvasScreening>(key: K, value: CanvasScreening[K]) => emit('ops', [{ op: 'setProcess', path: 'screening', value: { ...sc.value, [key]: value } }])
// The assistant only proposes: criteria are set by this button alone, and the hand-off never switches AI on.
const offer = computed(() => props.aiCriteria.length > 0 && sc.value.criteria.length === 0)
const accept = () => emit('ops', cleanOps([props.graph.screening
  ? { op: 'setProcess', path: 'screening.criteria', value: props.aiCriteria }
  : { op: 'setProcess', path: 'screening', value: { ...sc.value, criteria: props.aiCriteria } }]))
const lines = (text: string) => text.split('\n').map((s) => s.trim()).filter(Boolean)
const toggled = (key: 'fields' | 'context', id: string, on: boolean, all: { id: string }[]) => set(key, all.map((x) => x.id).filter((x) => (x === id ? on : sc.value[key].includes(x))))

const fieldRefs = new Map<string, HTMLInputElement>()
const ctxRefs = new Map<string, HTMLInputElement>()
const fieldsBox = ref<HTMLElement | null>(null)
const ctxBox = ref<HTMLElement | null>(null)
const bindRef = (map: Map<string, HTMLInputElement>, key: string, el: unknown) => { if (el) map.set(key, el as HTMLInputElement); else map.delete(key) }
const focusFields = computed(() => Boolean(props.focusTarget?.fieldId))
const focusCtx = computed(() => Boolean(props.focusTarget?.varName))

async function applyFocus() {
  const target = props.focusTarget
  if (!target) return
  await nextTick()
  await nextTick()
  if (target.varName) {
    ctxBox.value?.scrollIntoView?.({ block: 'center' })
    const el = ctxRefs.get(target.varName) ?? ctxRefs.values().next().value
    el?.focus?.()
    return
  }
  if (target.fieldId) {
    fieldsBox.value?.scrollIntoView?.({ block: 'center' })
    const el = fieldRefs.get(target.fieldId) ?? fieldRefs.values().next().value
    el?.focus?.()
  }
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="focusTarget?.title" id="i-sc-guide" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
      <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
      <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
    </div>
    <section v-if="offer" class="flex flex-col gap-3 rounded-card border border-violet p-3" aria-label="Trợ lý gợi ý">
      <h3 class="text-body font-semibold text-violet">Trợ lý gợi ý các tiêu chí này. AI vẫn đang tắt.</h3>
      <div class="flex flex-col items-start gap-3">
        <ul class="flex list-disc flex-col gap-1 pl-5 text-body">
          <li v-for="(line, i) in aiCriteria" :key="i">{{ line }}</li>
        </ul>
        <UiButton id="i-sc-accept" @click="accept">Bật AI với {{ aiCriteria.length }} tiêu chí gợi ý</UiButton>
      </div>
    </section>
    <UiField id="i-sc-criteria" label="Tiêu chí" hint="Mỗi dòng một tiêu chí.">
      <textarea id="i-sc-criteria" maxlength="2000" :class="textarea" rows="4" :value="sc.criteria.join('\n')" @change="set('criteria', lines(($event.target as HTMLTextAreaElement).value))"></textarea>
    </UiField>
    <UiField id="i-sc-normal" label="Trường hợp bình thường" hint="Mỗi dòng một trường hợp.">
      <textarea id="i-sc-normal" maxlength="2000" :class="textarea" rows="3" :value="sc.normal.join('\n')" @change="set('normal', lines(($event.target as HTMLTextAreaElement).value))"></textarea>
    </UiField>
    <fieldset ref="fieldsBox" class="flex flex-col gap-1.5" :class="focusFields && 'rounded-card border border-blue bg-blue-tint/35 p-3'">
      <legend class="text-small font-medium">Mục AI được đọc</legend>
      <label v-for="(f, i) in fields" :key="f.id" class="flex items-center gap-2 text-body">
        <input :ref="(el) => bindRef(fieldRefs, f.id, el)" :id="`i-sc-f-${f.id}`" :data-autofocus="focusFields && (focusTarget?.fieldId === f.id || i === 0) ? '' : undefined" type="checkbox" :checked="sc.fields.includes(f.id)" @change="toggled('fields', f.id, ($event.target as HTMLInputElement).checked, fields)" />
        {{ f.name?.trim() ? f.name : UNNAMED_FIELD }}
      </label>
    </fieldset>
    <fieldset v-if="columns.length" ref="ctxBox" class="flex flex-col gap-1.5" :class="focusCtx && 'rounded-card border border-blue bg-blue-tint/35 p-3'">
      <legend class="text-small font-medium">Dữ liệu kèm theo</legend>
      <label v-for="(c, i) in columns" :key="c.id" class="flex items-center gap-2 text-body">
        <input :ref="(el) => bindRef(ctxRefs, c.id, el)" :id="`i-sc-c-${c.id}`" :data-autofocus="focusCtx && (focusTarget?.varName === c.id || i === 0) ? '' : undefined" type="checkbox" :checked="sc.context.includes(c.id)" @change="toggled('context', c.id, ($event.target as HTMLInputElement).checked, columns)" />
        {{ c.gone ? c.label : `${c.group.replace('Từ Tra dữ liệu: ', '')} · ${c.label}` }}
      </label>
    </fieldset>
    <label class="flex items-center gap-2 text-body">
      <input id="i-sc-att" type="checkbox" :checked="sc.attachment" :disabled="!hasFile && !sc.attachment" @change="set('attachment', ($event.target as HTMLInputElement).checked)" />
      Đọc tệp đính kèm
    </label>
  </div>
</template>
