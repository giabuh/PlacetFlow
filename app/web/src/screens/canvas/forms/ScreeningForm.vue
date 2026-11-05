<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The AI screening step (graph.screening): what to check, what is normal, and what the AI may read. -->
<script setup>
import { computed } from 'vue'
import UiField from '../../../ui/UiField.vue'
import { area } from '../../../ui/classes.js'
import { lookupColumns } from './lookup-columns.js'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const sc = computed(() => props.graph.screening ?? { criteria: [], normal: [], fields: [], context: [], attachment: false })
const fields = computed(() => (props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? []).filter((f) => f.type !== 'file'))
const columns = computed(() => lookupColumns(props.graph, props.catalog))
const hasFile = computed(() => (props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? []).some((f) => f.type === 'file' && f.required))
// Whole-object write: graph.screening may be null on an imported graph.
const set = (key, value) => emit('ops', [{ op: 'setProcess', path: 'screening', value: { ...sc.value, [key]: value } }])
const lines = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean)
const toggled = (key, id, on, all) => set(key, all.map((x) => x.id).filter((x) => (x === id ? on : sc.value[key].includes(x))))
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiField id="i-sc-criteria" label="Tiêu chí" hint="Mỗi dòng một tiêu chí.">
      <textarea id="i-sc-criteria" maxlength="2000" :class="area" rows="4" :value="sc.criteria.join('\n')" @change="set('criteria', lines($event.target.value))"></textarea>
    </UiField>
    <UiField id="i-sc-normal" label="Trường hợp bình thường" hint="Mỗi dòng một trường hợp.">
      <textarea id="i-sc-normal" maxlength="2000" :class="area" rows="3" :value="sc.normal.join('\n')" @change="set('normal', lines($event.target.value))"></textarea>
    </UiField>
    <fieldset class="flex flex-col gap-1.5">
      <legend class="text-small font-medium">Mục AI được đọc</legend>
      <label v-for="f in fields" :key="f.id" class="flex items-center gap-2 text-body">
        <input :id="`i-sc-f-${f.id}`" type="checkbox" :checked="sc.fields.includes(f.id)" @change="toggled('fields', f.id, $event.target.checked, fields)" />
        {{ f.name }}
      </label>
    </fieldset>
    <fieldset v-if="columns.length" class="flex flex-col gap-1.5">
      <legend class="text-small font-medium">Dữ liệu kèm theo</legend>
      <label v-for="c in columns" :key="c.id" class="flex items-center gap-2 text-body">
        <input :id="`i-sc-c-${c.id}`" type="checkbox" :checked="sc.context.includes(c.id)" @change="toggled('context', c.id, $event.target.checked, columns)" />
        {{ c.label }}
      </label>
    </fieldset>
    <label class="flex items-center gap-2 text-body">
      <input id="i-sc-att" type="checkbox" :checked="sc.attachment" :disabled="!hasFile && !sc.attachment" @change="set('attachment', $event.target.checked)" />
      Đọc tệp đính kèm
    </label>
  </div>
</template>
