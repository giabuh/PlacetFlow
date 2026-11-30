<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Drop a department's CSV (Liên thông mức 1): the server reads it and answers what would change, nothing is stored until
     the button. `nguon` is the source a new version is for; without it the file becomes a new source of one of `donVi`. -->
<script setup lang="ts">
import { ref, computed, inject, type PropType } from 'vue'
import type { LienThongCuaToiResponse, TepPreviewResponse, TepUploadResponse } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { number } from '../../core/format.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import { t, T } from '../../core/terms.ts'
import { fileProblem, changeText } from './tep.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'

type MineSource = LienThongCuaToiResponse['nguon'][number]
type DonViOption = LienThongCuaToiResponse['donVi'][number]

const props = defineProps({ nguon: Object as PropType<MineSource | null>, donVi: { type: Array as PropType<DonViOption[]>, default: () => [] }, busy: String })
const emit = defineEmits(['xong', 'huy'])
const run = inject(RUN)!

const fileName = ref('')
const csv = ref('')
const preview = ref<TepPreviewResponse | null>(null)
const problem = ref('')
const ten = ref('')
const unit = ref(props.donVi.length === 1 ? props.donVi[0].code : '')
const unitOptions = computed(() => [{ value: '', label: `Chọn ${t('donVi')}`, disabled: true }, ...props.donVi.map((u) => ({ value: u.code, label: u.name }))])
const blocked = computed(() => !csv.value || !!problem.value || !!preview.value?.problems.length || (!props.nguon && (!ten.value.trim() || !unit.value)))

async function take(file: File | undefined) {
  if (!file) return
  fileName.value = file.name
  preview.value = null
  csv.value = ''
  problem.value = fileProblem(file)
  if (problem.value) return
  const text = await file.text()
  await run('Đang đọc tệp…', async () => {
    try {
      preview.value = await api<TepPreviewResponse>('/lien-thong/tep/xem-truoc', { method: 'POST', body: { slug: props.nguon?.slug, csv: text } })
      csv.value = text
      if (!props.nguon && !ten.value) ten.value = file.name.replace(/\.csv$/i, '')
    } catch (e) {
      problem.value = (e as Error).message
    }
  })
}
const pick = (e: Event) => take((e.target as HTMLInputElement).files?.[0])
const drop = (e: DragEvent) => take(e.dataTransfer?.files?.[0])

const send = () => run('Đang lưu dữ liệu…', async () => {
  let saved: TepUploadResponse
  try {
    saved = await api<TepUploadResponse>('/lien-thong/tep', { method: 'POST', body: props.nguon ? { slug: props.nguon.slug, csv: csv.value } : { ten: ten.value.trim(), don_vi: unit.value, csv: csv.value } })
  } catch (e) {
    problem.value = (e as Error).message
    return
  }
  toast(props.nguon
    ? { title: `Đã cập nhật ${props.nguon.ten}: bản ${saved.so}`, message: `${changeText(saved.khacBiet)} so với bản trước.` }
    : { title: `Đã thêm ${ten.value.trim()} (${number(saved.rows, 0)} dòng)`, message: `Bấm "Đăng ký" để ${t('nguoiDuyet')} dùng được dữ liệu này làm căn cứ.` })
  emit('xong', saved)
})
</script>

