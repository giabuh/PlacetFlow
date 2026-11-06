<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the last check found, errors first. A row with a block leads to that block; one without leads to the process's own settings. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import FindingActions from './FindingActions.vue'
import { ackKey } from '../model/fixes.js'

const props = defineProps({
  findings: { type: Array, default: () => [] },
  acknowledged: { type: Object, default: () => new Set() },
  userRoles: { type: Array, default: () => [] },
  catalog: { type: Object, default: () => ({ roles: [] }) },
  graph: { type: Object, default: null },
  // A fix whose answer is older than the graph (Decision 2).
  stale: Boolean,
})
const emit = defineEmits(['pick', 'close', 'fix', 'ack', 'select-path'])
const click = (f) => { emit('pick', f); if (f.path) emit('select-path', f.path) }
const rows = computed(() => props.findings.filter((f) => !props.acknowledged.has(ackKey(f))).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1)))
</script>

<template>
  <section class="flex max-h-80 w-80 flex-col rounded-card border border-ash bg-canvas shadow-pop" aria-label="Lỗi và cảnh báo">
    <div class="flex items-center justify-between gap-2 border-b border-ash px-3 py-2">
      <h2 class="text-title font-semibold">Lỗi và cảnh báo</h2>
      <UiButton id="c-list-close" size="sm" aria-label="Đóng danh sách" @click="emit('close')">×</UiButton>
    </div>
    <p v-if="stale" id="c-fix-stale" class="border-b border-ash px-3 py-2 text-small text-red-deep" role="alert">Bản thiết kế vừa đổi, hãy thử lại sau khi kiểm tra xong.</p>
    <p v-if="!rows.length" class="p-3 text-small text-fog">Không có lỗi hay cảnh báo nào.</p>
    <ul v-else class="flex flex-col overflow-auto p-1">
      <li v-for="(f, i) in rows" :key="i">
        <button :id="`c-finding-${i}`" type="button" class="w-full cursor-pointer rounded-button px-2 py-1.5 text-left text-body hover:bg-paper"
          :class="f.severity === 'error' ? 'text-red-deep' : 'text-amber'" @click="click(f)">
          {{ f.severity === 'error' ? '⚠' : '•' }} {{ f.message }}
        </button>
        <FindingActions class="px-2 pb-1" :id-prefix="`c-finding-${i}`" :finding="f" :graph="graph" :user-roles="userRoles" :catalog="catalog" @fix="emit('fix', $event)" @ack="emit('ack', $event)" />
      </li>
    </ul>
  </section>
</template>
