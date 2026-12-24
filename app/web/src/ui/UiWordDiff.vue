<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One side of a changed text, with the words that differ from the other side marked. -->
<script setup lang="ts">
import { computed } from 'vue'
import { wordDiff } from './word-diff.ts'

const props = defineProps<{ before: string; after: string; side: 'before' | 'after' }>()
const pieces = computed(() => wordDiff(props.before, props.after)[props.side === 'before' ? 0 : 1])
</script>

<template><span><template v-for="(p, i) in pieces" :key="i"><component :is="side === 'before' ? 'del' : 'ins'" v-if="p.changed" class="rounded-input no-underline" :class="side === 'before' ? 'bg-red-tint text-red-deep' : 'bg-green-tint font-semibold text-charcoal'">{{ p.text }}</component><template v-else>{{ p.text }}</template></template></span></template>
