<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A decision table as rules in words: Nếu [condition] và [condition] thì [result] = [value]. Each edit is one setTable op built by tableFromRules. -->
<script setup>
import { computed, ref } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.js'
import { rulesOf, tableFromRules } from '../model/sentences.js'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from '../model/labels.js'
import CondEditor from './CondEditor.vue'
import { KIND_LABEL, TYPES, renumber } from './table-vars.js'

const props = defineProps({ table: { type: Object, required: true }, vars: { type: Array, required: true }, labelOf: { type: Function, default: null } })
const emit = defineEmits(['ops'])
const TYPE_OPTIONS = TYPES.map((k) => ({ value: k, label: KIND_LABEL[k] }))
const BLANK = { string: '', number: 0, boolean: true }
const fixedOut = computed(() => props.table.role === 'reasons')
const rules = computed(() => rulesOf(props.table))
const bad = ref('')
// An output's label; the ones the builder writes without one read their fixed word.
const outLabel = (o) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? '')
const put = (table) => emit('ops', [{ op: 'setTable', key: table.key, path: '', value: table }])
const patch = (change) => put({ ...props.table, ...change })
const at = (list, i, change) => list.map((x, k) => (k === i ? { ...x, ...change } : x))

// One rule edit. A rule naming a variable twice is refused here, in words, instead of reaching the table.
function save(next) {
  try {
    const kinds = Object.fromEntries(props.vars.map((v) => [v.id, v.kind]))
    const t = tableFromRules(props.table, next, kinds)
    bad.value = ''
    put({ ...t, rows: renumber(t.rows) })
  } catch (e) {
    bad.value = e.message
  }
}
const edit = (r, fn) => save(rules.value.map((x, k) => (k === r ? fn(x) : x)))
const free = (rule) => props.vars.find((v) => !rule.when.some((c) => c.var === v.id))
const addCond = (r) => edit(r, (x) => { const v = free(x); return { ...x, when: [...x.when, { var: v.id, op: '==', value: BLANK[v.kind] }] } })
const setCond = (r, k, next) => edit(r, (x) => ({ ...x, when: x.when.map((c, j) => (j === k ? next : c)) }))
const addRule = () => save([...rules.value, { id: `r${rules.value.length + 1}`, when: [], then: Object.fromEntries(props.table.outputs.map((o) => [o.name, ''])) }])

function addOutput() {
  const taken = new Set(props.table.outputs.map((o) => o.name))
  let n = 1
  while (taken.has(`kq${n}`)) n++
  // The name is made up; the designer reads and edits the label.
  patch({ outputs: [...props.table.outputs, { name: `kq${n}`, type: 'string', label: `Kết quả ${props.table.outputs.length + 1}` }], rows: props.table.rows.map((r) => ({ ...r, out: [...r.out, ''] })) })
}
const dropOutput = (i) => patch({ outputs: props.table.outputs.filter((_, k) => k !== i), rows: props.table.rows.map((r) => ({ ...r, out: r.out.filter((_, k) => k !== i) })) })
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <section v-if="!fixedOut" class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Kết quả tính ra</h3>
      <div v-for="(o, i) in table.outputs" :key="i" class="flex min-w-0 flex-wrap items-center gap-2">
        <input :id="`i-qo${i}-label`" maxlength="200" :aria-label="`Tên kết quả ${i + 1}`" :class="control" :value="outLabel(o)" @change="patch({ outputs: at(table.outputs, i, { label: $event.target.value }) })" />
        <UiSelect :id="`i-qo${i}-type`" compact :aria-label="`Kiểu kết quả ${i + 1}`" :options="TYPE_OPTIONS" :model-value="o.type" @update:model-value="patch({ outputs: at(table.outputs, i, { type: $event }) })" />
        <UiButton :id="`i-qo${i}-del`" variant="link-danger" :aria-label="`Bỏ kết quả ${i + 1}`" @click="dropOutput(i)">Bỏ</UiButton>
      </div>
      <div><UiButton id="i-qo-add" :disabled="table.outputs.length >= 50" @click="addOutput">Thêm kết quả</UiButton></div>
    </section>
    <section class="flex flex-col gap-3">
      <div v-for="(rule, r) in rules" :key="rule.id" class="flex min-w-0 flex-col gap-2 rounded-card border border-ash p-3">
        <p v-if="!rule.when.length" class="text-small font-semibold">Mọi trường hợp</p>
        <div v-for="(c, k) in rule.when" :key="k" class="flex min-w-0 flex-col gap-1">
          <p class="text-small font-semibold">{{ k === 0 ? 'Nếu' : 'và' }}</p>
          <CondEditor :id="`i-q${r}-c${k}`" :cond="c" :vars="vars" :label-of="labelOf" @change="setCond(r, k, $event)" />
          <div><UiButton :id="`i-q${r}-c${k}-del`" variant="link-danger" :aria-label="`Bỏ điều kiện ${k + 1} của quy tắc ${r + 1}`" @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))">Bỏ điều kiện</UiButton></div>
        </div>
        <div><UiButton :id="`i-q${r}-c-add`" :disabled="!free(rule)" @click="addCond(r)">Thêm điều kiện</UiButton></div>
        <p class="text-small font-semibold">thì</p>
        <label v-for="(o, k) in (fixedOut ? [{ name: 'reason', label: 'Lý do' }] : table.outputs)" :key="k" class="flex min-w-0 flex-col gap-1 text-small">
          {{ outLabel(o) || UNNAMED_OUTPUT }}
          <input :id="`i-q${r}-o${k}`" maxlength="2000" :class="control" :value="rule.then[o.name]?.raw ?? rule.then[o.name]" @change="edit(r, (x) => ({ ...x, then: { ...x.then, [o.name]: $event.target.value } }))" />
        </label>
        <div><UiButton :id="`i-q${r}-del`" variant="link-danger" :aria-label="`Bỏ quy tắc ${r + 1}`" @click="save(rules.filter((_, j) => j !== r))">Bỏ quy tắc</UiButton></div>
      </div>
      <p v-if="bad" id="i-q-error" role="alert" class="text-small text-red-deep">{{ bad }}</p>
      <div><UiButton id="i-q-add" :disabled="table.rows.length >= 200" @click="addRule">Thêm quy tắc</UiButton></div>
    </section>
  </div>
</template>
