<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The last look before an application is put into use. From the second time on, whether only the pages change is chosen here and
     the report follows it. `inline` is for a test. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { t, T } from '../../../core/terms.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import FindingGroups from './FindingGroups.vue'
import UseSummary from './UseSummary.vue'
import type { DryRun } from '../model/dry-run.ts'
import type { CanvasCatalog, CanvasGraph } from '../model/types.ts'
import { SCOPES, type AppFinding, type AppReport, type AppScope } from '../model/app-release.ts'

const props = defineProps({
  report: { type: Object as PropType<AppReport>, required: true },
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  tryAll: { type: Function as PropType<() => Promise<DryRun>>, required: true },
  error: { type: String, default: '' },
  busy: Boolean,
  inline: Boolean,
})
const emit = defineEmits(['close', 'confirm', 'scope', 'focus'])
const LEVELS = [
  { id: 'block', title: 'Cần sửa trước khi đưa vào sử dụng', tone: 'text-red-deep' },
  { id: 'warning', title: 'Cần lưu ý', tone: 'text-amber' },
  { id: 'automatic', title: 'Tự cập nhật', tone: 'text-charcoal' },
  { id: 'preserved', title: 'Giữ phần bạn đã chỉnh', tone: 'text-charcoal' },
] as const
// The same remark about several steps is one line that opens the first of them.
function linesOf(level: string) {
  const lines = new Map<string, { f: AppFinding; steps: Set<string> }>()
  // "Mọi người gửi được" is the first sentence of the summary above.
  for (const f of props.report.findings.filter((x) => x.level === level && x.code !== 'open-start')) {
    const key = f.code + '\n' + f.message, line = lines.get(key) ?? { f, steps: new Set() }
    if (f.node) line.steps.add(f.node)
    lines.set(key, line)
  }
  return [...lines.values()].map(({ f, steps }) => ({ f, text: steps.size > 1 ? `${f.message} (${steps.size} bước)` : f.message }))
}
// What needs a decision stays in sight; what follows by itself is one press away.
const groups = computed(() => LEVELS.map((l) => ({ ...l, rows: linesOf(l.id) })).filter((g) => g.rows.length))
const blocks = computed(() => groups.value.filter((g) => g.id === 'block'))
const warnings = computed(() => groups.value.filter((g) => g.id === 'warning'))
const folded = computed(() => groups.value.filter((g) => g.id !== 'block' && g.id !== 'warning'))
const HELP: Record<AppScope, string> = {
  all: 'Các bước, trang và nhóm phụ trách trong bản nháp.',
  page: 'Chỉ các trang. Các bước và nhóm phụ trách đang dùng giữ nguyên.',
}
// The choice shows only once the report for it is here, so what is confirmed is always what is on screen.
const fields = ref<HTMLElement | null>(null)
function choose(id: AppScope) {
  emit('scope', id)
  for (const radio of fields.value?.querySelectorAll('input') ?? []) radio.checked = radio.id === `app-scope-${props.report.scope}`
}
const dialog = () => ({ open: true, wide: true, title: `Đưa vào sử dụng: ${props.graph.process.name}`, confirmLabel: 'Đưa vào sử dụng', confirmDisabled: props.report.blocked, busy: props.busy, onClose: () => emit('close'), onConfirm: () => emit('confirm') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <p id="app-report" class="text-body outline-none" :class="report.blocked && 'font-semibold text-red-deep'" role="status" tabindex="-1" data-autofocus>{{ report.blocked ? 'Chưa đưa vào sử dụng được. Sửa các mục dưới đây trước.' : report.active ? 'Đọc lại phần thay đổi trước khi thay bản đang dùng.' : 'Đọc lại một lượt trước khi mọi người bắt đầu gửi.' }}</p>
    <fieldset v-if="report.active" class="m-0 grid min-w-0 gap-2 border-0 p-0 sm:grid-cols-2" ref="fields">
      <legend class="mb-1.5 p-0 text-small font-medium text-charcoal">Đưa phần nào vào sử dụng?</legend>
      <label v-for="(label, id) in SCOPES" :key="id" class="flex items-start gap-2.5 rounded-card border border-field p-3 has-checked:border-blue has-checked:bg-blue-tint">
        <input :id="`app-scope-${id}`" type="radio" name="app-scope" class="mt-1 shrink-0" :checked="report.scope === id" @change="choose(id)" />
        <span><span class="block text-body font-medium">{{ label }}</span><span class="text-small text-slate">{{ HELP[id] }}</span></span>
      </label>
    </fieldset>
    <FindingGroups :groups="blocks" :busy="busy" @focus="emit('focus', $event)" />
    <UseSummary v-if="!report.blocked" :graph="graph" :catalog="catalog" :first="!report.active" :steps="report.scope === 'all'" :changes="report.cau" :try-all="tryAll" />
    <FindingGroups :groups="warnings" :busy="busy" @focus="emit('focus', $event)" />
    <UiDisclosure v-if="folded.length" summary="Chi tiết"><FindingGroups :groups="folded" :busy="busy" @focus="emit('focus', $event)" /></UiDisclosure>
    <div class="flex flex-col gap-1 text-small text-slate">
      <p v-if="report.active">{{ `${T('hoSo')} đang mở vẫn theo bản cũ. ${T('hoSo')} mới theo bản này.` }}</p>
      <p v-if="report.stopped">{{ `${T('quyTrinh')} đang ngừng nhận ${t('hoSo')} mới. Sau khi đưa vào sử dụng sẽ nhận trở lại.` }}</p>
    </div>
  </component>
</template>
