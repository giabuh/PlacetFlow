<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The readiness checklist: what is left before deploying, errors first. Each row names its block and leads to it (or to the process's own settings). -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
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
const root = ref(null)
// The status bar's own button toggles the list, so it is not "outside".
const outside = (e) => { if (!root.value?.contains?.(e.target) && !e.target.closest?.('#c-todo')) emit('close') }
// A dialog open above the list owns Esc.
const escape = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector?.('[aria-modal="true"]')) emit('close') }
onMounted(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape) })
onBeforeUnmount(() => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape) })
const click = (f) => { emit('pick', f); if (f.path) emit('select-path', f.path) }
const blockName = (f) => props.graph?.nodes?.find((n) => n.id === f.node)?.name ?? ''
const rows = computed(() => props.findings.filter((f) => !props.acknowledged.has(ackKey(f))).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1)))
</script>

<template>
  <section ref="root" class="flex max-h-80 w-80 flex-col rounded-card border border-ash bg-canvas shadow-pop" aria-label="Việc cần làm trước khi triển khai">
    <div class="flex items-center justify-between gap-2 border-b border-ash px-3 py-2">
      <h2 class="text-title font-semibold">Việc cần làm</h2>
      <UiButton id="c-list-close" size="sm" aria-label="Đóng danh sách" title="Đóng danh sách" @click="emit('close')">×</UiButton>
    </div>
    <p v-if="stale" id="c-fix-stale" class="border-b border-ash px-3 py-2 text-small text-red-deep" role="alert">Bản thiết kế vừa đổi, hãy thử lại sau khi kiểm tra xong.</p>
    <p v-if="!rows.length" class="p-3 text-small text-fog">Không còn việc nào, sẵn sàng triển khai.</p>
    <ul v-else class="flex flex-col overflow-auto p-1">
      <li v-for="(f, i) in rows" :key="i" class="flex flex-col gap-1 rounded-button px-2 py-1.5">
        <p class="text-body" :class="f.severity === 'error' ? 'text-red-deep' : 'text-amber'">{{ f.severity === 'error' ? '⚠' : '•' }} {{ f.message }}</p>
        <p v-if="blockName(f)" class="text-small text-fog">Khối: {{ blockName(f) }}</p>
        <span class="flex flex-wrap gap-1">
          <UiButton :id="`c-finding-${i}`" size="sm" :aria-label="`Đi tới: ${blockName(f) || f.message}`" @click="click(f)">Đi tới</UiButton>
          <FindingActions :id-prefix="`c-finding-${i}`" fix-label="Sửa giúp tôi" :finding="f" :graph="graph" :user-roles="userRoles" :catalog="catalog" @fix="emit('fix', $event)" @ack="emit('ack', $event)" />
        </span>
      </li>
    </ul>
  </section>
</template>
