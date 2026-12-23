<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The buttons under one finding: its quick fix (by real action name, plus deploy permission consequence paired beside it when permissions change) and, for a warning the person may accept, "Đã hiểu". -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { ACK_CODES, ackKey, browserFix } from '../model/fixes.ts'
import { fixImpact } from '../model/finding-guide.ts'
import type { CanvasCatalog, CanvasFinding, CanvasGraph } from '../model/types.ts'

const props = defineProps({
  finding: { type: Object as PropType<CanvasFinding>, required: true },
  graph: { type: Object as PropType<CanvasGraph | null>, default: null },
  userRoles: { type: Array as PropType<string[]>, default: () => [] },
  catalog: { type: Object as PropType<CanvasCatalog>, default: () => ({ roles: [] }) },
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
  <div v-if="fix && impact" class="flex w-full flex-wrap items-center gap-2 rounded-button border border-amber/40 bg-amber-tint px-2.5 py-2">
    <UiButton :id="`${idPrefix}-fix`" size="sm" wrap class="shrink-0" :title="fixLabel ? fix.label : undefined" :aria-label="fixLabel ? `${fixLabel}: ${fix.label}` : fix.label" @click="emit('fix', fix.ops)">{{ fixLabel || fix.label }}</UiButton>
    <p :id="`${idPrefix}-impact`" role="note" class="min-w-44 flex-1 text-micro text-amber">{{ impact }}</p>
    <UiButton v-if="ackable" :id="`${idPrefix}-ack`" size="sm" @click="emit('ack', ackKey(finding))">Đã hiểu</UiButton>
  </div>
  <span v-else-if="fix || ackable" class="flex flex-wrap gap-1.5">
    <UiButton v-if="fix" :id="`${idPrefix}-fix`" size="sm" wrap :title="fixLabel ? fix.label : undefined" :aria-label="fixLabel ? `${fixLabel}: ${fix.label}` : fix.label" @click="emit('fix', fix.ops)">{{ fixLabel || fix.label }}</UiButton>
    <UiButton v-if="ackable" :id="`${idPrefix}-ack`" size="sm" @click="emit('ack', ackKey(finding))">Đã hiểu</UiButton>
  </span>
</template>
