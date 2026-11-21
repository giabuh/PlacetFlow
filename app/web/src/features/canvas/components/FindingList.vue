<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The readiness checklist: what is left before deploying, errors first. First required item opens with plain-language guidance and draft-derived suggestions; remaining items stay compact with short titles and on-demand technical details. -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import FindingActions from './FindingActions.vue'
import { ackKey } from '../model/fixes.js'
import { describeFinding, findingKey } from '../model/finding-guide.js'

const props = defineProps({
  findings: { type: Array, default: () => [] },
  acknowledged: { type: Object, default: () => new Set() },
  userRoles: { type: Array, default: () => [] },
  catalog: { type: Object, default: () => ({ roles: [] }) },
  graph: { type: Object, default: null },
  // A fix whose answer is older than the graph (Decision 2).
  stale: Boolean,
  // Navigation feedback when a target block/source was deleted or is missing.
  notice: { type: String, default: '' },
})
const emit = defineEmits(['pick', 'close', 'fix', 'ack', 'select-path'])
const root = ref(null)
const expandedKey = ref(null)
// The status bar's own button toggles the list, so it is not "outside".
const outside = (e) => { if (!root.value?.contains?.(e.target) && !e.target.closest?.('#c-todo')) emit('close') }
// A dialog open above the list owns Esc.
const escape = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector?.('[aria-modal="true"]')) emit('close') }
onMounted(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape) })
onBeforeUnmount(() => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape) })
const click = (f) => { emit('pick', f); if (f.path) emit('select-path', f.path) }
const blockName = (f) => props.graph?.nodes?.find((n) => n.id === f.node)?.name ?? ''
const rows = computed(() => props.findings
  .filter((f) => !props.acknowledged.has(ackKey(f)))
  .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))
  .map((finding, index) => ({
    finding,
    index,
    key: `${findingKey(finding)}#${index}`,
    desc: describeFinding(finding, props.graph, props.catalog),
    block: blockName(finding),
  })))
const errorRows = computed(() => rows.value.filter((r) => r.finding.severity === 'error'))
const warningRows = computed(() => rows.value.filter((r) => r.finding.severity !== 'error'))
const isExpanded = (row) => (expandedKey.value === null ? row.index === 0 : expandedKey.value === row.key)
const toggleExpand = (row) => { expandedKey.value = isExpanded(row) ? '' : row.key }
</script>

