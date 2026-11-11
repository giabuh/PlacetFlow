<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A rule table as short sentence cards for the side panel: the first `limit` rules, "Còn lại" for the fallback. -->
<script setup>
import { computed } from 'vue'
import { rulesOf, sentenceOf } from '../model/sentences.js'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from '../model/labels.js'
import { valueOfCell } from '../model/output-values.js'

const props = defineProps({ table: { type: Object, required: true }, labelOf: { type: Function, required: true }, nameOf: { type: Function, required: true }, limit: { type: Number, default: 3 } })
const reasons = computed(() => props.table.role === 'reasons')
const rules = computed(() => rulesOf(props.table))
const outs = computed(() => (reasons.value ? [{ name: 'reason', label: 'Lý do' }] : props.table.outputs))
const outLabel = (o) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? UNNAMED_OUTPUT)
const restAt = computed(() => (!reasons.value && props.table.hit === 'FIRST' && rules.value.length && !rules.value.at(-1).when.length ? rules.value.length - 1 : -1))
const show = (v) => (typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'Đúng' : v === false ? 'Sai' : v)
// A result reads by its name or its data's label, never the stored code (as RuleOverview does).
function result(rule, o) {
  const v = rule.then[o.name]
  if (typeof v === 'string') return props.nameOf(o.name, v)
  const d = v?.raw !== undefined ? valueOfCell(o, v.raw) : null
  return d?.from === 'data' ? props.labelOf(d.var) : show(v?.raw ?? v ?? '')
}
const when = (rule) => rule.when.map((c) => ('raw' in c ? `${props.labelOf(c.var)} ${c.raw}` : sentenceOf(c, props.labelOf, props.nameOf)))
</script>

<template>
  <section id="i-rules" class="flex min-w-0 flex-col gap-1.5">
    <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ rules.length }} luật</h3>
    <p v-if="!rules.length" class="text-small text-fog">Chưa có quy tắc nào.</p>
    <div v-for="(rule, i) in rules.slice(0, limit)" :id="`i-rule-${i}`" :key="rule.id" class="flex gap-2 rounded-card border border-ash bg-canvas px-2.5 py-2">
      <span class="mt-px grid size-4.5 flex-none place-items-center rounded-pill bg-paper text-label font-semibold text-steel">{{ i + 1 }}</span>
      <div class="min-w-0 flex-1 text-small text-charcoal">
        <p v-if="i === restAt" class="font-semibold text-blue-deep">Còn lại</p>
        <p v-else-if="!rule.when.length" class="font-semibold text-blue-deep">Luôn áp dụng</p>
        <p v-else class="line-clamp-2 wrap-anywhere"><b class="font-semibold text-blue-deep">Nếu</b> {{ when(rule).join(' và ') }}</p>
        <p v-for="(o, k) in outs" :key="k" class="mt-0.5 line-clamp-2 text-steel wrap-anywhere"><b class="font-semibold text-charcoal">{{ reasons ? 'Lý do' : outLabel(o) }}</b> = {{ result(rule, o) }}</p>
      </div>
    </div>
  </section>
</template>
