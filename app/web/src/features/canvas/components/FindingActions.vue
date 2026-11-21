<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The buttons under one finding: its quick fix (by real action name, plus deploy permission consequence if it changes permissions) and, for a warning the person may accept, "Đã hiểu". -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { ACK_CODES, ackKey, browserFix } from '../model/fixes.js'
import { fixImpact } from '../model/finding-guide.js'

const props = defineProps({
  finding: { type: Object, required: true },
  graph: { type: Object, default: null },
  userRoles: { type: Array, default: () => [] },
  catalog: { type: Object, default: () => ({ roles: [] }) },
  idPrefix: { type: String, default: 'fx' },
  // Optional override for callers that explicitly want a custom label; default shows the real action label.
  fixLabel: { type: String, default: '' },
  showImpact: { type: Boolean, default: true },
})
const emit = defineEmits(['fix', 'ack'])
const fix = computed(() => props.finding.fix ?? browserFix(props.finding, props.graph, { userRoles: props.userRoles, catalogRoles: props.catalog?.roles ?? [] }))
const ackable = computed(() => props.finding.severity === 'warning' && ACK_CODES.includes(props.finding.code))
const impact = computed(() => (props.showImpact ? fixImpact(props.finding, fix.value) : ''))
</script>

<template>
  <div v-if="fix || ackable" class="flex flex-col gap-1.5">
    <span class="flex flex-wrap gap-1">
      <UiButton v-if="fix" :id="`${idPrefix}-fix`" size="sm" :title="fixLabel ? fix.label : undefined" :aria-label="fixLabel ? `${fixLabel}: ${fix.label}` : fix.label" @click="emit('fix', fix.ops)">{{ fixLabel || fix.label }}</UiButton>
      <UiButton v-if="ackable" :id="`${idPrefix}-ack`" size="sm" @click="emit('ack', ackKey(finding))">Đã hiểu</UiButton>
    </span>
    <p v-if="impact" :id="`${idPrefix}-impact`" role="note" class="rounded-button border border-amber/40 bg-amber-tint px-2.5 py-1.5 text-micro text-amber">{{ impact }}</p>
  </div>
</template>
