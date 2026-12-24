<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The waiting cases, one row each: its name, who sent it for what and how much, how long it waits, and a third line only when there is
     something to say. A row is a link; the arrow keys go from one to the next. With `picked` a row is a tick instead. -->
<script setup lang="ts">
import { money, dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import type { Tone } from '../../ui/status.ts'
import UiIcon from '../../ui/UiIcon.vue'
import { useApplications } from './applications.ts'
import { processName, reminded, rowNote, senderName, waited, type WorkItem } from './inbox.ts'

const props = defineProps<{ rows: WorkItem[]; oneProcess?: boolean }>()
const picked = defineModel<string[] | null>('picked', { default: null })
const apps = useApplications(() => [], () => props.rows)
const titleOf = (row: WorkItem) => row.title || apps.value.get(row.processKey ?? '')?.subject || row.name
const facts = (row: WorkItem) => [...new Set([row.mode !== 'supplement' && (row.initiator || row.initiatorName) && !row.ownRequest && senderName(row), !props.oneProcess && row.process && processName(row), row.name, row.amount ? money(row.amount).replace(' ', '\u00a0') : ''])]
  .filter((x) => x && x !== titleOf(row)).join(' · ')
// A reminder is what a person said about this case; it stands beside the one thing that is out of order.
const notes = (row: WorkItem) => [row.reminder ? { tone: 'wait' as const, text: reminded(row.reminder) } : null, rowNote(row)].filter((n) => n !== null)
const TONE: Partial<Record<Tone, string>> = { bad: 'text-red-deep', wait: 'text-amber' }
const toggle = (id: string) => { picked.value = picked.value!.includes(id) ? picked.value!.filter((x) => x !== id) : [...picked.value!, id] }

function move(event: KeyboardEvent) {
  const links = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.task-open')], at = links.indexOf(event.target as HTMLElement)
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: links.length - 1 }[event.key]
  if (at < 0 || to === undefined || !links[to]) return
  event.preventDefault()
  links[to]!.focus()
}
</script>

<template>
  <ul class="divide-y divide-ash" @keydown="move">
    <li v-for="row in rows" :id="`viec-${row.id}`" :key="row.id">
      <component :is="picked ? 'label' : 'a'" :id="picked ? undefined : `open-${row.id}`" :href="picked ? undefined : routeOf('task', { id: row.id })"
        class="flex cursor-pointer items-start gap-x-4 px-4.5 py-3.5 hover:bg-row-hover focus-visible:-outline-offset-2" :class="!picked && 'task-open'">
        <input v-if="picked" :id="`chon-${row.id}`" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-blue" :checked="picked.includes(row.id)" @change="toggle(row.id)" />
        <span class="min-w-0 flex-1 wrap-anywhere">
          <strong class="line-clamp-2 font-semibold text-charcoal" :title="titleOf(row)">{{ titleOf(row) }}</strong>
          <span class="mt-0.5 block text-small text-steel">{{ facts(row) }}</span>
          <span v-for="note in notes(row)" :key="note.text" class="mt-1 flex items-start gap-1.5 text-small" :class="TONE[note.tone] ?? 'text-steel'">
            <UiIcon v-if="TONE[note.tone]" :name="note.tone === 'bad' ? 'circle-alert' : 'triangle-alert'" class="mt-0.5" /><span class="min-w-0">{{ note.text }}</span>
          </span>
          <span v-if="row.escalation" class="mt-1 block text-small text-steel">Tự động chuyển cấp: {{ row.escalation }}</span>
        </span>
        <time v-if="row.createTime" :datetime="row.createTime" :title="`Đến lúc ${dateTime(row.createTime)}`" class="shrink-0 pt-0.5 text-right text-small tabular-nums" :class="row.overdue && !row.ownRequest ? 'font-semibold text-red-deep' : 'text-fog'">
          <span v-if="row.overdue && !row.ownRequest" class="block">Quá hạn</span>{{ waited(row.createTime) }}
        </time>
      </component>
    </li>
  </ul>
</template>
