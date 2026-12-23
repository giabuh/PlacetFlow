<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The small bar above a selection of two or more blocks: copy, group, delete. The board decides what each button does. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'

type GroupEligibility = { ok: boolean; reason?: string }

defineProps({
  count: { type: Number, required: true },
  group: { type: Object as PropType<GroupEligibility>, default: () => ({ ok: false, reason: '' }) }, // canGroup's answer: { ok } or { ok: false, reason }
})
const emit = defineEmits(['copy', 'group', 'remove'])
</script>

<template>
  <div class="flex flex-col items-center gap-1">
  <div id="sel-toolbar" role="toolbar" :aria-label="`${count} khối đã chọn`" class="flex items-center gap-1 rounded-card border border-ash bg-canvas p-1 shadow-overlay">
    <UiButton id="sel-copy" size="sm" title="Sao chép (Ctrl+C)" @click="emit('copy')">Sao chép</UiButton>
    <span :title="group.ok ? 'Gom các khối thành một nhóm' : group.reason">
      <UiButton id="sel-group" size="sm" :disabled="!group.ok" :aria-describedby="group.ok || !group.reason ? undefined : 'sel-reason'" @click="emit('group')">Gom nhóm</UiButton>
    </span>
    <UiButton id="sel-remove" size="sm" variant="danger" title="Xoá (Delete)" @click="emit('remove')">Xoá</UiButton>
  </div>
  <p v-if="!group.ok && group.reason" id="sel-reason" class="max-w-dialog truncate rounded-pill bg-canvas px-2 text-small text-fog shadow-overlay">{{ group.reason }}</p>
  </div>
</template>
