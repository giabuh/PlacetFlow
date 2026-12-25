<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The steps of one request, one under the other on a line: who, when, what they said, and what is still ahead. A step is { id, name,
     state: 'done'|'current'|'next'|'maybe', byName?, at?, decision?, comment?, exception? (why it was approved although a rule failed), issue?: true, supplement?: true }. mine: the open step
     waits for the reader. holder: who has the open step otherwise. who and when: of a step still ahead, who will be asked. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { stepTone, type Tone } from './status.ts'
import { holderText, type Holder } from '../../../server/requests/holder.ts'
import { shortDateTime } from '../core/format.ts'
import { capitalize } from '../core/terms.ts'
import UiIcon from './UiIcon.vue'

type StepCardItem = {
  id: string
  name: string
  state: 'done' | 'current' | 'next' | 'maybe'
  byName?: string
  at?: string
  decision?: 'duyet' | 'tu-choi' | 'bo-sung'
  comment?: string
  exception?: string
  issue?: boolean
  supplement?: boolean
  who?: string
  when?: string
}

const props = defineProps({ steps: { type: Array as PropType<StepCardItem[]>, required: true }, mine: Boolean, holder: { type: Object as PropType<Holder | null>, default: null } })

const DECISION: Record<string, string> = { duyet: 'Đã duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const MARK: Record<Tone, string> = {
  good: 'border-green bg-green text-canvas',
  current: 'border-blue bg-canvas',
  system: 'border-dashed border-field bg-canvas',
  wait: 'border-amber bg-amber-tint text-amber',
  bad: 'border-red bg-red text-canvas',
  neutral: 'border-dashed border-field bg-canvas',
}
const TEXT: Partial<Record<Tone, string>> = { good: 'text-green', wait: 'text-amber', bad: 'text-red-deep', current: 'text-blue-deep' }

// A step that is called by the group that does it says the group once.
const others = ({ name, who }: StepCardItem) => (who && name.toLocaleLowerCase('vi').includes(who.toLocaleLowerCase('vi')) ? undefined : who)
const rows = computed(() => props.steps.map((step, i) => {
  const tone = step.state === 'maybe' ? 'neutral' : stepTone(step)
  const said = step.state === 'done' ? step.supplement ? step.byName ? `${step.byName} đã bổ sung` : 'Đã bổ sung' : DECISION[step.decision!] ?? 'Đã xong'
    : step.state === 'current' ? (step.supplement ? (props.mine ? 'Đang chờ bạn bổ sung' : 'Đang chờ bổ sung') : props.mine ? 'Đang chờ bạn' : step.issue ? 'Hệ thống đang làm' : props.holder ? holderText(props.holder) : 'Đang ở bước này')
      : step.state === 'maybe' ? capitalize([others(step), step.when ?? 'chỉ khi cần'].filter(Boolean).join(', ')) : step.issue ? 'Hệ thống tự cấp khi được duyệt' : ['Chưa tới', [others(step), step.when].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
  return { key: `${step.id}-${i}`, step, tone, said, who: step.state === 'done' ? [!step.supplement && step.byName, shortDateTime(step.at)].filter(Boolean).join(' · ') : '', ahead: step.state === 'next' || step.state === 'maybe' }
}))
</script>

<template>
  <ol class="flex flex-col">
    <li v-for="(r, i) in rows" :key="r.key" class="flex gap-3" :aria-current="r.step.state === 'current' ? 'step' : undefined">
      <div class="flex shrink-0 flex-col items-center" aria-hidden="true">
        <span class="grid size-6 place-items-center rounded-pill border" :class="MARK[r.tone]">
          <UiIcon v-if="r.step.state === 'done'" :name="r.tone === 'bad' ? 'x' : r.tone === 'wait' ? 'undo-2' : 'check'" class="size-3.5" />
          <span v-else-if="r.step.state === 'current'" class="size-2.5 rounded-pill bg-blue"></span>
        </span>
        <span v-if="i < rows.length - 1" class="min-h-4 w-px flex-1 bg-smoke"></span>
      </div>
      <div class="min-w-0 flex-1 pb-5 wrap-anywhere">
        <p class="font-semibold" :class="r.ahead ? 'text-steel' : 'text-charcoal'">{{ r.step.name }}</p>
        <p class="text-small text-fog"><span :class="!r.ahead && ['font-semibold', TEXT[r.tone]]">{{ r.said }}</span><template v-if="r.who"> · {{ r.who }}</template></p>
        <p v-if="r.step.state === 'done' && r.step.comment" class="mt-1 text-body text-charcoal">“{{ r.step.comment }}”</p>
        <p v-if="r.step.state === 'done' && r.step.exception" class="mt-1 text-body text-charcoal">Vẫn duyệt vì: “{{ r.step.exception }}”</p>
      </div>
    </li>
  </ol>
</template>
