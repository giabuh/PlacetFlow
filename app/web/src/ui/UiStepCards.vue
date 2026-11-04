<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Giao diện V2: the steps of one request as a row of cards from 760px up, a list below. A step is the timeline's
     { id, name, state: 'done'|'current'|'next'|'maybe', by?, byName?, at?, decision? } (see UiStepper); `nodes` is the
     timeline graph's node list, used to tell the system's issuing step from a person's step. Each state differs by shape
     as well as colour: a check, a filled dot, a number in a solid ring, a number in a dashed ring. -->
<script setup>
import { computed } from 'vue'
import { stepTone } from './status.js'
import { shortDateTime } from '../format.js'

const props = defineProps({ steps: { type: Array, required: true }, nodes: { type: Array, default: () => [] } })

const DECISION = { duyet: 'Đã duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const SPOKEN = { done: 'Đã xong', current: 'Đang chờ xử lý', next: 'Sắp tới', maybe: 'Có thể có' }
const CARD = {
  good: 'border-green-tint bg-green-tint/40',
  current: 'border-blue bg-blue-tint shadow-ring',
  system: 'border-dashed border-smoke bg-paper-soft',
  wait: 'border-dashed border-smoke bg-canvas',
  bad: 'border-red-tint bg-red-tint/50',
  neutral: 'border-ash bg-canvas',
}
const MARK = {
  good: 'bg-green text-canvas',
  current: 'border-2 border-blue bg-canvas',
  system: 'border border-dashed border-steel text-steel',
  wait: 'border border-dashed border-amber text-amber',
  bad: 'bg-red text-canvas',
  neutral: 'border border-smoke text-steel',
}
const TOP = { good: 'text-green', current: 'text-blue-deep', system: 'text-steel', wait: 'text-amber', bad: 'text-red-deep', neutral: 'text-fog' }

const node = (id) => props.nodes.find((n) => n.id === id) ?? null
const cards = computed(() => {
  let ahead = 0
  return props.steps.map((step, i) => {
    const tone = stepTone(step, node(step.id))
    if (step.state !== 'done') ahead += 1
    const top = step.state === 'done'
      ? [DECISION[step.decision] ?? 'Đã xong', shortDateTime(step.at)].filter(Boolean).join(' · ')
      : step.state === 'current' ? (tone === 'system' ? 'Hệ thống đang chạy' : 'Đang chờ xử lý')
        : step.state === 'maybe' ? 'Nếu cần' : tone === 'system' ? 'Hệ thống tự chạy' : 'Sắp tới'
    const sub = step.state === 'done' ? step.byName || step.by || '' : ''
    // Steps ahead are numbered from the first one not done, so a step done twice never pushes the numbers on.
    const number = step.state === 'done' ? '' : String(props.steps.filter((s) => s.state === 'done').length + ahead)
    return { key: `${step.id}-${i}`, step, tone, top, sub, number }
  })
})
</script>

<template>
  <ol class="grid gap-2.5 md:auto-cols-fr md:grid-flow-col">
    <li v-for="c in cards" :key="c.key" class="flex min-w-0 flex-col gap-1.5 rounded-card border p-3" :class="CARD[c.tone]"
      :aria-current="c.step.state === 'current' ? 'step' : undefined">
      <div class="flex items-center justify-between gap-2" aria-hidden="true">
        <span class="grid size-5.5 shrink-0 place-items-center rounded-pill text-micro font-semibold" :class="MARK[c.tone]">
          <template v-if="c.step.state === 'done'">{{ c.tone === 'bad' ? '×' : '✓' }}</template>
          <span v-else-if="c.step.state === 'current' && c.tone === 'current'" class="size-2.5 rounded-pill bg-blue"></span>
          <template v-else>{{ c.number }}</template>
        </span>
        <span class="min-w-0 truncate text-micro font-medium" :class="TOP[c.tone]">{{ c.top }}</span>
      </div>
      <p class="font-semibold wrap-anywhere" :class="c.step.state === 'current' && 'text-blue-deep'">
        <span class="sr-only">{{ SPOKEN[c.step.state] }}: </span>{{ c.step.name }}
      </p>
      <p v-if="c.sub" class="text-small text-fog wrap-anywhere">{{ c.sub }}</p>
    </li>
  </ol>
</template>