<template>
  <section ref="root" class="flex max-h-full w-full min-w-80 max-w-dialog flex-col overflow-hidden rounded-card border border-ash bg-canvas shadow-pop" aria-label="Việc cần làm trước khi triển khai">
    <div class="flex shrink-0 items-center justify-between gap-2 border-b border-ash px-3.5 py-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-title font-semibold">Việc cần làm</h2>
        <span v-if="errorRows.length" class="rounded-pill bg-red-tint px-2 py-0.5 text-micro font-semibold text-red-deep">{{ errorRows.length }} bắt buộc</span>
        <span v-if="warningRows.length" class="rounded-pill bg-amber-tint px-2 py-0.5 text-micro font-semibold text-amber">{{ warningRows.length }} lưu ý</span>
      </div>
      <UiButton id="c-list-close" size="sm" aria-label="Đóng danh sách" title="Đóng danh sách" @click="emit('close')">×</UiButton>
    </div>
    <p v-if="stale" id="c-fix-stale" class="border-b border-ash bg-red-tint/60 px-3.5 py-2 text-small text-red-deep" role="alert">Bản thiết kế vừa đổi, hãy thử lại sau khi kiểm tra xong.</p>
    <p v-if="notice" id="c-list-notice" class="border-b border-ash bg-amber-tint px-3.5 py-2 text-small text-amber" role="alert">{{ notice }}</p>
    <p v-if="!rows.length" class="p-3.5 text-small text-fog">Không còn việc nào, sẵn sàng triển khai.</p>
    <div v-else class="flex flex-col gap-2 overflow-auto bg-paper-soft p-2.5">
      <template v-for="group in [{ id: 'err', title: `Bắt buộc trước khi triển khai (${errorRows.length})`, list: errorRows, isErr: true }, { id: 'warn', title: `Lưu ý — không chặn triển khai (${warningRows.length})`, list: warningRows, isErr: false }]" :key="group.id">
        <div v-if="group.list.length" class="flex flex-col gap-1.5">
          <p class="px-1 text-label font-semibold uppercase tracking-wide text-fog">{{ group.title }}</p>
          <ul class="flex flex-col gap-1.5">
            <li v-for="row in group.list" :key="row.key" class="rounded-card border border-l-3 bg-canvas shadow-subtle"
              :class="group.isErr ? 'border-ash border-l-red' : 'border-ash border-l-amber'">
              <!-- Expanded card (first required item by default, or user-expanded item) -->
              <div v-if="isExpanded(row)" class="flex flex-col gap-2 p-3">
                <div class="flex items-center justify-between gap-2">
                  <p v-if="row.desc.stepLabel" class="text-micro font-medium text-fog">{{ row.desc.stepLabel }}</p>
                  <button v-if="rows.length > 1" :id="`c-finding-${row.index}-toggle`" type="button" class="ml-auto cursor-pointer text-micro text-fog hover:text-charcoal" @click="toggleExpand(row)">Thu gọn ▴</button>
                </div>
                <p class="text-body font-semibold" :class="group.isErr ? 'text-charcoal' : 'text-amber'">{{ group.isErr ? '⚠' : '•' }} {{ row.desc.title }}</p>
                <p v-if="row.desc.summary && row.desc.summary !== row.desc.title" class="text-small text-slate">{{ row.desc.summary }}</p>
                <p v-if="row.desc.sharedNote" class="text-micro text-fog">{{ row.desc.sharedNote }}</p>
                <div v-if="row.desc.suggestions.length" class="flex flex-col gap-1 rounded-button border border-blue/25 bg-blue-tint px-2.5 py-2">
                  <p class="text-micro font-semibold text-blue-deep">Mục tương thích đang có trong bản nháp</p>
                  <ul class="flex flex-col gap-1">
                    <li v-for="s in row.desc.suggestions" :key="s.value" class="flex items-center justify-between gap-2 text-small">
                      <span class="font-medium text-charcoal">{{ s.label }}</span>
                      <span class="rounded-pill border border-blue/20 bg-canvas px-2 py-0.5 text-micro text-fog">từ {{ s.source }}</span>
                    </li>
                  </ul>
                </div>
                <p v-else-if="row.desc.missingHint" class="rounded-button border border-amber/40 bg-amber-tint px-2.5 py-2 text-small text-amber">{{ row.desc.missingHint }}</p>
                <div class="flex flex-wrap items-start gap-1.5 pt-0.5">
                  <UiButton :id="`c-finding-${row.index}`" size="sm" :variant="group.isErr ? 'primary' : 'secondary'" :aria-label="`${row.desc.actionLabel}: ${row.block || row.desc.title}`" @click="click(row.finding)">{{ row.desc.actionLabel }}</UiButton>
                  <FindingActions :id-prefix="`c-finding-${row.index}`" :finding="row.finding" :graph="graph" :user-roles="userRoles" :catalog="catalog" @fix="emit('fix', $event)" @ack="emit('ack', $event)" />
                </div>
                <details class="pt-0.5 text-micro text-fog">
                  <summary class="cursor-pointer select-none hover:text-charcoal">Chi tiết kỹ thuật</summary>
                  <div class="mt-1.5 flex flex-col gap-1 rounded-button border border-ash bg-paper p-2 text-micro text-slate">
                    <p v-if="row.desc.technical.summary" class="font-mono">{{ row.desc.technical.summary }}</p>
                    <p>{{ row.desc.technical.message }}</p>
                  </div>
                </details>
              </div>
              <!-- Compact collapsed item with short title and direct actions -->
              <div v-else class="flex flex-col gap-1.5 px-2.5 py-2">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-small font-semibold" :class="group.isErr ? 'text-charcoal' : 'text-amber'">{{ group.isErr ? '⚠' : '•' }} {{ row.desc.shortTitle }}</p>
                    <p v-if="row.desc.stepLabel" class="truncate text-micro text-fog">{{ row.desc.stepLabel }}</p>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <UiButton :id="`c-finding-${row.index}`" size="sm" :aria-label="`${row.desc.actionLabel}: ${row.block || row.desc.shortTitle}`" @click="click(row.finding)">{{ row.desc.actionLabel }}</UiButton>
                    <button :id="`c-finding-${row.index}-toggle`" type="button" class="cursor-pointer px-1 text-micro text-fog hover:text-charcoal" :aria-label="`Mở rộng: ${row.desc.shortTitle}`" @click="toggleExpand(row)">▾</button>
                  </div>
                </div>
                <FindingActions :id-prefix="`c-finding-${row.index}`" :finding="row.finding" :graph="graph" :user-roles="userRoles" :catalog="catalog" @fix="emit('fix', $event)" @ack="emit('ack', $event)" />
              </div>
            </li>
          </ul>
        </div>
      </template>
    </div>
  </section>
</template>
