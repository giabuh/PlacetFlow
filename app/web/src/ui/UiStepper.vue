<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Progress of one request through its steps: horizontal from 760px up, vertical below. A step is
     { id, name, state: 'done'|'current'|'next'|'maybe', by?, byName?, at?, decision?: 'duyet'|'tu-choi'|'bo-sung' }.
     The same step may be `done` more than once (a request sent back for more information). -->
<script setup>
import UiBadge from './UiBadge.vue'

defineProps({ steps: { type: Array, required: true } })

const DECISION = { duyet: ['Đã duyệt', 'good'], 'tu-choi': ['Từ chối', 'bad'], 'bo-sung': ['Yêu cầu bổ sung', 'wait'] }
// Words for a screen reader: the dot alone ("✓", a number) does not say which state the step is in.
const SPOKEN = { done: 'Đã xong', current: 'Đang chờ xử lý', next: 'Sắp tới', maybe: 'Có thể có' }
const DOT = {
  done: 'bg-green-tint text-green',
  current: 'bg-blue text-canvas',
  next: 'border border-ash text-fog',
  maybe: 'border border-dashed border-smoke text-fog',
}

const FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
// dd/mm HH:MM in Vietnam time; '' when the step has no usable timestamp.
function when(at) {
  const date = new Date(at)
  if (!at || Number.isNaN(date.getTime())) return ''
  const part = Object.fromEntries(FORMAT.formatToParts(date).map((p) => [p.type, p.value]))
  return `${part.day}/${part.month} ${part.hour}:${part.minute}`
}
const doneLine = (step) => [step.byName ?? step.by, when(step.at)].filter(Boolean).join(' · ')
</script>

<template>
  <ol class="flex flex-col md:flex-row">
    <li v-for="(step, i) in steps" :key="`${step.id}-${i}`" class="flex min-w-0 gap-3 md:flex-1 md:flex-col md:gap-2"
      :aria-current="step.state === 'current' ? 'step' : undefined">
      <div class="flex flex-col items-center md:flex-row" aria-hidden="true">
        <span class="flex size-7 shrink-0 items-center justify-center rounded-pill text-small font-medium" :class="DOT[step.state]">
          {{ step.state === 'done' ? '✓' : i + 1 }}
        </span>
        <span v-if="i < steps.length - 1" class="my-1 min-h-4 w-px flex-1 md:mx-2 md:my-0 md:h-px md:min-h-0 md:w-auto"
          :class="step.state === 'done' ? 'bg-green' : 'bg-ash'"></span>
      </div>
      <div class="min-w-0 pb-4 md:pb-0 md:pr-3">
        <p class="text-body font-medium wrap-anywhere"><span class="sr-only">{{ SPOKEN[step.state] }}: </span>{{ step.name }}</p>
        <template v-if="step.state === 'done'">
          <p v-if="doneLine(step)" class="mt-0.5 text-small text-fog wrap-anywhere">{{ doneLine(step) }}</p>
          <UiBadge v-if="DECISION[step.decision]" :tone="DECISION[step.decision][1]" class="mt-1.5">{{ DECISION[step.decision][0] }}</UiBadge>
        </template>
        <p v-else-if="step.state === 'current'" class="mt-0.5 text-small font-medium text-blue-deep">Đang chờ</p>
        <p v-else-if="step.state === 'maybe'" class="mt-0.5 text-small text-fog">Nếu cần</p>
      </div>
    </li>
  </ol>
</template>
