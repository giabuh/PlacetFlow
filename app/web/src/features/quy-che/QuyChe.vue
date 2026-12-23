<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Quy chế (spec 4, C5): the internal regulations, split into Điều; each Điều with the rules and steps that enforce it, a
     person confirming every link; the Điều nobody enforces; and "Đăng phiên bản mới", which ends on the comparison with
     the processes the change affects. The leadership sees the same page read-only. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import type { QuyCheDetailResponse, QuyCheLienKetListResponse, QuyCheLinkView, QuyCheListResponse, QuyCheSaveResponse, QuyCheSoSanhResponse, QuyCheUngVienResponse } from '../../../../server/ekg/types.ts'
import type { AdminProcessesResponse } from '../../../../server/workflow/types.ts'
import type { UploadFileResponse } from '../../../../server/requests/types.ts'
import { api } from '../../core/api.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { date } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { input, textarea } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiSelect from '../../ui/UiSelect.vue'
import MoPhong from './MoPhong.vue'
import { linkChip, statusLabel, statusTone, compareLine, changedOf, keptCount, unenforcedText, shownLinks, needsConfirm, registerBody, registerGap } from './quy-che.ts'

type RegisterForm = { ten: string; ma: string; text: string; file: File | null }
type AddingState = { ref: string; processes: AdminProcessesResponse; quyTrinh: string; candidates: QuyCheUngVienResponse['items']; id: string }

// `start` opens the page on a regulation at once (the page's tests; a screen opens one with a click).
const props = defineProps({ userRoles: { type: Array as PropType<string[]>, default: () => [] }, busy: String, start: Object as PropType<QuyCheDetailResponse | null> })
const run = inject(RUN)!
const canEdit = computed(() => props.userRoles.includes('quan-tri-quy-trinh'))
let alive = true
onBeforeUnmount(() => { alive = false })

const items = ref<QuyCheListResponse['items'] | null>(null)
const policy = ref<QuyCheDetailResponse | null>(props.start ?? null) // the answer of GET /api/quy-che/:ma
const compare = ref<QuyCheSoSanhResponse | null>(null) // { tu, den, dieu } of GET .../so-sanh
const simulating = ref<string | null>(null) // the ref of the clause whose simulation frame is open
const error = ref('')

// One persistent polite region says what an action did; the heading of the new view takes the focus (as HoiDap.vue does).
const say = ref('')
const head = ref<HTMLElement | null>(null)
const headText = computed(() => (compare.value ? `${policy.value!.ten}: phiên bản ${compare.value.tu} sang ${compare.value.den}` : policy.value ? `${policy.value.ten}, phiên bản ${policy.value.phienBan}` : form.value ? 'Đăng quy chế' : 'Quy chế nội bộ'))
const focusHead = async () => { await nextTick(); head.value?.focus() }
const idOf = (ref_: string) => `qc-links-${String(ref_).replace(/\W/g, '_')}`
const focusLinks = async (ref_: string) => { await nextTick(); document.getElementById(idOf(ref_))?.focus() }

const listColumns = [
  { key: 'ten', label: 'Quy chế', primary: true },
  { key: 'phienBan', label: 'Phiên bản' },
  { key: 'soDieu', label: 'Số điều' },
  { key: 'chuaThucThi', label: 'Chưa có luật thực thi' },
  { key: 'at', label: 'Cập nhật' },
  { key: 'actions', label: 'Thao tác', actions: true },
]

