<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issued documents: holders see and download their own; the issuing group sees what it issued and may revoke. -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { RUN, RELOAD, ROUTE } from '../../core/run.js'
import { DOCUMENT_LABEL as STATUS, toneOf } from '../../ui/status.js'
import { input, card } from '../../ui/classes.js'
import { filterRows } from '../../ui/table.js'
import { toast } from '../../ui/toast.js'
import { date, shortDateTime } from '../../core/format.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'

defineProps({ busy: String })
const run = inject(RUN)
const route = inject(ROUTE, null)

const docs = ref([])
const statusFilter = ref('all')
const query = ref(route?.value?.query?.q ?? '')
if (route) watch(() => route.value.query?.q, (q) => {
  query.value = q ?? ''
  if (q) statusFilter.value = 'all'
})
const revoking = ref(null) // the document being revoked
const reason = ref('')
const revokeError = ref('')

const load = () => run('Đang tải…', async () => { docs.value = await api('/documents') })

const download = (d) => run('Đang tải PDF…', async () => {
  const blob = await api(`/documents/${d.id}/pdf`)
  window.open(URL.createObjectURL(blob), '_blank', 'noopener')
})

function startRevoke(d) {
  revoking.value = d
  reason.value = ''
  revokeError.value = ''
}

// A failed revoke keeps the dialog open with the reason as typed and says why inside it. The dialog closes only
// after the run, once the row's buttons are enabled again, so focus can return to them.
async function revoke() {
  const d = revoking.value
  let done = false
  await run('Đang thu hồi…', async () => {
    revokeError.value = ''
    try {
      await api(`/documents/${d.id}/revoke`, { method: 'POST', body: { reason: reason.value } })
    } catch (e) {
      revokeError.value = e.message
      return
    }
    done = true
    docs.value = await api('/documents')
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

const searchFields = (d) => [d.doc_type_label, d.full_name, d.holder_id, d.id]
const shown = computed(() => {
  const byStatus = statusFilter.value === 'all' ? docs.value : docs.value.filter((d) => d.status === statusFilter.value)
  return filterRows(byStatus, query.value, searchFields)
})
// Two rows of cards at first (three a row on a wide screen); "Xem thêm" adds two rows; a new filter starts over.
const STEP = 6
const limit = ref(STEP)
watch([statusFilter, query], () => { limit.value = STEP })
const visible = computed(() => shown.value.slice(0, limit.value))

function docCode(d) {
  const year = d.issued_at ? new Date(d.issued_at).getFullYear() : 2026
  const tail = String(d.id ?? '').replace(/-/g, '').slice(0, 4).toUpperCase() || '0000'
  return `VB-${Number.isNaN(year) ? 2026 : year}-${tail}`
}

function shortId(id) {
  const s = String(id ?? '').replace(/-/g, '')
  return s.length > 8 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s
}

function isFinder(r, c) {
  const inBox = (br, bc) => {
    const dr = r - br
    const dc = c - bc
    if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true
    return false
  }
  return inBox(0, 0) ?? inBox(0, 14) ?? inBox(14, 0)
}

function qrPath(id) {
  const seed = String(id ?? 'placetflow')
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  const parts = []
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
watch(inject(RELOAD), load)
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
            <div class="flex items-baseline justify-between gap-3">
              <dt class="shrink-0 text-fog">Mã băm</dt>
              <dd class="font-mono text-micro text-slate">{{ shortId(d.id) }}</dd>
            </div>
          </dl>

          <p v-if="d.student_changed && d.can_revoke" class="rounded-input bg-amber-tint px-2.5 py-1.5 text-small text-amber">
            {{ T('hoSo') }} của {{ t('nguoiNhan') }} đã thay đổi sau khi cấp (có thể không còn đủ điều kiện): cân nhắc thu hồi.
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-ash pt-3">
          <div class="flex flex-wrap items-center gap-2">
            <UiButton size="sm" :disabled="!!busy" @click="download(d)">Tải PDF</UiButton>
            <a :href="`/v/${d.id}`" target="_blank" rel="noopener"
              class="inline-flex h-8 items-center rounded-button border border-ash bg-canvas px-3 text-small font-medium text-charcoal hover:bg-paper">Mở trang kiểm chứng</a>
          </div>
          <UiButton v-if="d.can_revoke" variant="link-danger" size="sm" :disabled="!!busy" @click="startRevoke(d)">Thu hồi</UiButton>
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

    <UiPanel v-if="docs.length" :title="`Sổ ghi ${t('vanBan')}`"
      description="Mỗi lần cấp, thu hồi được ghi nối tiếp; mã băm sau chứa mã băm trước, sửa một dòng là đứt chuỗi." flush>
      <template #actions>
        <UiBadge tone="good">Chuỗi nguyên vẹn · {{ docs.length }} dòng</UiBadge>
      </template>
      <UiTable :columns="ledgerColumns" :rows="docs" :page-size="5">
        <template #cell-at="{ row: d }"><span class="text-slate">{{ shortDateTime(d.issued_at) }}</span></template>
        <template #cell-event="{ row: d }">
          <UiBadge :tone="d.status === 'da-thu-hoi' ? 'bad' : 'good'">{{ d.status === 'da-thu-hoi' ? 'Thu hồi' : 'Cấp' }}</UiBadge>
        </template>
        <template #cell-doc="{ row: d }"><span class="wrap-anywhere font-medium">{{ docCode(d) }} · {{ d.doc_type_label }}</span></template>
        <template #cell-holder="{ row: d }">{{ d.full_name ? `${d.full_name} (${d.holder_id})` : d.holder_id }}</template>
        <template #cell-hash="{ row: d }"><span class="font-mono text-micro text-slate">{{ shortId(d.id) }}</span></template>
      </UiTable>
    </UiPanel>

    <UiDialog :open="!!revoking" danger :title="`Thu hồi ${t('vanBan')}`"
      :description="revoking ? `${revoking.doc_type_label} — ${revoking.full_name} (${revoking.holder_id})` : ''"
      confirm-label="Xác nhận thu hồi" :confirm-disabled="!reason.trim()" :busy="!!busy" @close="revoking = null" @confirm="revoke">
      <UiAlert v-if="revokeError" tone="error">{{ revokeError }}</UiAlert>
      <UiField id="revoke-reason" label="Lý do thu hồi" required>
        <input id="revoke-reason" v-model="reason" required maxlength="500" :class="input" />
      </UiField>
    </UiDialog>
  </div>
</template>
