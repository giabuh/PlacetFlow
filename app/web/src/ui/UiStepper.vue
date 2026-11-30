<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Progress of one request through its steps: horizontal from 760px up, vertical below. A step is
     { id, name, state: 'done'|'current'|'next'|'maybe', by?, byName?, at?, decision?: 'duyet'|'tu-choi'|'bo-sung' }.
     The same step may be `done` more than once (a request sent back for more information). -->
<script setup lang="ts">
import type { PropType } from 'vue'
import UiBadge from './UiBadge.vue'
import { shortDateTime } from '../core/format.ts'

type StepperItem = {
  id: string
  name: string
  state: 'done' | 'current' | 'next' | 'maybe'
  by?: string
  byName?: string
  at?: string
  decision?: 'duyet' | 'tu-choi' | 'bo-sung'
}

defineProps({ steps: { type: Array as PropType<StepperItem[]>, required: true } })

const DECISION: Record<string, [string, string]> = { duyet: ['Đã duyệt', 'good'], 'tu-choi': ['Từ chối', 'bad'], 'bo-sung': ['Yêu cầu bổ sung', 'wait'] }
// Words for a screen reader: the dot alone does not say which state the step is in. Dots carry no number:
// a step done twice would push later numbers past the request's real step count.
const SPOKEN: Record<string, string> = { done: 'Đã xong', current: 'Đang chờ xử lý', next: 'Sắp tới', maybe: 'Có thể có' }
// Each state differs in shape, not only colour: a check, a ring around a filled dot, a solid empty ring, a dashed empty ring.
const DOT: Record<string, string> = {
  done: 'bg-green-tint text-green',
  current: 'border-2 border-blue bg-blue text-canvas',
  next: 'border-2 border-smoke bg-paper text-fog',
  maybe: 'border-2 border-dashed border-smoke bg-paper text-fog',
}

// The time is dd/mm HH:MM in Vietnam time, left out when the step has no usable timestamp.
const doneLine = (step: StepperItem) => [step.byName || step.by, shortDateTime(step.at)].filter(Boolean).join(' · ')
</script>

<template>
  <ol class="flex flex-col md:flex-row">
    <li v-for="(step, i) in steps" :key="`${step.id}-${i}`" class="flex min-w-0 gap-3 md:flex-1 md:flex-col md:gap-2"
      :aria-current="step.state === 'current' ? 'step' : undefined">
      <div class="flex flex-col items-center md:flex-row" aria-hidden="true">
        <span class="flex size-7 shrink-0 items-center justify-center rounded-pill text-small font-medium" :class="DOT[step.state]">
          <template v-if="step.state === 'done'">✓</template>
          <span v-else-if="step.state === 'current'" class="size-3 rounded-pill bg-canvas"></span>
        </span>
        <span v-if="i < steps.length - 1" class="my-1 min-h-4 w-px flex-1 md:mx-2 md:my-0 md:h-px md:min-h-0 md:w-auto"
          :class="step.state === 'done' ? 'bg-green' : 'bg-ash'"></span>
      </div>
      <div class="min-w-0 pb-4 md:pb-0 md:pr-3">
        <p class="text-body font-medium wrap-anywhere"><span class="sr-only">{{ SPOKEN[step.state] }}: </span>{{ step.name }}</p>
        <template v-if="step.state === 'done'">
          <p v-if="doneLine(step)" class="mt-0.5 text-small text-fog wrap-anywhere">{{ doneLine(step) }}</p>
          <UiBadge v-if="DECISION[step.decision as string]" :tone="DECISION[step.decision as string][1]" class="mt-1.5">{{ DECISION[step.decision as string][0] }}</UiBadge>
        </template>
        <!-- The sr-only word before the name already says the state; these lines are for the eye only. -->
        <p v-else-if="step.state === 'current'" class="mt-0.5 text-small font-medium text-blue-deep" aria-hidden="true">Đang chờ</p>
        <p v-else-if="step.state === 'maybe'" class="mt-0.5 text-small text-fog" aria-hidden="true">Nếu cần</p>
      </div>
    </li>
  </ol>
</template>
