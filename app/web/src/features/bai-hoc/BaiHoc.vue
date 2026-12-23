<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Vướng mắc (formerly Bài học): the reasons reviewers sent requests back for, grouped per process by fixed rules. Reviewers
     of the process read them. The administrator hides a lesson from
     requesters, or turns a lesson that tracks the category and amount fields into a row of the reasons table through the
     canvas check and deploy routes. `initial` is a loaded answer to show first (the render tests feed it). -->
<script setup lang="ts">
import { computed, inject, markRaw, onMounted, ref, useId, type PropType } from 'vue'
import type { BaiHocDeXuatResponse, BaiHocListResponse, BaiHocMutationResponse, Lesson, LessonChangeProposed } from '../../../../server/ekg/types.ts'
import type { CanvasCheckResponse, CanvasFinding, CanvasGraph, CanvasProcessResponse } from '../../../../server/canvas/types.ts'
import type { ApiError } from '../../core/api-error.ts'
import { api } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { date } from '../../core/format.ts'
import { config, t, T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { countLine, evidenceLine, ruleState, topLine } from './lessons.ts'
import { addReasonRow, fieldNames, parseMin, ruleWords, type AddReasonRowResult } from './rule.ts'
import { apDeXuat, deXuatChu, deLaiNhapKhung, mucDuocSua } from './de-xuat.ts'
import DauAi from '../../ui/DauAi.vue'

type RuleDialogState = {
  l: Lesson & { proposal: NonNullable<Lesson['proposal']> }
  graph: CanvasGraph
  version: number
  names: Record<string, string>
  text: string
  min: string
}

const props = defineProps({ busy: String, initial: Object as PropType<BaiHocListResponse | null>, username: String })
const navigate = inject(NAVIGATE, null)
const id = useId()
const data = ref<BaiHocListResponse | null>(props.initial ?? null)
const error = ref('')
const working = ref(false)
// The dialog opens only in a browser (its modal helper needs `document`; the render tests run without one).
const mounted = ref(false)
onMounted(() => { mounted.value = true })

const message = (e: unknown): string => (e as { body?: { message?: string }; message?: string } | null)?.body?.message || (e as Error | null)?.message || 'Chưa thực hiện được, hãy thử lại sau.'

async function load(key?: string) {
  error.value = ''
  try {
    data.value = await api<BaiHocListResponse>(`/bai-hoc${key ? `?quyTrinh=${encodeURIComponent(key)}` : ''}`)
  } catch (e) {
    error.value = message(e)
  }
}
onMounted(() => { if (!data.value) load() })

const COLUMNS = [
  { key: 'text', label: 'Lý do', primary: true, class: 'w-full min-w-48 wrap-anywhere' },
  { key: 'count', label: 'Số lần', class: 'min-w-24 whitespace-normal' },
  { key: 'units', label: T('donVi'), class: 'min-w-24 whitespace-normal' },
  { key: 'categories', label: 'Nhóm', class: 'min-w-24 whitespace-normal' },
  { key: 'last', label: 'Gần nhất' },
  { key: 'state', label: 'Trạng thái' },
  { key: 'act', label: 'Thao tác', actions: true },
]
const rows = computed(() => data.value?.items ?? [])
// A reviewer reads the lessons; only the process's administrator (quanTri) hides one or turns it into a rule.
const columns = computed(() => (data.value?.quanTri ? COLUMNS : COLUMNS.filter((c) => c.key !== 'act')))
const canRule = (l: Lesson) => !!l.proposal && !!data.value?.reasonsTable && !l.rule

async function hide(l: Lesson, an: boolean) {
  working.value = true
  error.value = ''
  try {
    const { item } = await api<BaiHocMutationResponse>('/bai-hoc/an', { method: 'POST', body: { quyTrinh: data.value!.quyTrinh, ma: l.ma, an } })
    data.value = { ...data.value!, items: data.value!.items.map((x) => (x.ma === item!.ma ? item! : x)) }
  } catch (e) {
    error.value = message(e)
  } finally {
    working.value = false
  }
}

// The assistant's change for a lesson (K5): asked, shown with its reason, and opened on the canvas as a draft (or, for a rule
// line, in the rule dialog below). Nothing is deployed here.
const deXuat = ref<{ l: Lesson; d: LessonChangeProposed } | null>(null)
async function askChange(l: Lesson) {
  working.value = true
  error.value = ''
  try {
    const answer = await api<BaiHocDeXuatResponse>('/bai-hoc/de-xuat', { method: 'POST', body: { quyTrinh: data.value!.quyTrinh, ma: l.ma } })
    if (!answer.deXuat) error.value = 'Trợ lý chưa đề xuất được thay đổi nào cho lý do này.'
    else deXuat.value = { l, d: answer.deXuat }
  } catch (e) {
    error.value = message(e)
  } finally {
    working.value = false
  }
}
const closeChange = () => { if (!working.value) deXuat.value = null }
async function openChange() {
  const { l, d } = deXuat.value!
  if (d.loai === 'luat') { deXuat.value = null; await openRule(l); return }
  working.value = true
  try {
    const key = data.value!.quyTrinh!
    const { graph, version } = await api<CanvasProcessResponse>(`/admin/canvas/process/${encodeURIComponent(key)}`)
    const next = apDeXuat(graph, d)
    if (!next) { error.value = 'Biểu mẫu vừa thay đổi, đề xuất không còn khớp. Hãy hỏi lại trợ lý.'; deXuat.value = null; return }
    let storage: Storage | null = null
    try { storage = localStorage } catch { /* blocked: said below */ }
    if (!storage || !deLaiNhapKhung(storage, { username: props.username, key, graph: next, version })) {
      error.value = 'Trình duyệt không cho lưu bản nháp, hãy sửa trực tiếp trên khung vẽ.'
      return
    }
    const muc = mucDuocSua(next, d)
    deXuat.value = null
    navigate?.('canvasOpen', { key }, { nhap: 'tiep', ...(muc && { muc }) })
  } catch (e) {
    error.value = message(e)
  } finally {
    working.value = false
  }
}

// The dialog: the rule in words, editable text and minimum, the canvas check, one deploy.
const dlg = ref<RuleDialogState | null>(null)
const checked = ref<boolean | null>(null)
const dlgError = ref('')
const findings = ref<CanvasFinding[]>([])
const notice = ref('')

async function openRule(l: Lesson) {
  notice.value = ''
  dlgError.value = ''
  findings.value = []
  checked.value = null
  working.value = true
  try {
    const { graph, version } = await api<CanvasProcessResponse>(`/admin/canvas/process/${encodeURIComponent(data.value!.quyTrinh!)}`)
    // markRaw: a reactive proxy of the graph cannot go through structuredClone in addReasonRow (DataCloneError).
    dlg.value = { l, graph: markRaw(graph), version, names: fieldNames(graph), text: l.proposal!.text, min: String(l.proposal!.amount.min) } as RuleDialogState
  } catch (e) {
    error.value = message(e)
  } finally {
    working.value = false
  }
}
const closeRule = () => { if (!working.value) dlg.value = null }
const edited = () => { checked.value = null; findings.value = []; dlgError.value = '' }

// The patched graph for what the dialog holds, or the error to show.
function patched(): AddReasonRowResult<CanvasGraph> {
  const { l, graph, names, text, min } = dlg.value!
  const p = l.proposal
  const parsed = parseMin(min)
  if (parsed.error) return parsed
  return addReasonRow(graph, { categoryField: p.category.field, category: p.category.id, amountField: p.amount.field, min: parsed.min!, text: text.trim(), labels: names })
}

async function check() {
  dlgError.value = ''
  const out = patched()
  if (out.error) { dlgError.value = out.error; return }
  working.value = true
  try {
    const answer = await api<CanvasCheckResponse>('/admin/canvas/check', { method: 'POST', body: { graph: out.graph, baseVersion: dlg.value!.version } })
    findings.value = answer.findings ?? []
    checked.value = !findings.value.some((f) => f.severity === 'error')
  } catch (e) {
    dlgError.value = message(e)
  } finally {
    working.value = false
  }
}

async function deploy() {
  if (checked.value !== true) return
  const { l, version, text, min } = dlg.value!
  const out = patched()
  if (out.error) { dlgError.value = out.error; return }
  working.value = true
  dlgError.value = ''
  try {
    let answer: { key: string; version: number | null }
    try {
      answer = await api<{ key: string; version: number | null }>('/admin/canvas/deploy', { method: 'POST', body: { graph: out.graph, baseVersion: version } })
    } catch (e) {
      if ((e as ApiError).status === 409) { dlg.value = null; error.value = message(e); await load(data.value!.quyTrinh!); return }
      if ((e as { body?: { findings?: CanvasFinding[] } }).body?.findings?.length) { findings.value = (e as { body: { findings: CanvasFinding[] } }).body.findings; checked.value = false }
      dlgError.value = message(e)
      return
    }
    const key = data.value!.quyTrinh!
    try {
      const { item } = await api<BaiHocMutationResponse>('/bai-hoc/luat', { method: 'POST', body: { quyTrinh: key, ma: l.ma, version: answer.version, text: text.trim(), category: l.proposal.category.id, min: parseMin(min).min } })
      data.value = { ...data.value!, items: data.value!.items.map((x) => (x.ma === item!.ma ? item! : x)) }
      notice.value = `Đã đưa vào sử dụng phiên bản ${answer.version} có luật mới.`
    } catch (e) {
      // The new version is running; only the record of the lesson failed.
      error.value = `Phiên bản ${answer.version} đã đưa vào sử dụng nhưng chưa ghi nhận được vào bài học: ${message(e)}`
      await load(key)
    }
    dlg.value = null
  } finally {
    working.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <UiAlert v-if="notice">{{ notice }}</UiAlert>

    <UiPanel :title="`Bài học từ ${t('hoSo')} bị trả về`" :description="`Lý do lặp lại ở ít nhất 3 ${t('deNghi')} khác nhau trong 12 tháng. Bài học chỉ nhắc ${t('nguoiGui')}, ${t('nguoiDuyet')} vẫn quyết định.`">
      <template v-if="data && data.processes.length > 1" #actions>
        <label :for="`${id}-qt`" class="sr-only">{{ T('quyTrinh') }}</label>
        <UiSelect :id="`${id}-qt`" :model-value="data.quyTrinh as string" :options="data.processes.map((p) => ({ value: p.key, label: p.name || p.key }))"
          class="inline-block w-auto max-w-full" :disabled="working" @update:model-value="load" />
      </template>
      <p v-if="!data && !error" class="text-fog" role="status">Đang tải…</p>
      <p v-else-if="data && !data.processes.length" class="text-fog">Bạn chưa phụ trách {{ t('quyTrinh') }} nào.</p>
      <UiTable v-else-if="data" :columns="columns" :rows="rows" :row-key="'ma'" :empty="`Chưa có lý do nào lặp lại ở 3 ${t('deNghi')} trở lên.`">
        <template #cell-text="{ row }">
          <span class="font-medium">{{ row.text }}</span>
        </template>
        <template #cell-count="{ row }">{{ countLine(row) }}</template>
        <template #cell-units="{ row }"><span class="wrap-anywhere">{{ topLine(row.units) }}</span></template>
        <template #cell-categories="{ row }"><span class="wrap-anywhere">{{ topLine(row.categories) }}</span></template>
        <template #cell-last="{ row }">{{ date(row.last) }}</template>
        <template #cell-state="{ row }">
          <UiBadge :tone="ruleState(row).tone">{{ ruleState(row).text }}</UiBadge>
        </template>
        <template #cell-act="{ row }">
          <div class="flex flex-col items-start gap-1">
            <UiButton v-if="!row.rule" :icon="config.ai ? 'sparkles' : undefined" size="sm" variant="primary" :disabled="working || !!busy" @click="askChange(row)">{{ config.ai ? 'Trợ lý đề xuất sửa' : 'Đề xuất sửa' }}</UiButton>
            <UiButton v-if="canRule(row)" size="sm" :disabled="working || !!busy" @click="openRule(row)">Đưa vào luật</UiButton>
            <UiButton variant="quiet" :disabled="working || !!busy" @click="hide(row, !row.hidden)">{{ row.hidden ? 'Hiện lại' : `Ẩn với ${t('nguoiGui')}` }}</UiButton>
          </div>
        </template>
      </UiTable>
    </UiPanel>

    <UiDialog :open="mounted && !!deXuat" :title="`Đề xuất sửa ${t('quyTrinh')}`" :busy="working" :confirm-label="deXuat?.d.loai === 'luat' ? 'Mở hộp thêm luật' : 'Mở trên khung vẽ'"
      description="Đây chỉ là đề xuất. Bạn xem bản nháp trên khung vẽ, kiểm tra rồi tự đưa vào sử dụng." @close="closeChange" @confirm="openChange">
      <div v-if="deXuat" class="flex flex-col gap-3">
        <div><DauAi v-if="deXuat.d.boi === 'ai'" nhan="AI đề xuất" /><UiBadge v-else tone="neutral">Đề xuất theo quy tắc</UiBadge></div>
        <p class="text-small text-steel wrap-anywhere">Lý do bị trả: "{{ deXuat.l.text }}"</p>
        <p class="font-semibold wrap-anywhere">{{ deXuatChu(deXuat.d) }}</p>
        <p class="text-small wrap-anywhere">{{ deXuat.d.lyDo }}</p>
      </div>
    </UiDialog>

    <UiDialog :open="mounted && !!dlg" title="Đưa bài học vào luật" confirm-label="Đưa vào sử dụng" :busy="working" :confirm-disabled="checked !== true"
      description="Luật thành một dòng của bảng lý do; từ phiên bản mới, kiểm tra trước khi gửi và sàng lọc sẽ nêu lý do này." @close="closeRule" @confirm="deploy">
      <template v-if="dlg">
        <p class="font-semibold wrap-anywhere">{{ ruleWords(dlg.l.proposal, dlg.names) }}</p>
        <p class="text-small text-steel">{{ evidenceLine(dlg.l.proposal) }}</p>
        <UiField :id="`${id}-text`" label="Nội dung lý do" hint="Tối đa 160 ký tự.">
          <input :id="`${id}-text`" v-model="dlg.text" :class="input" maxlength="160" @input="edited" />
        </UiField>
        <UiField :id="`${id}-min`" :label="`${dlg.names[dlg.l.proposal.amount.field] || 'Số tiền'} từ (đồng)`">
          <input :id="`${id}-min`" v-model="dlg.min" :class="input" inputmode="numeric" @input="edited" />
        </UiField>
        <div class="flex flex-wrap items-center gap-3"><UiButton :disabled="working || !dlg.text.trim() || !dlg.min.trim()" @click="check">Kiểm tra</UiButton><small class="text-micro text-fog">Cần kiểm tra không có lỗi trước khi đưa vào sử dụng.</small></div>
        <div aria-live="polite" class="flex flex-col gap-3">
        <UiAlert v-if="dlgError" tone="error">{{ dlgError }}</UiAlert>
        <ul v-if="findings.length" class="flex flex-col gap-1.5">
          <li v-for="(f, k) in findings" :key="k">
            <UiAlert :tone="f.severity === 'error' ? 'error' : 'wait'">{{ f.message }}</UiAlert>
          </li>
        </ul>
        <UiAlert v-else-if="checked">Không có vấn đề nào, có thể đưa vào sử dụng.</UiAlert>
        </div>
      </template>
    </UiDialog>
  </div>
</template>
