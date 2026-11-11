<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The small bar above a selection of two or more blocks: copy, group, delete. The board decides what each button does. -->
<script setup>
import UiButton from '../../../ui/UiButton.vue'

defineProps({
  count: { type: Number, required: true },
  group: { type: Object, default: () => ({ ok: false, reason: '' }) }, // canGroup's answer: { ok } or { ok: false, reason }
})
const emit = defineEmits(['copy', 'group', 'remove'])
</script>

<template>
  <div id="sel-toolbar" role="toolbar" :aria-label="`${count} khối đã chọn`" class="flex items-center gap-1 rounded-card border border-ash bg-canvas p-1 shadow-subtle">
    <UiButton id="sel-copy" size="sm" title="Sao chép (Ctrl+C)" @click="emit('copy')">Sao chép</UiButton>
    <span :title="group.ok ? 'Gom các khối thành một nhóm' : group.reason">
      <UiButton id="sel-group" size="sm" :disabled="!group.ok" @click="emit('group')">Gom nhóm</UiButton>
    </span>
    <UiButton id="sel-remove" size="sm" variant="danger" title="Xoá (Delete)" @click="emit('remove')">Xoá</UiButton>
  </div>
</template>
