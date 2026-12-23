<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a publication changes and for whom, before it happens. The scope is chosen here and the report follows it. `inline` is for a test. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { t } from '../../../core/terms.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { SCOPES, type AppFinding, type AppReport, type AppScope } from '../model/app-release.ts'
import { isLinkProblem } from '../model/record-link.ts'

const props = defineProps({
  report: { type: Object as PropType<AppReport>, required: true },
  name: { type: String, default: '' },
  error: { type: String, default: '' },
  busy: Boolean,
  inline: Boolean,
})
const emit = defineEmits(['close', 'confirm', 'scope', 'focus'])
const LEVELS = [
  { id: 'block', title: 'Cần sửa trước khi xuất bản', tone: 'text-red-deep' },
  { id: 'warning', title: 'Cần lưu ý', tone: 'text-amber' },
  { id: 'automatic', title: 'Tự cập nhật', tone: 'text-charcoal' },
  { id: 'preserved', title: 'Giữ phần bạn đã chỉnh', tone: 'text-charcoal' },
] as const
// The same remark about several steps is one line that opens the first of them.
function linesOf(level: string) {
  const lines = new Map<string, { f: AppFinding; steps: Set<string> }>()
  for (const f of props.report.findings.filter((x) => x.level === level)) {
    const key = f.code + '\n' + f.message, line = lines.get(key) ?? { f, steps: new Set() }
    if (f.node) line.steps.add(f.node)
    lines.set(key, line)
  }
  return [...lines.values()].map(({ f, steps }) => ({ f, text: steps.size > 1 ? `${f.message} (${steps.size} bước)` : f.message }))
}
const groups = computed(() => LEVELS.map((l) => ({ ...l, rows: linesOf(l.id) })).filter((g) => g.rows.length))
const HELP: Record<AppScope, string> = {
  all: `Áp dụng các bước, trang, nhóm phụ trách và thiết lập trong bản nháp.`,
  page: 'Chỉ áp dụng trang và thiết lập ứng dụng. Các bước và nhóm phụ trách đang dùng giữ nguyên.',
}
// The choice shows only once the report for it is here, so what is confirmed is always what is on screen.
const fields = ref<HTMLElement | null>(null)
function choose(id: AppScope) {
  emit('scope', id)
  for (const radio of fields.value?.querySelectorAll('input') ?? []) radio.checked = radio.id === `app-scope-${props.report.scope}`
}
// A remark about the workflow as a whole has nothing to open.
const opens = (f: AppFinding) => !!(f.level === 'block' || f.page || f.node || f.edge || f.field || f.code.startsWith('group-'))
const action = (f: AppFinding) => (isLinkProblem(f) ? 'Mở thiết lập' : f.page ? 'Mở trang' : f.node || f.edge ? 'Mở bước' : f.code === 'slug' || f.code === 'version' ? 'Mở gói' : 'Mở thông tin')
const dialog = () => ({ open: true, wide: true, title: `Xuất bản ${props.name}`, confirmLabel: 'Xuất bản', confirmDisabled: props.report.blocked, busy: props.busy, onClose: () => emit('close'), onConfirm: () => emit('confirm') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <fieldset class="m-0 grid min-w-0 gap-2 border-0 p-0 sm:grid-cols-2" ref="fields">
      <legend class="mb-1.5 p-0 text-small font-medium text-charcoal">Phạm vi</legend>
      <label v-for="(label, id) in SCOPES" :key="id" class="flex items-start gap-2.5 rounded-card border border-field p-3 has-checked:border-blue has-checked:bg-blue-tint has-disabled:opacity-55" :class="id === 'all' || report.active ? 'cursor-pointer' : 'cursor-not-allowed'">
        <input :id="`app-scope-${id}`" type="radio" name="app-scope" class="mt-1 shrink-0" :checked="report.scope === id" :disabled="id === 'page' && !report.active" @change="choose(id)" />
        <span><span class="block text-body font-medium">{{ label }}</span><span class="text-small text-slate">{{ id === 'page' && !report.active ? 'Dùng được từ lần xuất bản thứ hai.' : HELP[id] }}</span></span>
      </label>
    </fieldset>
    <p id="app-report" class="text-body outline-none" role="status" tabindex="-1" data-autofocus>
      <b class="font-semibold">{{ report.blocked ? 'Chưa thể xuất bản.' : 'Có thể xuất bản.' }}</b>
      {{ report.active ? `So với bản ${report.active} đang dùng.` : 'Đây là lần xuất bản đầu tiên.' }}
      {{ groups.length ? '' : 'Không có mục nào cần xem lại.' }}
    </p>
    <section v-for="g in groups" :key="g.id" :data-impact="g.id">
      <h4 class="border-b border-ash pb-1.5 text-body font-semibold" :class="g.tone">{{ g.title }} ({{ g.rows.length }})</h4>
      <ul class="divide-y divide-ash">
        <li v-for="({ f, text }, i) in g.rows" :key="i" class="flex items-start justify-between gap-4 py-2 text-body">
          <span class="min-w-0 wrap-anywhere">{{ text }}</span>
          <UiButton v-if="opens(f)" variant="quiet" :data-finding="f.code" :disabled="busy" :aria-label="`${action(f)}: ${text}`" @click="emit('focus', f)">{{ action(f) }}</UiButton>
        </li>
      </ul>
    </section>
    <p class="text-small text-slate">Bản mới áp dụng cho {{ t('hoSo') }} tạo sau khi xuất bản. {{ report.active ? `${t('hoSo')[0].toLocaleUpperCase('vi')}${t('hoSo').slice(1)} đang xử lý giữ các bước của bản cũ.` : '' }}</p>
  </component>
</template>
