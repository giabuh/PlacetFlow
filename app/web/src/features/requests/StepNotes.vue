<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { NoteBlock, PageLayout } from '../../../../server/studio/presentation.ts'
defineProps<{ layout?: PageLayout; section: NoteBlock['section'] }>()
</script>

<template>
  <p v-for="(note,i) in layout?.notes.filter(n => n.section === section)" :key="i" class="text-body wrap-anywhere" :data-accent="note.style === 'accent' ? layout?.palette : undefined"
    :class="note.style === 'accent' ? 'rounded-input border border-blue/40 bg-blue-tint p-3 font-medium text-blue-deep' : 'text-steel'">{{ note.text }}</p>
</template>
