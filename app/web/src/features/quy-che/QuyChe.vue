<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Quy chế (spec 4, C5): the internal regulations, split into Điều; each Điều with the rules and steps that enforce it, a
     person confirming every link; the Điều nobody enforces; and "Đăng phiên bản mới", which ends on the comparison with
     the processes the change affects. The leadership sees the same page read-only. -->
<script setup>
import { ref, computed, inject, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.js'
import { RUN } from '../../core/run.js'
import { date } from '../../core/format.js'
import { t, T } from '../../core/terms.js'
import { toast } from '../../ui/toast.js'
import { input, textarea } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { linkChip, statusLabel, statusTone, compareLine, changedOf, keptCount, unenforcedText, shownLinks, needsConfirm, registerBody, registerGap } from './quy-che.js'

const props = defineProps({ userRoles: { type: Array, default: () => [] }, busy: String })
const run = inject(RUN)
const canEdit = computed(() => props.userRoles.includes('quan-tri-quy-trinh'))
let alive = true
onBeforeUnmount(() => { alive = false })

const items = ref(null)
const policy = ref(null) // the answer of GET /api/quy-che/:ma
const compare = ref(null) // { tu, den, dieu } of GET .../so-sanh
const error = ref('')

const listColumns = [
  { key: 'ten', label: 'Quy chế', primary: true },
  { key: 'phienBan', label: 'Phiên bản' },
  { key: 'soDieu', label: 'Số điều' },
  { key: 'chuaThucThi', label: 'Chưa có luật thực thi' },
  { key: 'at', label: 'Cập nhật' },
  { key: 'actions', label: 'Thao tác', actions: true },
]

async function loadList() {
  try { items.value = (await api('/quy-che')).items } catch (e) { error.value = e.message; items.value = [] }
}
const open = (ma, phienBan) => run('Đang tải…', async () => {
  error.value = ''
  try {
    const q = phienBan ? `?phienBan=${phienBan}` : ''
    const found = await api(`/quy-che/${encodeURIComponent(ma)}${q}`)
    if (!alive) return
    policy.value = found
    compare.value = null
  } catch (e) { error.value = e.message }
})
const back = () => { policy.value = null; compare.value = null; form.value = null; loadList() }
onMounted(loadList)

// --- the comparison view ---
const showCompare = (tu) => run('Đang so sánh…', async () => {
  error.value = ''
  try { compare.value = await api(`/quy-che/${encodeURIComponent(policy.value.ma)}/so-sanh${tu ? `?tu=${tu}` : ''}`) } catch (e) { error.value = e.message }
})
const changed = computed(() => (compare.value ? changedOf(compare.value.dieu) : []))
const latest = computed(() => policy.value && policy.value.phienBan === Math.max(...policy.value.phienBans))

// --- register a regulation or a new version ---
const form = ref(null) // { ten, ma, text, file }
const formError = ref('')
const openForm = () => { form.value = { ten: policy.value?.ten ?? '', ma: policy.value?.ma ?? '', text: '', file: null }; formError.value = '' }
const gap = computed(() => (form.value ? registerGap({ ten: form.value.ten, text: form.value.text, hasFile: !!form.value.file }) : ''))
const pick = (event) => { form.value.file = event.target.files[0] ?? null }

const send = () => run('Đang đăng…', async () => {
  formError.value = ''
  try {
    let fileKey
    if (form.value.file) {
      const file = form.value.file
      fileKey = (await api('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })).key
    }
    const done = await api('/quy-che', { method: 'POST', body: registerBody({ ...form.value, fileKey }) })
    if (!alive) return
    form.value = null
    if (!done.moi) toast({ title: 'Nội dung không đổi so với phiên bản mới nhất' })
    await open(done.ma)
    if (done.moi && done.soSanh) await showCompare(done.phienBan - 1)
    else if (done.moi) toast({ title: `Đã đăng phiên bản ${done.phienBan}` })
  } catch (e) {
    formError.value = e.message
  }
})

// --- links ---
const reload = () => open(policy.value.ma, policy.value.phienBan)
const sendLink = (ref_, l, trangThai) => run('Đang lưu…', async () => {
  try {
    await api(`/quy-che/${encodeURIComponent(policy.value.ma)}/lien-ket`, { method: 'POST', body: { ref: ref_, loai: l.loai, quyTrinh: l.quyTrinh, dich: l.dich, trangThai } })
  } catch (e) { toast({ title: e.message, tone: 'bad' }); return }
  await reload()
})
const propose = (ref_) => run('Đang đề xuất…', async () => {
  try {
    await api(`/quy-che/${encodeURIComponent(policy.value.ma)}/de-xuat`, { method: 'POST', body: { ref: ref_ } })
  } catch (e) { toast({ title: e.message, tone: 'bad' }); return }
  await reload()
})

// "Thêm liên kết": a managed process, then one of its rows or steps.
const adding = ref(null) // { ref, processes, quyTrinh, candidates, id }
const addError = ref('')
const startAdd = (ref_) => run('Đang tải…', async () => {
  addError.value = ''
  try {
    const processes = await api('/admin/processes')
    adding.value = { ref: ref_, processes, quyTrinh: '', candidates: [], id: '' }
  } catch (e) { toast({ title: e.message, tone: 'bad' }) }
})
const pickProcess = (key) => run('Đang tải…', async () => {
  adding.value = { ...adding.value, quyTrinh: key, candidates: [], id: '' }
  try { adding.value = { ...adding.value, candidates: (await api(`/quy-che/ung-vien?quyTrinh=${encodeURIComponent(key)}`)).items } } catch (e) { addError.value = e.message }
})
const chosen = computed(() => adding.value?.candidates.find((c) => c.id === adding.value.id))
const confirmAdd = () => run('Đang lưu…', async () => {
  const c = chosen.value
  try {
    await api(`/quy-che/${encodeURIComponent(policy.value.ma)}/lien-ket`, { method: 'POST', body: { ref: adding.value.ref, loai: c.loai, quyTrinh: c.quyTrinh, dich: c.dich, trangThai: 'dong-y' } })
  } catch (e) { addError.value = e.message; return }
  adding.value = null
  await reload()
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>

    <!-- the registration form, for a first regulation or a new version -->
    <UiPanel v-if="form" :title="policy ? `Đăng phiên bản mới của ${policy.ten}` : 'Đăng quy chế'"
      description="Dán nội dung hoặc chọn tệp PDF có chữ. Hệ thống tách theo Điều; chưa có liên kết nào được áp dụng khi bạn chưa xác nhận.">
      <div class="flex flex-col gap-4">
        <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
        <div class="grid gap-3 md:grid-cols-2">
          <UiField id="qc-ten" label="Tên quy chế" required>
            <input id="qc-ten" v-model="form.ten" :class="input" maxlength="200" :disabled="!!policy" />
          </UiField>
          <UiField v-if="!policy" id="qc-ma" label="Mã" hint="Để trống để lấy theo tên.">
            <input id="qc-ma" v-model="form.ma" :class="input" maxlength="60" placeholder="vd: quy-che-chi-tieu" />
          </UiField>
        </div>
        <UiField id="qc-text" label="Nội dung" hint="Mỗi Điều bắt đầu bằng 'Điều 1.', khoản bằng '1.'.">
          <textarea id="qc-text" v-model="form.text" :class="textarea" rows="10" maxlength="200000" :disabled="!!form.file"></textarea>
        </UiField>
        <UiField id="qc-file" label="Hoặc tệp PDF" hint="PDF quét ảnh chưa đọc được: hãy dán nội dung.">
          <input id="qc-file" type="file" accept="application/pdf" :class="input" @change="pick" />
        </UiField>
      </div>
      <template #footer>
        <small class="text-micro text-fog">{{ gap }}</small>
        <div class="flex flex-wrap gap-2">
          <UiButton :disabled="!!busy" @click="form = null">Hủy</UiButton>
          <UiButton variant="primary" :disabled="!!gap || !!busy" @click="send">Đăng</UiButton>
        </div>
      </template>
    </UiPanel>

    <!-- the list -->
    <UiPanel v-else-if="!policy" flush title="Quy chế nội bộ" description="Mỗi Điều được nối với dòng luật hoặc bước duyệt thực thi nó, do một người xác nhận.">
      <template v-if="canEdit" #actions>
        <UiButton variant="primary" :disabled="!!busy" @click="openForm">Đăng quy chế</UiButton>
      </template>
      <UiTable :columns="listColumns" :rows="items ?? []" row-key="ma" :page-size="20" :empty="items ? 'Chưa đăng quy chế nào.' : 'Đang tải…'">
        <template #cell-chuaThucThi="{ row }">
          <UiBadge :tone="row.chuaThucThi ? 'wait' : 'good'">{{ row.chuaThucThi ? `${row.chuaThucThi} điều` : 'Không có' }}</UiBadge>
        </template>
        <template #cell-at="{ row }">{{ date(row.at) }}</template>
        <template #cell-actions="{ row }">
          <UiButton variant="link" :disabled="!!busy" :aria-label="`Mở ${row.ten}`" @click="open(row.ma)">Mở</UiButton>
        </template>
      </UiTable>
    </UiPanel>

    <!-- the comparison of a new version with the one before -->
    <template v-else-if="compare">
      <UiPanel :title="`${policy.ten}: phiên bản ${compare.tu} sang ${compare.den}`"
        :description="`${changed.length} điều thay đổi, ${keptCount(compare.dieu)} điều giữ nguyên.`">
        <template #actions>
          <UiButton variant="primary" :disabled="!!busy" @click="compare = null">Xem quy chế</UiButton>
        </template>
        <ul v-if="changed.length" class="flex flex-col gap-3">
          <li v-for="d in changed" :key="d.ref" class="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
            <UiBadge :tone="statusTone(d.status)" class="shrink-0">{{ statusLabel(d.status) }}</UiBadge>
            <span class="min-w-0 wrap-anywhere"><b class="font-medium">{{ d.tieuDe }}</b> · {{ compareLine(d) }}</span>
          </li>
        </ul>
        <p v-else class="text-fog">Không có Điều nào thay đổi.</p>
      </UiPanel>
    </template>

    <!-- one regulation -->
    <template v-else>
      <UiPanel :title="policy.ten" :description="`Phiên bản ${policy.phienBan} · ${unenforcedText(policy.dieu.length, policy.chuaThucThi.length)}`">
        <template #actions>
          <UiButton :disabled="!!busy" @click="back">Về danh sách</UiButton>
          <UiButton v-if="policy.phienBan > 1" :disabled="!!busy" @click="showCompare(policy.phienBan - 1)">So sánh với bản trước</UiButton>
          <UiButton v-if="canEdit && latest" variant="primary" :disabled="!!busy" @click="openForm">Đăng phiên bản mới</UiButton>
        </template>
        <label v-if="policy.phienBans.length > 1" class="flex max-w-xs flex-col gap-1.5 text-small font-medium">
          Phiên bản
          <select :class="input" :value="policy.phienBan" :disabled="!!busy" @change="open(policy.ma, $event.target.value)">
            <option v-for="n in policy.phienBans" :key="n" :value="n">Phiên bản {{ n }}</option>
          </select>
        </label>
      </UiPanel>

      <UiPanel title="Chưa có luật thực thi" description="Những Điều chưa có dòng luật hoặc bước duyệt nào được xác nhận là thực thi.">
        <p v-if="!policy.chuaThucThi.length" class="text-fog">Mọi Điều đều đã có luật thực thi.</p>
        <ul v-else class="flex flex-wrap gap-2">
          <li v-for="r in policy.chuaThucThi" :key="r"><UiBadge tone="wait">{{ r }}</UiBadge></li>
        </ul>
      </UiPanel>

      <UiPanel v-for="d in policy.dieu" :key="d.ref" :title="`${d.ref}. ${d.tieuDe}`">
        <p v-if="d.noiDung" class="whitespace-pre-line text-body text-steel wrap-anywhere">{{ d.noiDung }}</p>
        <ul v-if="shownLinks(d.lienKet).length" class="mt-3 flex flex-col gap-3">
          <li v-for="l in shownLinks(d.lienKet)" :key="`${l.loai}|${l.quyTrinh}|${l.dich}`" class="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
            <UiBadge :tone="linkChip(l).tone" class="shrink-0">{{ linkChip(l).text }}</UiBadge>
            <span class="min-w-0 flex-1 wrap-anywhere">
              <span class="block"><b class="font-medium">{{ l.quyTrinhTen }}</b> · {{ l.nhan }}</span>
              <span v-if="l.lyDo" class="block text-small text-fog">{{ l.nguon === 'ai' ? 'AI: ' : '' }}{{ l.lyDo }}</span>
            </span>
            <span v-if="canEdit && latest && needsConfirm(l)" class="flex shrink-0 gap-2">
              <UiButton variant="link" :disabled="!!busy" :aria-label="`Xác nhận liên kết ${d.ref} với ${l.nhan}`" @click="sendLink(d.ref, l, 'dong-y')">{{ l.trangThai === 'dong-y' ? 'Xác nhận lại' : 'Xác nhận' }}</UiButton>
              <UiButton variant="link" :disabled="!!busy" :aria-label="`Từ chối liên kết ${d.ref} với ${l.nhan}`" @click="sendLink(d.ref, l, 'tu-choi')">Từ chối</UiButton>
            </span>
          </li>
        </ul>
        <p v-else class="mt-3 text-small text-fog">Chưa có liên kết nào.</p>
        <div v-if="canEdit && latest" class="mt-3 flex flex-wrap gap-2">
          <UiButton :disabled="!!busy" :aria-label="`Đề xuất liên kết cho ${d.ref}`" @click="propose(d.ref)">Đề xuất liên kết</UiButton>
          <UiButton variant="link" :disabled="!!busy" :aria-label="`Thêm liên kết cho ${d.ref}`" @click="startAdd(d.ref)">Thêm liên kết</UiButton>
        </div>
      </UiPanel>
    </template>

    <UiDialog :open="!!adding" :title="`Thêm liên kết cho ${adding?.ref ?? ''}`" confirm-label="Xác nhận liên kết" :busy="!!busy" :confirm-disabled="!chosen"
      description="Chọn dòng luật hoặc bước duyệt thực thi Điều này; liên kết có hiệu lực ngay khi bạn xác nhận." @close="adding = null" @confirm="confirmAdd">
      <div v-if="adding" class="flex flex-col gap-3">
        <UiAlert v-if="addError" tone="error">{{ addError }}</UiAlert>
        <UiField id="qc-qt" :label="T('quyTrinh')" required>
          <select id="qc-qt" :class="input" :value="adding.quyTrinh" @change="pickProcess($event.target.value)">
            <option value="" disabled>Chọn {{ t('quyTrinh') }}</option>
            <option v-for="p in adding.processes" :key="p.key" :value="p.key">{{ p.name || p.key }}</option>
          </select>
        </UiField>
        <UiField v-if="adding.quyTrinh" id="qc-uv" label="Dòng luật hoặc bước duyệt" required>
          <select id="qc-uv" :class="input" :value="adding.id" @change="adding.id = $event.target.value">
            <option value="" disabled>Chọn một mục</option>
            <option v-for="c in adding.candidates" :key="c.id" :value="c.id">{{ c.label }}</option>
          </select>
        </UiField>
      </div>
    </UiDialog>
  </div>
</template>