async function loadList() {
  try { items.value = (await api<QuyCheListResponse>('/quy-che')).items } catch (e) { error.value = (e as Error).message; items.value = [] }
}
const versionOptions = computed(() => (policy.value?.phienBans ?? []).map((n) => ({ value: n, label: `Phiên bản ${n}` })))
const processOptions = computed(() => [{ value: '', label: `Chọn ${t('quyTrinh')}`, disabled: true }, ...(adding.value?.processes ?? []).map((p) => ({ value: p.key, label: p.name || p.key }))])
const candidateOptions = computed(() => [{ value: '', label: 'Chọn một mục', disabled: true }, ...(adding.value?.candidates ?? []).map((c) => ({ value: c.id, label: c.label }))])
const open = (ma: string, phienBan?: number | string, focus = true) => run('Đang tải…', async () => {
  error.value = ''
  try {
    const q = phienBan ? `?phienBan=${phienBan}` : ''
    const found = await api<QuyCheDetailResponse>(`/quy-che/${encodeURIComponent(ma)}${q}`)
    if (!alive) return
    policy.value = found
    compare.value = null
    simulating.value = null
  } catch (e) { error.value = (e as Error).message; return }
  if (focus) { say.value = `Đã mở ${policy.value.ten}, phiên bản ${policy.value.phienBan}`; await focusHead() }
})
const back = async () => { policy.value = null; compare.value = null; form.value = null; loadList(); say.value = 'Đã về danh sách quy chế'; await focusHead() }
onMounted(() => { if (!policy.value) loadList() })
// The top bar's "Làm mới": the open regulation, else the list.
watch(inject(RELOAD)!, () => (policy.value ? open(policy.value.ma, policy.value.phienBan, false) : loadList()))

// --- the comparison view ---
const showCompare = (tu?: number) => run('Đang so sánh…', async () => {
  error.value = ''
  try { compare.value = await api<QuyCheSoSanhResponse>(`/quy-che/${encodeURIComponent(policy.value!.ma)}/so-sanh${tu ? `?tu=${tu}` : ''}`) } catch (e) { error.value = (e as Error).message; return }
  say.value = `So sánh phiên bản ${compare.value.tu} với ${compare.value.den}: ${changedOf(compare.value.dieu).length} điều thay đổi`
  await focusHead()
})
const changed = computed(() => (compare.value ? changedOf(compare.value.dieu) : []))
const latest = computed(() => policy.value && policy.value.phienBan === Math.max(...policy.value.phienBans))

// --- register a regulation or a new version ---
const form = ref<RegisterForm | null>(null) // { ten, ma, text, file }
const formError = ref('')
const openForm = async () => { form.value = { ten: policy.value?.ten ?? '', ma: policy.value?.ma ?? '', text: '', file: null }; formError.value = ''; await focusHead() }
const gap = computed(() => (form.value ? registerGap({ ten: form.value.ten, text: form.value.text, hasFile: !!form.value.file }) : ''))
const pick = (event: Event) => { form.value!.file = (event.target as HTMLInputElement).files![0] ?? null }

const send = () => run('Đang đăng…', async () => {
  formError.value = ''
  try {
    let fileKey: string | undefined
    if (form.value!.file) {
      const file = form.value!.file
      fileKey = (await api<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })).key
    }
    const done = await api<QuyCheSaveResponse>('/quy-che', { method: 'POST', body: registerBody({ ...form.value!, fileKey }) })
    if (!alive) return
    form.value = null
    if (!done.moi) toast({ title: 'Nội dung không đổi so với phiên bản mới nhất' })
    await open(done.ma)
    if (done.moi && done.soSanh) await showCompare(done.phienBan - 1)
    else if (done.moi) { toast({ title: `Đã đăng phiên bản ${done.phienBan}` }); say.value = `Đã đăng phiên bản ${done.phienBan}` }
  } catch (e) {
    formError.value = (e as Error).message
  }
})

// --- links ---
const reload = () => open(policy.value!.ma, policy.value!.phienBan, false)
const fail = (e: unknown) => { say.value = (e as Error).message; toast({ title: (e as Error).message, tone: 'bad' }) }
const sendLink = (ref_: string, l: QuyCheLinkView, trangThai: string) => run('Đang lưu…', async () => {
  try {
    await api(`/quy-che/${encodeURIComponent(policy.value!.ma)}/lien-ket`, { method: 'POST', body: { ref: ref_, loai: l.loai, quyTrinh: l.quyTrinh, dich: l.dich, trangThai } })
  } catch (e) { fail(e); return }
  await reload()
  say.value = trangThai === 'dong-y' ? `Đã xác nhận liên kết của ${ref_}` : `Đã từ chối liên kết của ${ref_}`
  await focusLinks(ref_)
})
const NO_PROPOSAL = 'Chưa tìm được dòng luật hay bước nào khớp với Điều này'
const propose = (ref_: string) => run('Đang đề xuất…', async () => {
  let found: QuyCheLienKetListResponse
  try {
    found = await api<QuyCheLienKetListResponse>(`/quy-che/${encodeURIComponent(policy.value!.ma)}/de-xuat`, { method: 'POST', body: { ref: ref_ } })
  } catch (e) { fail(e); return }
  await reload()
  const n = found.lienKet.filter((l) => l.trangThai === 'de-xuat').length
  say.value = n ? `Đã đề xuất ${n} liên kết cho ${ref_}, hãy xác nhận hoặc từ chối` : NO_PROPOSAL
  if (!n) toast({ title: NO_PROPOSAL })
  await focusLinks(ref_)
})

