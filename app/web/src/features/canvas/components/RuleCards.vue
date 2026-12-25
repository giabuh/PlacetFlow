<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A rule table as short sentence cards for the side panel: the first `limit` rules and how many more there are, "Còn lại" for the fallback. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { rulesOf, sentenceOf } from '../model/sentences.ts'
import { isReasons, outLabel, outputsOf, restIndex, resultOf, type RuleViewOutput } from '../model/rule-view.ts'
import type { CanvasTable, PlainRule } from '../model/types.ts'

const props = defineProps({
  table: { type: Object as PropType<CanvasTable>, required: true },
  labelOf: { type: Function as PropType<(id: string) => string>, required: true },
  nameOf: { type: Function as PropType<(varId: string, code: unknown) => string>, required: true },
  limit: { type: Number, default: 3 }
})
const reasons = computed(() => isReasons(props.table))
const rules = computed(() => rulesOf(props.table))
const outs = computed(() => outputsOf(props.table))
const restAt = computed(() => restIndex(props.table, rules.value))
// The dialog's table shows raw values; a card reads a number or true/false the way a person says it (a text output stays as typed).
const NUMBER = /^-?\d+(\.\d+)?$/
const result = (rule: PlainRule, o: RuleViewOutput) => {
  let v: string | number | boolean = resultOf(rule, o, props.labelOf, props.nameOf)
  if (typeof v === 'string' && o.type !== 'string') v = NUMBER.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v
  return typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'Đúng' : v === false ? 'Sai' : v
}
const when = (rule: PlainRule) => rule.when.map((c) => ('raw' in c ? `${props.labelOf(c.var)} ${c.raw}` : sentenceOf(c, props.labelOf, props.nameOf)))
</script>

<template>
  <section id="i-rules" class="flex min-w-0 flex-col gap-1.5">
    <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ rules.length }} quy tắc</h3>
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
    <p v-if="rules.length > limit" class="text-small text-slate">và {{ rules.length - limit }} quy tắc khác, xem trong “Sửa quy tắc”.</p>
  </section>
</template>
