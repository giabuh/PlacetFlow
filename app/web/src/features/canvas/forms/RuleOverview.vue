<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A rule table to read, not to edit: its name, what it works out, and one row per rule. Clickable in the popup (a row picks that rule). -->
<script setup>
import { computed } from 'vue'
import { rulesOf } from '../model/sentences.js'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from '../model/labels.js'
import { valueOfCell } from '../model/output-values.js'

const props = defineProps({ table: { type: Object, required: true }, labelOf: { type: Function, default: null }, clickable: { type: Boolean, default: false }, nameOf: { type: Function, default: null } })
const emit = defineEmits(['pick'])
const SYMBOL = { '==': '=', '!=': '≠', '>': '>', '<': '<', '>=': '≥', '<=': '≤' }
const reasons = computed(() => props.table.role === 'reasons')
const rules = computed(() => rulesOf(props.table))
const label = (id) => (props.labelOf ? props.labelOf(id) : id)
const vars = computed(() => props.table.inputs.map((i) => i.var))
const outs = computed(() => (reasons.value ? [{ name: 'reason', label: 'Lý do' }] : props.table.outputs))
const outLabel = (o) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? UNNAMED_OUTPUT)
// The last rule of a first-match value table with no condition reads "Còn lại".
const restAt = computed(() => (!reasons.value && props.table.hit === 'FIRST' && rules.value.length && !rules.value.at(-1).when.length ? rules.value.length - 1 : -1))
const value = (v) => (typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'Đúng' : v === false ? 'Sai' : `"${v}"`)
function cell(rule, id) {
  const c = rule.when.find((x) => x.var === id)
  if (!c) return ''
  if ('raw' in c) return c.raw
  return `${SYMBOL[c.op]} ${'ref' in c ? label(c.ref) : value(typeof c.value === 'string' && props.nameOf ? props.nameOf(c.var, c.value) : c.value)}`
}
// A value-table result reads by its name (valueOf = valueNamer), never the stored code.
const result = (rule, o) => {
  const v = rule.then[o.name]
  if (typeof v === 'string') return props.nameOf ? props.nameOf(o.name, v) : v
  const d = v?.raw !== undefined ? valueOfCell(o, v.raw) : null // a data value reads by its data's label
  return d?.from === 'data' ? label(d.var) : v?.raw ?? v ?? ''
}
// With no condition column at all, one column still says "any" / "the rest".
const bare = computed(() => !vars.value.length)
</script>

<template>
  <section id="i-ov" class="flex min-w-0 flex-col gap-2">
    <h3 class="text-small font-semibold wrap-anywhere">{{ table.name }}</h3>
    <p class="text-small text-fog">{{ reasons ? 'Liệt kê lý do' : 'Tính ra một giá trị' }}</p>
    <p v-if="!rules.length" class="text-small text-fog">Chưa có quy tắc nào.</p>
    <div v-else class="overflow-x-auto">
      <table class="w-full border-collapse text-small">
        <thead>
          <tr class="text-left text-fog">
            <th class="px-2 py-1 font-medium">#</th>
            <th v-if="bare" class="px-2 py-1 font-medium">Điều kiện</th>
            <th v-for="v in vars" :key="v" class="px-2 py-1 font-medium">{{ label(v) }}</th>
            <th v-for="(o, k) in outs" :key="k" class="px-2 py-1 font-medium text-blue-deep">{{ reasons ? 'Lý do' : outLabel(o) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(rule, i) in rules" :id="`i-ov-row${i}`" :key="rule.id" class="border-t border-ash align-top"
            :class="clickable ? 'cursor-pointer hover:bg-paper' : ''" :tabindex="clickable ? 0 : undefined" :role="clickable ? 'button' : undefined"
            @click="clickable && emit('pick', i)" @keydown.enter="clickable && emit('pick', i)">
            <td class="px-2 py-1 text-fog">{{ i + 1 }}</td>
            <td v-if="bare" class="px-2 py-1"><span v-if="i === restAt" class="font-semibold">Còn lại</span><span v-else class="italic text-fog">bất kỳ</span></td>
            <template v-else-if="i === restAt"><td :colspan="vars.length" class="px-2 py-1 font-semibold">Còn lại</td></template>
            <template v-else>
              <td v-for="v in vars" :key="v" class="px-2 py-1">
                <span v-if="cell(rule, v)">{{ cell(rule, v) }}</span><span v-else class="italic text-fog">bất kỳ</span>
              </td>
            </template>
            <td v-for="(o, k) in outs" :key="k" class="px-2 py-1 text-green">{{ result(rule, o) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