// "Thêm liên kết": a managed process, then one of its rows or steps.
const adding = ref<AddingState | null>(null) // { ref, processes, quyTrinh, candidates, id }
const addError = ref('')
const startAdd = (ref_: string) => run('Đang tải…', async () => {
  addError.value = ''
  try {
    const processes = await api<AdminProcessesResponse>('/admin/processes')
    picked++
    adding.value = { ref: ref_, processes, quyTrinh: '', candidates: [], id: '' }
  } catch (e) { toast({ title: (e as Error).message, tone: 'bad' }) }
})
// The latest pick wins: a slower answer for an earlier process is dropped, so the options always belong to the selected one.
let picked = 0
const pickProcess = (key: string) => run('Đang tải…', async () => {
  const mine = ++picked
  addError.value = ''
  adding.value = { ...adding.value!, quyTrinh: key, candidates: [], id: '' }
  try {
    const { items } = await api<QuyCheUngVienResponse>(`/quy-che/ung-vien?quyTrinh=${encodeURIComponent(key)}`)
    if (mine === picked && adding.value) adding.value = { ...adding.value, candidates: items }
  } catch (e) {
    if (mine === picked) addError.value = (e as Error).message
  }
})
const chosen = computed(() => adding.value?.candidates.find((c) => c.id === adding.value!.id && c.quyTrinh === adding.value!.quyTrinh))
const confirmAdd = () => run('Đang lưu…', async () => {
  const c = chosen.value!
  try {
    await api(`/quy-che/${encodeURIComponent(policy.value!.ma)}/lien-ket`, { method: 'POST', body: { ref: adding.value!.ref, loai: c.loai, quyTrinh: c.quyTrinh, dich: c.dich, trangThai: 'dong-y' } })
  } catch (e) { addError.value = (e as Error).message; return }
  const ref_ = adding.value!.ref
  adding.value = null
  picked++
  await reload()
  say.value = `Đã thêm liên kết cho ${ref_}`
  await focusLinks(ref_)
})
const titleOf = (d: QuyCheDetailResponse['dieu'][number]) => (d.tieuDe ? `${d.ref}. ${d.tieuDe}` : d.ref)
</script>

