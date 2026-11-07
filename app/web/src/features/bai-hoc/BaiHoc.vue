<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Vướng mắc (formerly Bài học): the reasons reviewers sent requests back for, grouped per process by fixed rules. Reviewers
     of the process read them. The administrator hides a lesson from
     requesters, or turns a lesson that tracks the category and amount fields into a row of the reasons table through the
     canvas check and deploy routes. `initial` is a loaded answer to show first (the render tests feed it). -->
<script setup>
import { computed, markRaw, onMounted, ref, useId } from 'vue'
import { api } from '../../core/api.js'
import { date } from '../../core/format.js'
import { t, T } from '../../core/terms.js'
import { input } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { countLine, evidenceLine, ruleState, topLine } from './lessons.js'
import { addReasonRow, fieldNames, parseMin, ruleWords } from './rule.js'

const props = defineProps({ busy: String, initial: Object })
const id = useId()
const data = ref(props.initial ?? null)
const error = ref('')
const working = ref(false)
// The dialog opens only in a browser (its modal helper needs `document`; the render tests run without one).
const mounted = ref(false)
onMounted(() => { mounted.value = true })

const message = (e) => e?.body?.message || e?.message || 'Chưa thực hiện được, hãy thử lại sau.'

async function load(key) {
  error.value = ''
  try {
    data.value = await api(`/bai-hoc${key ? `?quyTrinh=${encodeURIComponent(key)}` : ''}`)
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
const canRule = (l) => !!l.proposal && !!data.value?.reasonsTable && !l.rule

async function hide(l, an) {
  working.value = true
  error.value = ''
  try {
    const { item } = await api('/bai-hoc/an', { method: 'POST', body: { quyTrinh: data.value.quyTrinh, ma: l.ma, an } })
    data.value = { ...data.value, items: data.value.items.map((x) => (x.ma === item.ma ? item : x)) }
  } catch (e) {
    error.value = message(e)
  } finally {
    working.value = false
  }
}

// The dialog: the rule in words, editable text and minimum, the canvas check, one deploy.
const dlg = ref(null)
const checked = ref(null)
const dlgError = ref('')
const findings = ref([])
const notice = ref('')

async function openRule(l) {
  notice.value = ''
  dlgError.value = ''
  findings.value = []
  checked.value = null
  working.value = true
  try {
    const { graph, version } = await api(`/admin/canvas/process/${encodeURIComponent(data.value.quyTrinh)}`)
    // markRaw: a reactive proxy of the graph cannot go through structuredClone in addReasonRow (DataCloneError).
    dlg.value = { l, graph: markRaw(graph), version, names: fieldNames(graph), text: l.proposal.text, min: String(l.proposal.amount.min) }
  } catch (e) {
    error.value = message(e)
  } finally {
    working.value = false
  }
}
const closeRule = () => { if (!working.value) dlg.value = null }
const edited = () => { checked.value = null; findings.value = []; dlgError.value = '' }

// The patched graph for what the dialog holds, or the error to show.
function patched() {
  const { l, graph, names, text, min } = dlg.value
  const p = l.proposal
  const parsed = parseMin(min)
  if (parsed.error) return parsed
  return addReasonRow(graph, { categoryField: p.category.field, category: p.category.id, amountField: p.amount.field, min: parsed.min, text: text.trim(), labels: names })
}

async function check() {
  dlgError.value = ''
  const out = patched()
  if (out.error) { dlgError.value = out.error; return }
  working.value = true
  try {
    const answer = await api('/admin/canvas/check', { method: 'POST', body: { graph: out.graph, baseVersion: dlg.value.version } })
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
  const { l, version, text, min } = dlg.value
  const out = patched()
  if (out.error) { dlgError.value = out.error; return }
  working.value = true
  dlgError.value = ''
  try {
    let answer
    try {
      answer = await api('/admin/canvas/deploy', { method: 'POST', body: { graph: out.graph, baseVersion: version } })
    } catch (e) {
      if (e.status === 409) { dlg.value = null; error.value = message(e); await load(data.value.quyTrinh); return }
      if (e.body?.findings?.length) { findings.value = e.body.findings; checked.value = false }
      dlgError.value = message(e)
      return
    }
    const key = data.value.quyTrinh
    try {
      const { item } = await api('/bai-hoc/luat', { method: 'POST', body: { quyTrinh: key, ma: l.ma, version: answer.version, text: text.trim(), category: l.proposal.category.id, min: parseMin(min).min } })
      data.value = { ...data.value, items: data.value.items.map((x) => (x.ma === item.ma ? item : x)) }
      notice.value = `Đã triển khai phiên bản ${answer.version} có luật mới.`
    } catch (e) {
      // The new version is running; only the record of the lesson failed.
      error.value = `Phiên bản ${answer.version} đã triển khai nhưng chưa ghi nhận được vào bài học: ${message(e)}`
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
        <UiSelect :id="`${id}-qt`" :model-value="data.quyTrinh" :options="data.processes.map((p) => ({ value: p.key, label: p.name || p.key }))"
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
            <UiButton v-if="canRule(row)" size="sm" :disabled="working || !!busy" @click="openRule(row)">Đưa vào luật</UiButton>
            <UiButton variant="link" :disabled="working || !!busy" @click="hide(row, !row.hidden)">{{ row.hidden ? 'Hiện lại' : `Ẩn với ${t('nguoiGui')}` }}</UiButton>
          </div>
        </template>
      </UiTable>
    </UiPanel>

    <UiDialog :open="mounted && !!dlg" title="Đưa bài học vào luật" confirm-label="Triển khai phiên bản mới" :busy="working" :confirm-disabled="checked !== true"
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
        <div class="flex flex-wrap items-center gap-3"><UiButton :disabled="working || !dlg.text.trim() || !dlg.min.trim()" @click="check">Kiểm tra</UiButton><small class="text-micro text-fog">Cần kiểm tra không có lỗi trước khi triển khai.</small></div>
        <div aria-live="polite" class="flex flex-col gap-3">
        <UiAlert v-if="dlgError" tone="error">{{ dlgError }}</UiAlert>
        <ul v-if="findings.length" class="flex flex-col gap-1.5">
          <li v-for="(f, k) in findings" :key="k">
            <UiAlert :tone="f.severity === 'error' ? 'error' : 'wait'">{{ f.message }}</UiAlert>
          </li>
        </ul>
        <UiAlert v-else-if="checked">Không có vấn đề nào, có thể triển khai.</UiAlert>
        </div>
      </template>
    </UiDialog>
  </div>
</template>
