<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One row a case, the whole row opens it: its name and two facts, where it stands and since when. One that waits for the reader says
     what they do with it. The arrow keys go from row to row. -->
<script setup lang="ts">
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordPage, RecordRow } from '../../../../../server/workspaces/types.ts'
import { date, dateTime } from '../../../core/format.ts'
import UiIcon from '../../../ui/UiIcon.vue'
import { usePage } from '../context.ts'
import { waited } from '../../requests/inbox.ts'
import { isLate, showValue } from '../view.ts'
import StepBadge from './StepBadge.vue'

const props = defineProps<{ found: RecordPage; fields: FlowField[] }>()
const emit = defineEmits<{ open: [id: string] }>()
const page = usePage()
const facts = (r: RecordRow) => props.fields.map((f) => ({ name: f.name, value: showValue(f.type, r.values[f.id]) })).filter((f) => f.value !== '—').slice(0, 2).map((f) => `${f.name}: ${f.value}`).join(' · ')
// What came back to its sender is answered, not handled.
const verb = (r: RecordRow) => (page.value.app.steps.find((s) => s.id === r.step?.id)?.kind === 'revise' ? 'Bổ sung' : 'Xử lý')
function move(event: KeyboardEvent) {
  const rows = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-case]')], at = rows.indexOf(event.target as HTMLElement)
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
  if (at < 0 || to === undefined || !rows[to]) return
  event.preventDefault()
  rows[to]!.focus()
}
</script>

<template>
  <ul class="divide-y divide-ash" @keydown="move">
    <li v-for="r in found.rows" :key="r.id">
      <button type="button" :data-case="r.id" class="flex w-full cursor-pointer items-center gap-x-4 px-4.5 py-3 text-left text-body hover:bg-row-hover focus-visible:-outline-offset-2" @click="emit('open', r.id)">
        <span class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <span class="min-w-0 flex-1" :class="page.device === 'phone' ? 'basis-full' : 'basis-60'">
            <strong class="line-clamp-2 font-semibold text-charcoal wrap-anywhere" :title="r.title">{{ r.title }}</strong>
            <span v-if="facts(r)" class="mt-0.5 line-clamp-2 text-small text-steel wrap-anywhere">{{ facts(r) }}</span>
          </span>
          <span class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <StepBadge :row="r" brief />
            <time v-if="r.since" :datetime="r.since" :title="`Ở bước này từ ${dateTime(r.since)}`" class="text-small tabular-nums" :class="isLate(r.since) ? 'font-semibold text-amber' : 'text-fog'">{{ waited(r.since) }}</time>
            <time v-else :datetime="r.endedAt ?? r.startedAt" :title="dateTime(r.endedAt ?? r.startedAt)" class="text-small text-fog tabular-nums">{{ date(r.endedAt ?? r.startedAt) }}</time>
          </span>
        </span>
        <span v-if="r.taskId" class="flex shrink-0 items-center gap-1 text-small font-semibold text-blue"><span class="max-sm:sr-only">{{ verb(r) }}</span><UiIcon name="chevron-right" /></span>
        <UiIcon v-else name="chevron-right" class="text-fog" />
      </button>
    </li>
  </ul>
</template>