<template>
  <div class="flex flex-col gap-4">
    <h2 ref="head" tabindex="-1" class="sr-only">{{ headText }}</h2>
    <p class="sr-only" role="status" aria-live="polite">{{ say }}</p>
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
          <UiButton variant="quiet" :disabled="!!busy" :aria-label="`Mở ${row.ten}`" @click="open(row.ma)">Mở</UiButton>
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
            <span class="min-w-0 wrap-anywhere"><template v-if="d.tieuDe"><b class="font-medium">{{ d.tieuDe }}</b> · </template>{{ compareLine(d) }}</span>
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
          <UiButton v-if="latest && policy.phienBan > 1" :disabled="!!busy" @click="showCompare(policy.phienBan - 1)">So sánh với bản trước</UiButton>
          <UiButton v-if="canEdit && latest" variant="primary" :disabled="!!busy" @click="openForm">Đăng phiên bản mới</UiButton>
        </template>
        <div v-if="policy.phienBans.length > 1" class="flex max-w-xs flex-col gap-1.5 text-small font-medium">
          <label for="qc-version">Phiên bản</label>
          <UiSelect id="qc-version" :model-value="policy.phienBan" :options="versionOptions" :disabled="!!busy" @update:model-value="(v) => open((policy as QuyCheDetailResponse).ma, v)" />
        </div>
      </UiPanel>

      <UiPanel title="Chưa có luật thực thi" description="Những Điều chưa có dòng luật hoặc bước duyệt nào được xác nhận là thực thi.">
        <p v-if="!policy.chuaThucThi.length" class="text-fog">Mọi Điều đều đã có luật thực thi.</p>
        <ul v-else class="flex flex-wrap gap-2">
          <li v-for="r in policy.chuaThucThi" :key="r"><UiBadge tone="wait">{{ r }}</UiBadge></li>
        </ul>
      </UiPanel>

      <UiPanel v-for="d in policy.dieu" :key="d.ref" :title="titleOf(d)">
        <p v-if="d.noiDung" class="whitespace-pre-line text-body text-steel wrap-anywhere">{{ d.noiDung }}</p>
        <div :id="idOf(d.ref)" tabindex="-1" class="mt-3 outline-none" :aria-label="`Liên kết của ${d.ref}`">
        <ul v-if="shownLinks(d.lienKet).length" class="flex flex-col gap-3">
          <li v-for="l in shownLinks(d.lienKet)" :key="`${l.loai}|${l.quyTrinh}|${l.dich}`" class="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
            <UiBadge :tone="linkChip(l).tone" class="shrink-0">{{ linkChip(l).text }}</UiBadge>
            <span class="min-w-0 flex-1 wrap-anywhere">
              <span class="block"><b class="font-medium">{{ l.quyTrinhTen }}</b> · {{ l.nhan }}</span>
              <span v-if="l.lyDo" class="block text-small text-fog">{{ l.nguon === 'ai' ? 'AI: ' : '' }}{{ l.lyDo }}</span>
            </span>
            <span v-if="canEdit && latest && needsConfirm(l)" class="flex shrink-0 gap-2">
              <UiButton variant="quiet" :disabled="!!busy" :aria-label="`Xác nhận liên kết ${d.ref} với ${l.nhan}`" @click="sendLink(d.ref, l, 'dong-y')">{{ l.trangThai === 'dong-y' ? 'Xác nhận lại' : 'Xác nhận' }}</UiButton>
              <UiButton variant="quiet" :disabled="!!busy" :aria-label="`Từ chối liên kết ${d.ref} với ${l.nhan}`" @click="sendLink(d.ref, l, 'tu-choi')">Từ chối</UiButton>
            </span>
          </li>
        </ul>
        <p v-else class="text-small text-fog">Chưa có liên kết nào.</p>
        </div>
        <div v-if="canEdit && latest" class="mt-3 flex flex-wrap gap-2">
          <UiButton :disabled="!!busy" :aria-label="`Đề xuất liên kết cho ${d.ref}`" @click="propose(d.ref)">Đề xuất liên kết</UiButton>
          <UiButton variant="quiet" :disabled="!!busy" :aria-label="`Thêm liên kết cho ${d.ref}`" @click="startAdd(d.ref)">Thêm liên kết</UiButton>
        </div>
        <div v-if="latest && d.moPhong" class="mt-3">
          <UiButton v-if="simulating !== d.ref" :disabled="!!busy" :aria-label="`Mô phỏng thay đổi ${d.ref}`" @click="simulating = d.ref">Mô phỏng thay đổi</UiButton>
          <MoPhong v-else :ma="policy.ma" :dieu-ref="d.ref" @close="simulating = null" />
        </div>
      </UiPanel>
    </template>

    <UiDialog :open="!!adding" :title="`Thêm liên kết cho ${adding?.ref ?? ''}`" confirm-label="Xác nhận liên kết" :busy="!!busy" :confirm-disabled="!chosen"
      description="Chọn dòng luật hoặc bước duyệt thực thi Điều này; liên kết có hiệu lực ngay khi bạn xác nhận." @close="adding = null" @confirm="confirmAdd">
      <div v-if="adding" class="flex flex-col gap-3">
        <UiAlert v-if="addError" tone="error">{{ addError }}</UiAlert>
        <UiField id="qc-qt" :label="T('quyTrinh')" required>
          <UiSelect id="qc-qt" :model-value="adding.quyTrinh" :options="processOptions" @update:model-value="pickProcess" />
        </UiField>
        <UiField v-if="adding.quyTrinh" id="qc-uv" label="Dòng luật hoặc bước duyệt" required>
          <UiSelect id="qc-uv" :model-value="adding.id" :options="candidateOptions" @update:model-value="adding.id = $event" />
        </UiField>
      </div>
    </UiDialog>
  </div>
</template>
