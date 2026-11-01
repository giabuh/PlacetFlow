<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issued documents: holders see and download their own; the issuing group sees what it issued and may revoke. -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { kc, api } from '../api.js'
import { t, T } from '../terms.js'
import { RUN, RELOAD } from '../run.js'
import { DOCUMENT_LABEL as STATUS, toneOf } from '../ui/status.js'
import { control } from '../ui/classes.js'
import { toast } from '../ui/toast.js'
import { date } from '../format.js'
import UiPanel from '../ui/UiPanel.vue'
import UiTable from '../ui/UiTable.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiButton from '../ui/UiButton.vue'
import UiDialog from '../ui/UiDialog.vue'
import UiField from '../ui/UiField.vue'
import UiAlert from '../ui/UiAlert.vue'

defineProps({ busy: String })
const run = inject(RUN)
const me = kc.tokenParsed?.preferred_username

const docs = ref([])
const revoking = ref(null) // the document being revoked
const reason = ref('')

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

const revokeError = ref('')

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

const columns = [
  { key: 'doc', label: T('vanBan'), primary: true },
  { key: 'issued', label: 'Ngày cấp' },
  { key: 'expires', label: 'Có giá trị đến' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'action', label: 'Hành động', actions: true },
]

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <UiPanel :title="`${T('vanBan')} đã cấp`" flush>
    <UiTable :columns="columns" :rows="docs" :search="(d) => [d.doc_type_label, d.full_name, d.holder_id]"
      :search-label="`Tìm theo loại ${t('vanBan')}, họ tên, mã…`" :empty="busy ? 'Đang tải…' : `Chưa có ${t('vanBan')} nào.`">
      <template #cell-doc="{ row: d }">
        <div class="flex min-w-0 flex-col gap-1">
          <span class="wrap-anywhere font-medium">{{ d.doc_type_label }}</span>
          <span v-if="d.holder_id !== me" class="text-micro text-fog">{{ d.full_name }} ({{ d.holder_id }})</span>
          <p v-if="d.student_changed && d.can_revoke" class="text-amber">
            {{ T('hoSo') }} của {{ t('nguoiNhan') }} đã thay đổi sau khi cấp (có thể không còn đủ điều kiện): cân nhắc thu hồi.
          </p>
        </div>
      </template>
      <template #cell-issued="{ row: d }">{{ date(d.issued_at) }}</template>
      <template #cell-expires="{ row: d }">{{ date(d.expires_at) }}</template>
      <template #cell-status="{ row: d }"><UiBadge :tone="toneOf('document', d.status)">{{ STATUS[d.status] ?? d.status }}</UiBadge></template>
      <template #cell-action="{ row: d }">
        <UiButton size="sm" :disabled="!!busy" @click="download(d)">Tải PDF</UiButton>
        <UiButton v-if="d.can_revoke" variant="link-danger" :disabled="!!busy" @click="startRevoke(d)">Thu hồi</UiButton>
      </template>
    </UiTable>
  </UiPanel>

  <UiDialog :open="!!revoking" danger :title="`Thu hồi ${t('vanBan')}`"
    :description="revoking ? `${revoking.doc_type_label} — ${revoking.full_name} (${revoking.holder_id})` : ''"
    confirm-label="Xác nhận thu hồi" :confirm-disabled="!reason.trim()" :busy="!!busy" @close="revoking = null" @confirm="revoke">
    <UiAlert v-if="revokeError" tone="error">{{ revokeError }}</UiAlert>
    <UiField id="revoke-reason" label="Lý do thu hồi" required>
      <input id="revoke-reason" v-model="reason" required maxlength="500" :class="control" />
    </UiField>
  </UiDialog>
</template>
