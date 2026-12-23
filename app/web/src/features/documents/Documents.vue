<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issued documents: holders see and download their own; the issuing group sees what it issued and may revoke. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, type PropType } from 'vue'
import type { DocumentListItem, DocumentsListResponse, ReissueDocumentResponse, ReissueField, ReissueFieldsResponse } from '../../../../server/documents/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, RELOAD, ROUTE } from '../../core/run.ts'
import { DOCUMENT_LABEL as STATUS, toneOf } from '../../ui/status.ts'
import { input, card } from '../../ui/classes.ts'
import { filterRows } from '../../ui/table.ts'
import { toast } from '../../ui/toast.ts'
import { date, shortDateTime, dateTime } from '../../core/format.ts'
import { LOAI_THU_HOI, docCode as codeFor } from './thu-hoi.ts'
import BlockedTab from './BlockedTab.vue'
import { useOpenFile } from './open-file.ts'
import { pdfFilename, saveBlob } from './pdf.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'

type DocItem = DocumentListItem & {
  full_name?: string | null
  holder_id?: string | null
  expires_at?: string | null
  revoked_at?: string | null
  revoked_by?: string | null
  revoke_reason?: string | null
  replaces?: string | null
  reissue_note?: string | null
  student_changed?: boolean
}
type ReissueFormField = ReissueField & { name: string }
type ReissueState = { doc: DocItem; fields: ReissueFormField[]; values: Record<string, string | number>; note: string; error: string }
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({ busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const route = inject(ROUTE, null)

const docs = ref<DocItem[]>([])
const statusFilter = ref('all')
const query = ref(route?.value?.query?.q ?? '')
if (route) watch(() => route.value.query?.q, (q) => {
  query.value = q ?? ''
  if (q) statusFilter.value = 'all'
})
const revoking = ref<DocItem | null>(null) // the document being revoked
const loai = ref('')
const ghiChu = ref('')
const revokeError = ref('')
const reissuing = ref<ReissueState | null>(null) // { doc, fields, values, note, error } of the document being re-issued
const byId = computed(() => new Map(docs.value.map((d) => [d.id, d])))
// "<kind>: <note>" as the server writes it; a reason from before the kinds is all note.
const reasonParts = (r: string | null | undefined) => {
  const k = LOAI_THU_HOI.find((x) => r === x || String(r ?? '').startsWith(`${x}: `))
  return k ? { kind: k, note: String(r).slice(k.length + 2) } : { kind: null, note: r ?? '' }
}
const codeOf = (id: string) => (byId.value.get(id) ? docCode(byId.value.get(id)!) : docCode({ id }))

const load = () => run('Đang tải…', async () => { docs.value = await props.callApi<DocumentsListResponse>('/documents') as DocItem[] })

const download = (d: DocItem) => run('Đang tải PDF…', async () => {
  saveBlob(await props.callApi<Blob>(`/documents/${d.id}/pdf`), pdfFilename(d.id, d.issued_at))
})

const { blocked, open } = useOpenFile()
const viewPdf = (d: DocItem) => run('Đang mở PDF…', () => open(d.id, pdfFilename(d.id, d.issued_at), () => props.callApi<Blob>(`/documents/${d.id}/pdf`)))

function startRevoke(d: DocItem) {
  revoking.value = d
  loai.value = ''
  ghiChu.value = ''
  revokeError.value = ''
}

const startReissue = (d: DocItem) => run('Đang mở…', async () => {
  const { fields } = await props.callApi<ReissueFieldsResponse>(`/documents/${d.id}/cap-lai`) as { fields: ReissueFormField[] }
  reissuing.value = { doc: d, fields, values: Object.fromEntries(fields.map((f) => [f.id, f.value as string | number ?? ''])), note: '', error: '' }
})

// As revoke: a refusal (the budget, a field) keeps the dialog open with what was typed.
async function reissue() {
  const r = reissuing.value!
  let made: string | null = null
  await run(`Đang cấp lại ${t('vanBan')}…`, async () => {
    r.error = ''
    try {
      made = (await props.callApi<ReissueDocumentResponse>(`/documents/${r.doc.id}/cap-lai`, { method: 'POST', body: { values: r.values, ghiChu: r.note } })).id
    } catch (e) {
      r.error = (e as Error).message
      return
    }
    docs.value = await props.callApi<DocumentsListResponse>('/documents') as DocItem[]
  })
  if (!made) return
  reissuing.value = null
  toast({ title: `Đã cấp lại ${t('vanBan')}`, message: `${r.doc.doc_type_label} · ${codeOf(made)}` })
}

// A failed revoke keeps the dialog open with the reason as typed and says why inside it. The dialog closes only
// after the run, once the row's buttons are enabled again, so focus can return to them.
async function revoke() {
  const d = revoking.value!
  let done = false
  await run('Đang thu hồi…', async () => {
    revokeError.value = ''
    try {
      await props.callApi(`/documents/${d.id}/revoke`, { method: 'POST', body: { loai: loai.value, ghiChu: ghiChu.value } })
    } catch (e) {
      revokeError.value = (e as Error).message
      return
    }
    done = true
    docs.value = await props.callApi<DocumentsListResponse>('/documents') as DocItem[]
  })
  if (!done) return
  revoking.value = null
  toast({ title: `Đã thu hồi ${t('vanBan')}`, message: d.doc_type_label })
}

const tabs = computed(() => [
  { id: 'all', label: 'Tất cả', count: docs.value.length },
  { id: 'hop-le', label: 'Còn hiệu lực', count: docs.value.filter((d) => d.status === 'hop-le').length },
  { id: 'het-han', label: 'Hết hạn', count: docs.value.filter((d) => d.status === 'het-han').length },
  { id: 'da-thu-hoi', label: 'Đã thu hồi', count: docs.value.filter((d) => d.status === 'da-thu-hoi').length },
])

const searchFields = (d: DocItem) => [d.doc_type_label, d.full_name, d.holder_id, d.id]
const shown = computed(() => {
  const byStatus = statusFilter.value === 'all' ? docs.value : docs.value.filter((d) => d.status === statusFilter.value)
  return filterRows(byStatus, query.value, searchFields)
})
// Two rows of cards at first (three a row on a wide screen); "Xem thêm" adds two rows; a new filter starts over.
const STEP = 6
const limit = ref(STEP)
watch([statusFilter, query], () => { limit.value = STEP })
const visible = computed(() => shown.value.slice(0, limit.value))

const docCode = (d: { id: string; issued_at?: string | null }) => codeFor(d.id, d.issued_at)

function shortId(id: string | null | undefined) {
  const s = String(id ?? '').replace(/-/g, '')
  return s.length > 8 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s
}

function isFinder(r: number, c: number) {
  const inBox = (br: number, bc: number) => {
    const dr = r - br
    const dc = c - bc
    if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true
    return false
  }
  return inBox(0, 0) ?? inBox(0, 14) ?? inBox(14, 0)
}

function qrPath(id: string | null | undefined) {
  const seed = String(id ?? 'placetflow')
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  const parts: string[] = []
  for (let r = 0; r < 21; r++) {
    for (let c = 0; c < 21; c++) {
      if ((r < 8 && c < 8) || (r < 8 && c > 12) || (r > 12 && c < 8)) {
        if (isFinder(r, c)) parts.push(`M${c} ${r}h1v1h-1z`)
        continue
      }
      h = Math.imul(h ^ ((r * 31 + c * 17) & 0xff), 16777619)
      if ((h >>> 3) & 1) parts.push(`M${c} ${r}h1v1h-1z`)
    }
  }
  return parts.join('')
}

const ledgerColumns = [
  { key: 'at', label: 'Lúc' },
  { key: 'event', label: 'Sự kiện' },
  { key: 'doc', label: T('vanBan'), primary: true },
  { key: 'holder', label: T('nguoiNhan') },
  { key: 'hash', label: 'Mã kiểm chứng' },
]

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-1.5" role="tablist" :aria-label="`Lọc ${t('vanBan')}`">
        <button v-for="tab in tabs" :key="tab.id" type="button" role="tab" :aria-selected="statusFilter === tab.id"
          class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-button border px-3 text-body transition-colors"
          :class="statusFilter === tab.id ? 'border-ash bg-canvas font-semibold text-charcoal' : 'border-canvas text-slate hover:bg-paper'"
          @click="statusFilter = tab.id">
          <span>{{ tab.label }}</span>
          <span class="rounded-pill bg-paper px-1.5 py-0.5 text-micro text-fog">{{ tab.count }}</span>
        </button>
      </div>
      <div class="w-full sm:w-72">
        <input v-model="query" type="search" :placeholder="`Tìm theo loại ${t('vanBan')}, họ tên, mã…`"
          :aria-label="`Tìm theo loại ${t('vanBan')}, họ tên, mã…`" :class="input" />
      </div>
    </div>

    <ul v-if="shown.length" class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <li v-for="d in visible" :key="d.id" class="flex flex-col justify-between gap-3 p-4" :class="card">
        <div class="flex flex-col gap-3">
          <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 flex-col gap-1">
              <div><UiBadge :tone="toneOf('document', d.status)">{{ STATUS[d.status] ?? d.status }}</UiBadge></div>
              <span data-doc-title class="mt-1 wrap-anywhere text-title font-semibold text-charcoal"><span>{{ d.doc_type_label }}</span></span>
              <span class="font-mono text-micro text-fog">{{ docCode(d) }}</span>
            </div>
            <svg viewBox="0 0 21 21" class="size-16 shrink-0 rounded-input border border-ash bg-canvas p-1 text-charcoal" fill="currentColor" aria-hidden="true">
              <path :d="qrPath(d.id)" />
            </svg>
          </div>

          <dl class="flex flex-col gap-1.5 text-small">
            <div class="flex items-baseline justify-between gap-3">
              <dt class="shrink-0 text-fog">Cấp cho</dt>
              <dd class="min-w-0 truncate text-right font-medium text-charcoal">{{ d.full_name ? `${d.full_name} · ${d.holder_id}` : d.holder_id }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-3">
              <dt class="shrink-0 text-fog">Ngày cấp</dt>
              <dd class="font-medium text-charcoal">{{ date(d.issued_at) }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-3">
              <dt class="shrink-0 text-fog">Hiệu lực đến</dt>
              <dd class="font-medium text-charcoal">{{ date(d.expires_at) || '—' }}</dd>
            </div>
          </dl>

          <div v-if="d.revoked_at" class="flex flex-col gap-0.5 rounded-input bg-red-tint px-2.5 py-1.5 text-small" data-thu-hoi>
            <span class="text-micro text-red-deep">Thu hồi {{ dateTime(d.revoked_at) }}<template v-if="d.revoked_by"> · bởi {{ d.revoked_by }}</template></span>
            <span v-if="reasonParts(d.revoke_reason).kind" class="font-medium text-charcoal">{{ reasonParts(d.revoke_reason).kind }}</span>
            <span v-if="reasonParts(d.revoke_reason).note" class="wrap-anywhere text-slate">“{{ reasonParts(d.revoke_reason).note }}”</span>
            <span v-if="d.replaced_by" class="text-slate">Đã cấp lại: <a :href="`/v/${d.replaced_by}`" target="_blank" rel="noopener" class="font-mono text-blue hover:underline">{{ codeOf(d.replaced_by) }} →</a></span>
          </div>
          <p v-if="d.replaces" class="wrap-anywhere rounded-input bg-paper px-2.5 py-1.5 text-small text-slate" data-cap-lai>
            Cấp lại thay <a :href="`/v/${d.replaces}`" target="_blank" rel="noopener" class="font-mono text-blue hover:underline">{{ codeOf(d.replaces) }}</a><template v-if="d.reissue_note">: {{ d.reissue_note }}</template>
          </p>

          <p v-if="d.student_changed && d.can_revoke" class="rounded-input bg-amber-tint px-2.5 py-1.5 text-small text-amber">
            {{ T('hoSo') }} của {{ t('nguoiNhan') }} đã thay đổi sau khi cấp (có thể không còn đủ điều kiện): cân nhắc thu hồi.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 border-t border-ash pt-3">
          <UiButton size="sm" variant="primary" :disabled="!!busy" @click="viewPdf(d)">Xem PDF</UiButton>
          <UiButton size="sm" :disabled="!!busy" @click="download(d)">Tải PDF</UiButton>
          <a :href="`/v/${d.id}`" target="_blank" rel="noopener"
            class="inline-flex h-8 items-center rounded-button border border-ash bg-canvas px-2.5 text-small font-medium text-charcoal hover:bg-paper">Mở trang kiểm chứng</a>
          <BlockedTab v-if="blocked?.id === d.id" :url="blocked.url" class="w-full" />
          <details v-if="d.can_revoke || d.can_reissue" class="w-full">
            <summary class="cursor-pointer py-2 text-small font-medium text-steel">Quản lý hiệu lực</summary>
            <UiButton v-if="d.can_revoke" class="ml-auto" variant="link-danger" size="sm" :disabled="!!busy" @click="startRevoke(d)">Thu hồi</UiButton>
            <UiButton v-if="d.can_reissue" class="ml-auto" size="sm" :disabled="!!busy" @click="startReissue(d)">Cấp lại</UiButton>
          </details>
        </div>
      </li>
    </ul>

    <div v-if="shown.length > STEP" class="flex flex-wrap items-center justify-center gap-3">
      <span class="text-small text-fog">Đang hiện {{ visible.length }} / {{ shown.length }} {{ t('vanBan') }}</span>
      <UiButton v-if="visible.length < shown.length" size="sm" @click="limit += STEP">Xem thêm {{ Math.min(STEP, shown.length - visible.length) }}</UiButton>
      <UiButton v-if="visible.length < shown.length" size="sm" variant="link" @click="limit = shown.length">Hiện tất cả</UiButton>
      <UiButton v-else size="sm" variant="link" @click="limit = STEP">Thu gọn</UiButton>
    </div>

    <UiPanel v-if="!shown.length" :title="`${T('vanBan')} đã cấp`">
      <p class="text-fog">{{ busy ? 'Đang tải…' : docs.length ? `Không có ${t('vanBan')} nào khớp bộ lọc.` : `Chưa có ${t('vanBan')} nào.` }}</p>
    </UiPanel>

    <details v-if="docs.length" class="rounded-card border border-ash bg-canvas">
      <summary class="cursor-pointer p-4 text-body font-semibold">Sổ ghi {{ t('vanBan') }} · {{ docs.length }}</summary>
      <UiTable :columns="ledgerColumns" :rows="docs" :page-size="5">
        <template #cell-at="{ row: d }"><span class="text-slate">{{ shortDateTime(d.issued_at) }}</span></template>
        <template #cell-event="{ row: d }">
          <UiBadge :tone="d.status === 'da-thu-hoi' ? 'bad' : 'good'">{{ d.status === 'da-thu-hoi' ? 'Thu hồi' : 'Cấp' }}</UiBadge>
        </template>
        <template #cell-doc="{ row: d }"><span class="wrap-anywhere font-medium">{{ docCode(d) }} · {{ d.doc_type_label }}</span></template>
        <template #cell-holder="{ row: d }">{{ d.full_name ? `${d.full_name} (${d.holder_id})` : d.holder_id }}</template>
        <template #cell-hash="{ row: d }"><span class="font-mono text-micro text-slate">{{ shortId(d.id) }}</span></template>
      </UiTable>
    </details>

    <UiDialog :open="!!revoking" danger :title="`Thu hồi ${t('vanBan')}`"
      :description="revoking ? `${revoking.doc_type_label} — ${revoking.full_name} (${revoking.holder_id})` : ''"
      confirm-label="Xác nhận thu hồi" :confirm-disabled="!loai || !ghiChu.trim()" :busy="!!busy" @close="revoking = null" @confirm="revoke">
      <UiAlert v-if="revokeError" tone="error">{{ revokeError }}</UiAlert>
      <fieldset class="flex flex-col gap-1.5">
        <legend class="mb-1 text-small font-medium text-charcoal">Loại lý do <span class="text-red">*</span> <span class="font-normal text-fog">(hiện trên trang kiểm chứng)</span></legend>
        <label v-for="k in LOAI_THU_HOI" :key="k" class="flex cursor-pointer items-center gap-2 text-body text-charcoal">
          <input v-model="loai" type="radio" name="loai-thu-hoi" :value="k" class="accent-blue" /> {{ k }}
        </label>
      </fieldset>
      <UiField id="revoke-note" label="Ghi chú nội bộ (không công khai)" required>
        <input id="revoke-note" v-model="ghiChu" required maxlength="400" :class="input" />
      </UiField>
    </UiDialog>

    <UiDialog :open="!!reissuing" :title="`Cấp lại ${t('vanBan')}`"
      :description="reissuing ? `${reissuing.doc.doc_type_label} — ${codeOf(reissuing.doc.id)}: sửa mục sai rồi cấp. Không chạy lại các bước duyệt; số tiền không được tăng.` : ''"
      :confirm-label="`Cấp lại ${t('vanBan')}`" :confirm-disabled="!reissuing?.note.trim()" :busy="!!busy" @close="reissuing = null" @confirm="reissue">
      <template v-if="reissuing">
        <UiAlert v-if="reissuing.error" tone="error">{{ reissuing.error }}</UiAlert>
        <UiField v-for="f in reissuing.fields" :id="`cap-lai-${f.id}`" :key="f.id" :label="f.name" :required="f.required">
          <select v-if="f.type === 'enum'" :id="`cap-lai-${f.id}`" v-model="reissuing.values[f.id]" :class="input">
            <option v-for="o in f.enumValues" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select>
          <input v-else :id="`cap-lai-${f.id}`" v-model="reissuing.values[f.id]" :type="f.type === 'long' ? 'number' : f.type === 'date' ? 'date' : 'text'" :class="input" />
        </UiField>
        <!-- Not cap-lai-*: those ids are the form's own fields, and a form may have one named "note". -->
        <UiField id="ly-do-cap-lai" label="Lý do cấp lại (ghi vào sổ)" required>
          <input id="ly-do-cap-lai" v-model="reissuing.note" required maxlength="300" :class="input" />
        </UiField>
      </template>
    </UiDialog>
  </div>
</template>
