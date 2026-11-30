<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Giao diện V2: the steps of one request as a horizontal stepper with arrows from 768px up, and a vertical stack with
     downward arrows below. A step is { id, name, state: 'done'|'current'|'next'|'maybe', by?, byName?, at?, decision?,
     comment?, issue?: true, supplement?: true }. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { stepTone, type Tone } from './status.ts'
import { shortDateTime } from '../core/format.ts'
import UiButton from './UiButton.vue'

type StepCardItem = {
  id: string
  name: string
  state: 'done' | 'current' | 'next' | 'maybe'
  by?: string
  byName?: string
  at?: string
  decision?: 'duyet' | 'tu-choi' | 'bo-sung'
  comment?: string
  issue?: boolean
  supplement?: boolean
}

const props = defineProps({
  steps: { type: Array as PropType<StepCardItem[]>, required: true },
  taskId: { type: String as PropType<string | null>, default: null },
  busy: { type: String, default: '' },
})
const emit = defineEmits(['supplement'])

const DECISION: Record<string, string> = { duyet: 'Đã duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const SPOKEN: Record<string, string> = { done: 'Đã xong', current: 'Đang chờ xử lý', next: 'Chưa tới', maybe: 'Nếu cần' }
const CARD: Record<Tone, string> = {
  good: 'border-card-border border-b-card-edge bg-green-tint/40',
  current: 'border-blue bg-blue-tint',
  system: 'border-dashed border-smoke bg-paper',
  wait: 'border-dashed border-smoke bg-canvas',
  bad: 'border-red-tint border-b-red bg-red-tint/50',
  neutral: 'border-dashed border-smoke bg-canvas',
}
const MARK: Record<Tone, string> = {
  good: 'bg-green text-canvas',
  current: 'border-2 border-blue bg-canvas',
  system: 'border border-dashed border-steel text-steel',
  wait: 'border border-dashed border-amber text-amber',
  bad: 'bg-red text-canvas',
  neutral: 'border border-dashed border-smoke text-fog',
}
const TOP: Record<Tone, string> = { good: 'text-green', current: 'text-blue-deep', system: 'text-steel', wait: 'text-amber', bad: 'text-red-deep', neutral: 'text-fog' }

const cards = computed(() => {
  let ahead = 0
  const doneCount = props.steps.filter((s) => s.state === 'done').length
  return props.steps.map((step, i) => {
    const tone = stepTone(step)
    if (step.state !== 'done') ahead += 1
    const isSupplement = step.state === 'current' && Boolean(step.supplement || props.taskId)
    const top = step.state === 'done'
      ? [DECISION[step.decision!] ?? 'Đã xong', shortDateTime(step.at)].filter(Boolean).join(' · ')
      : step.state === 'current'
        ? (isSupplement ? 'Đang chờ bạn bổ sung' : tone === 'system' ? 'Hệ thống đang chạy' : `Đang chờ ${step.name}`)
        : step.issue ? 'Hệ thống tự cấp' : step.state === 'maybe' ? 'Nếu cần' : 'Chưa tới'
    const sub = step.state === 'done'
      ? (step.byName || step.by || (step.issue ? 'Hệ thống tự cấp' : ''))
      : step.state === 'current'
        ? ''
        : (step.issue || step.state === 'maybe') ? 'Chưa tới' : ''
    // Steps ahead are numbered from the first one not done, so a step done twice never pushes the numbers on.
    const number = step.state === 'done' ? '' : String(doneCount + ahead)
    return { key: `${step.id}-${i}`, step, tone, top, sub, isSupplement, number }
  })
})
</script>

<template>
  <ol class="flex flex-col gap-2 md:flex-row md:items-stretch">
    <li v-for="(c, idx) in cards" :key="c.key" class="flex min-w-0 flex-1 flex-col gap-2 md:flex-row md:items-stretch"
      :aria-current="c.step.state === 'current' ? 'step' : undefined">
      <div class="flex min-w-0 flex-1 flex-col justify-between gap-2 rounded-card border-2 border-b-4 p-3" :class="CARD[c.tone]">
        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2" aria-hidden="true">
            <span class="grid size-5.5 shrink-0 place-items-center rounded-pill text-micro font-semibold" :class="MARK[c.tone]">
              <template v-if="c.step.state === 'done'">{{ c.tone === 'bad' ? '×' : '✓' }}</template>
              <span v-else-if="c.step.state === 'current' && c.tone === 'current'" class="size-2.5 rounded-pill bg-blue"></span>
              <template v-else>{{ c.number }}</template>
            </span>
            <span class="min-w-0 truncate text-micro font-medium" :class="TOP[c.tone]">{{ c.top }}</span>
          </div>
          <p class="font-semibold wrap-anywhere" :class="c.step.state === 'current' ? 'text-blue-deep' : c.step.state !== 'done' ? 'text-slate' : ''">
            <span class="sr-only">{{ SPOKEN[c.step.state] }}: </span>{{ c.step.name }}
          </p>
          <p v-if="c.sub" class="text-small text-fog wrap-anywhere">{{ c.sub }}</p>
          <p v-if="c.step.state === 'done' && c.step.comment" class="text-small text-steel wrap-anywhere">{{ c.step.comment }}</p>
        </div>
        <div v-if="c.isSupplement && taskId" class="pt-1">
          <UiButton variant="primary" size="sm" :disabled="!!busy" @click="emit('supplement', taskId)">Bổ sung ngay</UiButton>
        </div>
      </div>
      <span v-if="idx < cards.length - 1" class="self-center text-small font-semibold text-silver select-none md:hidden" aria-hidden="true">↓</span>
      <span v-if="idx < cards.length - 1" class="hidden self-center px-0.5 text-body font-semibold text-silver select-none md:inline" aria-hidden="true">→</span>
    </li>
  </ol>
</template>
