<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The buttons under one finding: its quick fix and, for a warning the person may accept, "Đã hiểu". -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { ACK_CODES, ackKey, browserFix } from '../model/fixes.js'

const props = defineProps({
  finding: { type: Object, required: true },
  graph: { type: Object, default: null },
  userRoles: { type: Array, default: () => [] },
  catalog: { type: Object, default: () => ({ roles: [] }) },
  idPrefix: { type: String, default: 'fx' },
  // Replaces the fix's own label on the button; the label then moves to the tooltip.
  fixLabel: { type: String, default: '' },
})
const emit = defineEmits(['fix', 'ack'])
const fix = computed(() => props.finding.fix ?? browserFix(props.finding, props.graph, { userRoles: props.userRoles, catalogRoles: props.catalog?.roles ?? [] }))
const ackable = computed(() => props.finding.severity === 'warning' && ACK_CODES.includes(props.finding.code))
</script>

<template>
  <span v-if="fix || ackable" class="flex flex-wrap gap-1">
    <UiButton v-if="fix" :id="`${idPrefix}-fix`" size="sm" :title="fixLabel ? fix.label : undefined" :aria-label="fixLabel ? `${fixLabel}: ${fix.label}` : undefined" @click="emit('fix', fix.ops)">{{ fixLabel || fix.label }}</UiButton>
    <UiButton v-if="ackable" :id="`${idPrefix}-ack`" size="sm" @click="emit('ack', ackKey(finding))">Đã hiểu</UiButton>
  </span>
</template>
