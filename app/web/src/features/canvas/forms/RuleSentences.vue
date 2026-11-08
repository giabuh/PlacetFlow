<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A decision table as rules in words, one line per part: Nếu [data] [compare] [value] và … thì [result] = [value]. Each edit is one setTable op built by tableFromRules. -->
<script setup>
import { computed, ref } from 'vue'
import { T, t } from '../../../core/terms.js'
import UiButton from '../../../ui/UiButton.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.js'
import { comparable, rulesOf, tableFromRules } from '../model/sentences.js'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from '../model/labels.js'
import CondEditor from './CondEditor.vue'
import FreeTextTip from './FreeTextTip.vue'
import RemoveButton from './RemoveButton.vue'
import { KIND_LABEL, TYPES, renumber } from './table-vars.js'

const props = defineProps({ table: { type: Object, required: true }, vars: { type: Array, required: true }, labelOf: { type: Function, default: null } })
const emit = defineEmits(['ops'])
const TYPE_OPTIONS = TYPES.map((k) => ({ value: k, label: KIND_LABEL[k] }))
const BLANK = { string: '', number: 0, boolean: true }
const pick = computed(() => props.vars.filter(comparable))
const fixedOut = computed(() => props.table.role === 'reasons')
const rules = computed(() => rulesOf(props.table))
// The "Còn lại" card: a first-match value table ends with the rule that has no condition.
const hasRest = computed(() => !fixedOut.value && props.table.hit === 'FIRST')
const rest = computed(() => (hasRest.value && rules.value.length && !rules.value.at(-1).when.length ? rules.value.at(-1) : null))
const main = computed(() => (rest.value ? rules.value.slice(0, -1) : rules.value))
const outs = computed(() => (fixedOut.value ? [{ name: 'reason', label: 'Lý do' }] : props.table.outputs))
const bad = ref('')
const empty = (v) => ['', '""'].includes(text(v))
// Results already typed for each output, offered as suggestions so the same spelling is reused.
const used = computed(() => Object.fromEntries(outs.value.map((o) => [o.name, [...new Set(rules.value.map((r) => r.then[o.name]).filter((v) => typeof v === 'string' && v))]])))
const restEmpty = computed(() => hasRest.value && outs.value.length > 0 && main.value.length > 0 && (rest.value ? outs.value.every((o) => empty(rest.value.then[o.name])) : true))
const sentence = (w) => w.charAt(0).toUpperCase() + w.slice(1)
// An output's label; the ones the builder writes without one read their fixed word.
const outLabel = (o) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? '')
const put = (table) => emit('ops', [{ op: 'setTable', key: table.key, path: '', value: table }])
const patch = (change) => put({ ...props.table, ...change })
const at = (list, i, change) => list.map((x, k) => (k === i ? { ...x, ...change } : x))
const text = (v) => v?.raw ?? v ?? ''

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
const free = (rule) => pick.value.find((v) => !rule.when.some((c) => c.var === v.id))
const addCond = (r) => edit(r, (x) => { const v = free(x); return { ...x, when: [...x.when, { var: v.id, op: '==', value: BLANK[v.kind] }] } })
const setCond = (r, k, next) => edit(r, (x) => ({ ...x, when: x.when.map((c, j) => (j === k ? next : c)) }))
const blanks = () => Object.fromEntries(props.table.outputs.map((o) => [o.name, '']))
// A new rule goes before "Còn lại"; in a first-match table it starts with one condition so it is not itself the catch-all.
function addRule() {
  const v = pick.value[0]
  const made = { id: 'new', when: hasRest.value && v ? [{ var: v.id, op: '==', value: BLANK[v.kind] }] : [], then: blanks() }
  save(rest.value ? [...main.value, made, rest.value] : [...rules.value, made])
}
function move(r, step) {
  const list = [...main.value]
  ;[list[r], list[r + step]] = [list[r + step], list[r]]
  save(rest.value ? [...list, rest.value] : list)
}
// Typing in the "Còn lại" card makes the last rule; emptying every output removes it.
function setRest(o, raw) {
  const then = { ...(rest.value?.then ?? blanks()), [o.name]: raw }
  const empty = Object.values(then).every((v) => ['', '""'].includes(text(v)))
  if (empty) { if (rest.value) save(main.value) } else save(rest.value ? [...main.value, { ...rest.value, then }] : [...rules.value, { id: 'new', when: [], then }])
}

