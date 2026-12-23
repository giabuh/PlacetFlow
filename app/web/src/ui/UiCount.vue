<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How many: a bare number beside a name. For a state use UiBadge. `label` completes it for a screen reader ("việc đang chờ"). -->
<script setup lang="ts">
withDefaults(defineProps<{ value: number; label?: string; tone?: 'neutral' | 'strong' }>(), { tone: 'neutral' })
</script>

<template>
  <span class="inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-pill px-1.5 text-label font-semibold tabular-nums"
    :class="tone === 'strong' ? 'bg-blue text-canvas' : 'bg-ash text-slate'"><span>{{ value > 99 ? '99+' : value }}<span v-if="label" class="sr-only"> {{ label }}</span></span></span>
</template>