<template>
  <UiPanel :title="nguon ? `Tải bản mới: ${nguon.ten}` : 'Thêm dữ liệu từ tệp'"
    description="Dữ liệu được đọc và so với bản trước ngay trên máy chủ; chưa lưu gì cho đến khi bạn bấm nút cuối.">
    <div class="flex flex-col gap-4">
      <label for="tha-tep" class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-smoke bg-paper-soft px-4 py-8 text-center hover:border-blue hover:bg-blue-tint focus-within:border-blue focus-within:shadow-ring"
        @dragover.prevent @drop.prevent="drop">
        <input id="tha-tep" class="sr-only" type="file" accept=".csv,.xlsx,.xls" :disabled="!!busy" @change="pick" />
        <svg viewBox="0 0 24 24" class="size-8 text-blue" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 16V4m0 0-4 4m4-4 4 4" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <span class="font-medium text-charcoal">{{ fileName || 'Thả tệp CSV vào đây' }}</span>
        <span class="text-small text-steel">hoặc bấm để chọn tệp từ máy · CSV UTF-8, tối đa 3 MB</span>
      </label>

      <UiAlert v-if="problem" tone="error">{{ problem }}</UiAlert>

      <template v-if="preview">
        <div v-if="preview.problems.length" class="rounded-card border border-red bg-red-tint p-3">
          <p class="mb-2 font-semibold text-red">Tệp chưa dùng được: {{ preview.problems.length }} lỗi</p>
          <ul class="flex list-disc flex-col gap-1 pl-5 text-small">
            <li v-for="(p, i) in preview.problems.slice(0, 20)" :key="i">{{ p }}</li>
          </ul>
          <p v-if="preview.problems.length > 20" class="mt-2 text-small text-steel">… và {{ preview.problems.length - 20 }} lỗi khác. Sửa trong Excel rồi thả lại tệp.</p>
        </div>

        <dl v-if="nguon && preview.khacBiet" class="grid grid-cols-3 gap-3 text-center" aria-label="So với bản trước">
          <div class="rounded-card border border-green-tint bg-green-tint/40 p-3"><dt class="text-small text-steel">Thêm</dt><dd class="text-stat font-semibold text-green">+{{ preview.khacBiet.them }}</dd></div>
          <div class="rounded-card border border-red-tint bg-red-tint/40 p-3"><dt class="text-small text-steel">Bớt</dt><dd class="text-stat font-semibold text-red">−{{ preview.khacBiet.bot }}</dd></div>
          <div class="rounded-card border border-amber-tint bg-amber-tint/40 p-3"><dt class="text-small text-steel">Sửa</dt><dd class="text-stat font-semibold text-amber">~{{ preview.khacBiet.sua }}</dd></div>
        </dl>

        <p class="text-small text-steel">{{ number(preview.soDong, 0) }} dòng · {{ preview.columns.length }} cột · 5 dòng đầu:</p>
        <div class="overflow-x-auto rounded-card border border-ash">
          <table class="w-full text-small">
            <thead><tr class="border-b border-ash bg-paper-soft"><th v-for="c in preview.columns" :key="c.name" scope="col" class="px-3 py-2 text-left font-semibold whitespace-nowrap">{{ c.label }}</th></tr></thead>
            <tbody><tr v-for="(r, i) in preview.mau" :key="i" class="border-b border-ash last:border-0"><td v-for="(v, j) in r" :key="j" class="px-3 py-2 whitespace-nowrap">{{ v }}</td></tr></tbody>
          </table>
        </div>

        <div v-if="!nguon" class="grid gap-3 md:grid-cols-2">
          <UiField id="tep-ten" label="Tên nguồn" required hint="Tên mọi người sẽ thấy, ví dụ: Quà tặng khách hàng.">
            <input id="tep-ten" v-model="ten" :class="input" maxlength="100" />
          </UiField>
          <UiField id="tep-don-vi" :label="`${T('donVi')} sở hữu`" required>
            <UiSelect id="tep-don-vi" v-model="unit" :options="unitOptions" :disabled="donVi.length === 1" required />
          </UiField>
        </div>
      </template>
    </div>
    <template #footer>
      <small class="text-micro text-fog">{{ nguon ? 'Bản cũ vẫn được giữ trong lịch sử.' : `Sau khi thêm, ${t('donVi')} vẫn là chủ dữ liệu này.` }}</small>
      <div class="flex flex-wrap gap-2">
        <UiButton :disabled="!!busy" @click="emit('huy')">Hủy</UiButton>
        <UiButton variant="primary" :disabled="blocked || !!busy" @click="send">{{ nguon ? 'Cập nhật dữ liệu' : 'Thêm nguồn' }}</UiButton>
      </div>
    </template>
  </UiPanel>
</template>
