<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The releases of an application: which one new cases use, going back to an earlier one, and a publication that was interrupted.
     The enrollment Studio keeps its own list (StudioHistory.vue). -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import type { MigrationPreview } from '../../../../../server/studio/generic.ts'
import { dateTime } from '../../../core/format.ts'
import { t } from '../../../core/terms.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiBadge from '../../../ui/UiBadge.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { SCOPES, type AppHistory } from '../model/app-release.ts'

const props = defineProps({
  history: { type: Object as PropType<AppHistory>, required: true },
  compare: { type: Function as PropType<(target: number) => Promise<MigrationPreview>>, required: true },
  groupName: { type: Function as PropType<(code: string) => string>, required: true },
  error: { type: String, default: '' },
  busy: Boolean,
  inline: Boolean,
})
const emit = defineEmits(['close', 'change'])
const asking = ref<number | 'cancel' | null>(null)
const preview = ref<MigrationPreview | null>(null)
const previewError = ref('')
async function ask(target: number) {
  asking.value = target
  preview.value = null
  previewError.value = ''
  try {
    const answer = await props.compare(target)
    if (asking.value === target) preview.value = answer
  } catch (e) { if (asking.value === target) previewError.value = (e as Error).message }
}
// Their numbers count what was put into use, not how often the draft was saved.
const numberOf = (revision: number | null) => props.history.releases.find((r) => r.revision === revision)?.so
const names = (codes: string[] | null) => (codes ? codes.map(props.groupName).join(', ') : 'Mọi người')
const dialog = () => ({ open: true, wide: true, info: true, title: 'Các bản đã đưa vào sử dụng', closeId: 'app-history-close', busy: props.busy, onClose: () => emit('close') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <section v-if="history.pending" class="flex flex-col items-start gap-3 rounded-card border border-amber bg-amber-tint p-4" aria-label="Lần đưa vào sử dụng chưa hoàn tất">
      <p class="text-body"><b class="font-semibold">Lần đưa vào sử dụng gần nhất chưa hoàn tất.</b> Phần được đưa vào: {{ SCOPES[history.pending.scope] }}. {{ history.active ? `Bản ${numberOf(history.active)} vẫn đang dùng.` : 'Chưa có bản nào đang dùng.' }} Hoàn tất để dùng bản này, hoặc hủy để sửa lại bản nháp.</p>
      <div v-if="asking !== 'cancel'" class="flex flex-wrap gap-2">
        <UiButton id="app-recover" variant="primary" :disabled="busy" @click="emit('change', 'recover')">Kiểm tra và hoàn tất</UiButton>
        <UiButton id="app-cancel" :disabled="busy" @click="asking = 'cancel'">Hủy lần này</UiButton>
      </div>
      <div v-else class="flex flex-wrap items-center gap-2">
        <span class="text-body">Bỏ lần này và mở lại bản nháp để sửa?</span>
        <UiButton id="app-cancel-yes" :disabled="busy" @click="emit('change', 'cancel')">Hủy lần này</UiButton>
        <UiButton variant="quiet" @click="asking = null">Quay lại</UiButton>
      </div>
    </section>
    <p class="text-body text-slate">{{ history.releases.length ? `Dùng lại một bản sẽ áp dụng các bước, trang và nhóm phụ trách của bản đó cho ${t('hoSo')} mới. Bản nháp và ${t('hoSo')} đang xử lý giữ nguyên.` : 'Chưa có bản nào được đưa vào sử dụng.' }}</p>
    <ul class="divide-y divide-ash">
      <li v-for="r in history.releases" :key="r.revision" class="flex flex-wrap items-start justify-between gap-3 py-3">
        <div class="min-w-0 flex-1 basis-60">
          <p class="flex flex-wrap items-center gap-2 text-body font-semibold">Bản {{ r.so }} <UiBadge v-if="r.revision === history.active" tone="current">Đang dùng</UiBadge></p>
          <p v-if="r.published_at" class="text-small text-slate wrap-anywhere">Đưa vào sử dụng lúc <time :datetime="r.published_at">{{ dateTime(r.published_at) }}</time><template v-if="r.published_by"> bởi {{ r.published_by }}</template></p>
          <p class="text-small text-charcoal wrap-anywhere">{{ r.khac === null ? r.steps.join(' → ') : r.khac.length ? `Khác bản trước: ${r.khac.join(', ')}.` : 'Giống bản trước.' }}</p>
        </div>
        <UiButton v-if="r.revision !== history.active && !history.pending && asking !== r.revision" :id="`app-use-${r.revision}`" :disabled="busy" @click="ask(r.revision)">Dùng lại bản {{ r.so }}</UiButton>
        <div v-if="asking === r.revision && r.revision !== history.active" class="flex w-full flex-col items-start gap-2 rounded-card bg-paper p-3 text-small" role="status">
          <p>Quản lý: {{ names(r.groups.managers) }}. Tạo {{ t('hoSo') }}: {{ names(r.groups.starters) }}.</p>
          <p v-if="previewError">Chưa so sánh được việc đang mở: {{ previewError }}</p>
          <p v-else-if="!preview">Đang kiểm tra việc đang mở của bản {{ r.so }}…</p>
          <template v-else>
            <p class="font-medium">{{ preview.total ? `${preview.total} việc của bản ${r.so} đang mở, sẽ tiếp tục như cũ.` : `Không có việc nào của bản ${r.so} đang mở.` }}</p>
            <p v-for="row in preview.rows" :key="row.name">{{ row.count }} × {{ row.name }}{{ row.reason ? `: khác bản đang dùng (${row.reason.toLocaleLowerCase('vi')})` : '' }}</p>
          </template>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton :id="`app-use-yes`" variant="primary" :disabled="busy" @click="emit('change', 'rollback', r.revision)">Dùng bản {{ r.so }} cho {{ t('hoSo') }} mới</UiButton>
            <UiButton variant="quiet" @click="asking = null">Quay lại</UiButton>
          </div>
        </div>
      </li>
    </ul>
  </component>
</template>
