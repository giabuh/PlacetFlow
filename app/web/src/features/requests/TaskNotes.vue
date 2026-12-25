<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a waiting case has to say beyond its facts (inbox.ts rowNotes), the same on the home page and in Việc cần làm. -->
<script setup lang="ts">
import type { Tone } from '../../ui/status.ts'
import UiIcon from '../../ui/UiIcon.vue'
import { rowNotes, type WorkItem } from './inbox.ts'

defineProps<{ row: WorkItem }>()
const TONE: Partial<Record<Tone, string>> = { bad: 'text-red-deep', wait: 'text-amber' }
</script>

<template>
  <span v-for="note in rowNotes(row)" :id="`${note.id}-${row.id}`" :key="note.id" class="mt-1 flex items-start gap-1.5 text-small" :class="TONE[note.tone] ?? 'text-steel'">
    <UiIcon v-if="TONE[note.tone]" :name="note.tone === 'bad' ? 'circle-alert' : 'triangle-alert'" class="mt-0.5" /><span class="line-clamp-3 min-w-0 wrap-anywhere" :title="note.text">{{ note.text }}</span>
  </span>
</template>