function addOutput() {
  const taken = new Set(props.table.outputs.map((o) => o.name))
  let n = 1
  while (taken.has(`kq${n}`)) n++
  // The name is made up; the designer reads and edits the label.
  patch({ outputs: [...props.table.outputs, { name: `kq${n}`, type: 'string', label: `Kết quả ${props.table.outputs.length + 1}` }], rows: props.table.rows.map((r) => ({ ...r, out: [...r.out, ''] })) })
}
const dropOutput = (i) => patch({ outputs: props.table.outputs.filter((_, k) => k !== i), rows: props.table.rows.map((r) => ({ ...r, out: r.out.filter((_, k) => k !== i) })) })

// Scrolls to a rule's card and puts the cursor in its first control (the overview calls this).
function focusRule(i) {
  const isRest = rest.value && i === rules.value.length - 1
  const card = isRest ? 'i-q-rest' : `i-q${i}`
  const first = isRest ? 'i-q-rest-o0' : main.value[i]?.when.length ? `i-q${i}-c0-var` : `i-q${i}-o0`
  document.getElementById(card)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  document.getElementById(first)?.focus?.()
}
defineExpose({ focusRule })
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <section v-if="!fixedOut" class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Bảng này tính ra gì?</h3>
      <p class="text-small text-fog">Ví dụ: Cấp duyệt, Mức phụ cấp. Khối Rẽ nhánh hoặc Duyệt phía sau sẽ đọc giá trị này.</p>
      <div v-for="(o, i) in table.outputs" :key="i" class="flex min-w-0 flex-nowrap items-center gap-2">
        <input :id="`i-qo${i}-label`" maxlength="200" :aria-label="`Tên kết quả ${i + 1}`" :class="[control, 'min-w-0 flex-1']" :value="outLabel(o)" @change="patch({ outputs: at(table.outputs, i, { label: $event.target.value }) })" />
        <UiSelect :id="`i-qo${i}-type`" compact class="w-32 shrink-0" :aria-label="`Kiểu kết quả ${i + 1}`" :options="TYPE_OPTIONS" :model-value="o.type" @update:model-value="patch({ outputs: at(table.outputs, i, { type: $event }) })" />
        <RemoveButton :id="`i-qo${i}-del`" :title="`Bỏ kết quả ${i + 1}`" :aria-label="`Bỏ kết quả ${i + 1}`" @click="dropOutput(i)" />
      </div>
      <div><UiButton id="i-qo-add" :disabled="table.outputs.length >= 50" @click="addOutput">Thêm kết quả</UiButton></div>
    </section>
    <slot name="after-outputs" />
    <p v-if="!vars.length" id="i-q-novars" role="note" class="rounded-card border border-amber bg-amber-tint p-2 text-body text-amber">
      Nối khối này vào luồng trước: kéo dây từ {{ T('nguoiGui') }} nộp {{ t('hoSo') }} (hoặc Tra dữ liệu) tới khối này để chọn dữ liệu.
    </p>
    <FreeTextTip id="i-q-tip" :vars="vars" />
    <section class="flex flex-col gap-3">
      <div v-for="(rule, r) in main" :id="`i-q${r}`" :key="rule.id" class="flex min-w-0 flex-col gap-2 rounded-card border border-ash p-3">
        <div class="flex min-w-0 items-center gap-2">
          <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-tint text-small font-semibold text-blue-deep">{{ r + 1 }}</span>
          <span class="min-w-0 flex-1 text-small font-semibold">Quy tắc {{ r + 1 }}</span>
          <UiButton :id="`i-q${r}-up`" size="sm" :disabled="r === 0" :aria-label="`Chuyển quy tắc ${r + 1} lên`" @click="move(r, -1)">↑</UiButton>
          <UiButton :id="`i-q${r}-down`" size="sm" :disabled="r >= main.length - 1" :aria-label="`Chuyển quy tắc ${r + 1} xuống`" @click="move(r, 1)">↓</UiButton>
          <RemoveButton :id="`i-q${r}-del`" :title="`Bỏ quy tắc ${r + 1}`" :aria-label="`Bỏ quy tắc ${r + 1}`" @click="save(rules.filter((_, j) => j !== r))" />
        </div>
        <p v-if="!rule.when.length" class="text-small font-semibold">Mọi trường hợp</p>
        <CondEditor v-for="(c, k) in rule.when" :id="`i-q${r}-c${k}`" :key="k" inline :cond="c" :vars="vars" :pick="pick" :label-of="labelOf" @change="setCond(r, k, $event)">
          <template #before><span class="w-8 text-small font-semibold">{{ k === 0 ? 'Nếu' : 'và' }}</span></template>
          <template #after>
            <RemoveButton :id="`i-q${r}-c${k}-del`" :title="`Bỏ điều kiện ${k + 1}`" :aria-label="`Bỏ điều kiện ${k + 1} của quy tắc ${r + 1}`" @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))" />
          </template>
        </CondEditor>
        <div><UiButton :id="`i-q${r}-c-add`" :disabled="!free(rule)" @click="addCond(r)">Thêm điều kiện</UiButton></div>
        <div v-for="(o, k) in outs" :key="k" class="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <span class="w-8 shrink-0 text-small font-semibold">{{ k === 0 ? 'thì' : '' }}</span>
          <label :for="`i-q${r}-o${k}`" class="shrink-0 whitespace-nowrap text-small">{{ outLabel(o) || UNNAMED_OUTPUT }} =</label>
          <input :id="`i-q${r}-o${k}`" maxlength="2000" :list="`i-q-dl${k}`" :class="[control, 'min-w-32 flex-1 basis-32 shrink!']" :value="text(rule.then[o.name])" @change="edit(r, (x) => ({ ...x, then: { ...x.then, [o.name]: $event.target.value } }))" />
        </div>
        <p v-if="outs.length && outs.every((o) => empty(rule.then[o.name]))" :id="`i-q${r}-nores`" class="text-small text-amber">Chưa điền kết quả cho quy tắc này.</p>
      </div>
      <div v-if="hasRest" id="i-q-rest" class="flex min-w-0 flex-col gap-2 rounded-card border border-dashed border-ash bg-paper p-3">
        <p class="text-small font-semibold">Còn lại <span class="font-normal text-fog">— {{ t('hoSo') }} không khớp quy tắc nào ở trên</span></p>
        <p v-if="!outs.length" class="text-small text-fog">Thêm kết quả ở trên để đặt giá trị cho trường hợp này.</p>
        <div v-for="(o, k) in outs" :key="k" class="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <span class="w-8 shrink-0 text-small font-semibold">{{ k === 0 ? 'thì' : '' }}</span>
          <label :for="`i-q-rest-o${k}`" class="shrink-0 whitespace-nowrap text-small">{{ outLabel(o) || UNNAMED_OUTPUT }} =</label>
          <input :id="`i-q-rest-o${k}`" maxlength="2000" :list="`i-q-dl${k}`" :class="[control, 'min-w-32 flex-1 basis-32 shrink!']" :value="text(rest?.then[o.name])" @change="setRest(o, $event.target.value)" />
        </div>
        <p v-if="restEmpty" id="i-q-rest-warn" class="text-small text-amber">{{ sentence(t('hoSo')) }} không khớp quy tắc nào sẽ không có kết quả.</p>
      </div>
      <datalist v-for="(o, k) in outs" :id="`i-q-dl${k}`" :key="o.name"><option v-for="v in used[o.name]" :key="v" :value="v" /></datalist>
      <p v-if="bad" id="i-q-error" role="alert" class="text-small text-red-deep">{{ bad }}</p>
      <div><UiButton id="i-q-add" :disabled="table.rows.length >= 200 || (hasRest && !pick.length)" @click="addRule">+ Thêm quy tắc</UiButton></div>
    </section>
  </div>
</template>
