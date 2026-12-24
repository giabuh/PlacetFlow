<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Quy chế (spec 4, C5): the internal regulations, split into Điều; each Điều with the rules and steps that enforce it, a
     person confirming every link; the Điều nobody enforces; and "Đăng phiên bản mới", which shows the split and the comparison, with
     the processes the change affects, before anything is published. The leadership sees the same page read-only. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import type { QuyCheDetailResponse, QuyCheLienKetListResponse, QuyCheLinkView, QuyCheListResponse, QuyCheSaveResponse, QuyCheSoSanhResponse, QuyCheUngVienResponse, QuyCheXemTruocResponse } from '../../../../server/ekg/types.ts'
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
import UiDisclosure from '../../ui/UiDisclosure.vue'
import MoPhong from './MoPhong.vue'
import QuyCheChanges from './QuyCheChanges.vue'
import { linkChip, changedOf, keptCount, unenforcedText, shownLinks, needsConfirm, registerBody, registerGap } from './quy-che.ts'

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
const headText = computed(() => (draft.value ? `Xem trước phiên bản ${draft.value.phienBan}` : form.value ? 'Đăng quy chế' : compare.value ? `${policy.value!.ten}: phiên bản ${compare.value.tu} sang ${compare.value.den}` : policy.value ? `${policy.value.ten}, phiên bản ${policy.value.phienBan}` : 'Quy chế nội bộ'))
const focusHead = async () => { await nextTick(); head.value?.focus?.() }
const idOf = (ref_: string) => `qc-links-${String(ref_).replace(/\W/g, '_')}`
const focusLinks = async (ref_: string) => { await nextTick(); document.getElementById(idOf(ref_))?.focus() }

const listColumns = [
  { key: 'ten', label: 'Quy chế', primary: true },
  { key: 'phienBan', label: 'Phiên bản' },
  { key: 'soDieu', label: 'Số điều' },
  { key: 'chuaThucThi', label: 'Chưa được thực thi' },
  { key: 'at', label: 'Cập nhật' },
  { key: 'actions', label: 'Thao tác', actions: true },
]

const listError = ref('') // never shown as an empty list
async function loadList() {
  listError.value = ''
  try { items.value = (await api<QuyCheListResponse>('/quy-che')).items } catch (e) { listError.value = (e as Error).message || 'Lỗi không rõ' }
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
const back = async () => { policy.value = null; compare.value = null; form.value = null; draft.value = null; loadList(); say.value = 'Đã về danh sách quy chế'; await focusHead() }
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
const openForm = async () => { form.value = { ten: policy.value?.ten ?? '', ma: policy.value?.ma ?? '', text: '', file: null }; formError.value = ''; draft.value = null; await focusHead() }
const gap = computed(() => (form.value ? registerGap({ ten: form.value.ten, text: form.value.text, hasFile: !!form.value.file }) : ''))
const pick = (event: Event) => { form.value!.file = (event.target as HTMLInputElement).files![0] ?? null; uploaded = undefined }
// What the text would become. The file goes up once, for the look and for the publication after it.
const draft = ref<QuyCheXemTruocResponse | null>(null)
let uploaded: string | undefined
const lost = computed(() => (draft.value?.soSanh ?? []).filter((d) => d.status === 'bo'))
const unchanged = computed(() => !!draft.value?.soSanh && !changedOf(draft.value.soSanh).length)
const look = () => run('Đang đọc…', async () => {
  formError.value = ''
  try {
    const { file } = form.value!
    if (file) uploaded ??= (await api<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })).key
    const found = await api<QuyCheXemTruocResponse>('/quy-che/xem-truoc', { method: 'POST', body: registerBody({ ...form.value!, fileKey: file ? uploaded : undefined }) })
    if (!alive) return
    draft.value = found
  } catch (e) { formError.value = (e as Error).message; return }
  say.value = `Tách được ${draft.value.dieu.length} điều`
  await focusHead()
})
const editAgain = async () => { draft.value = null; formError.value = ''; await focusHead() }

const send = () => run('Đang đăng…', async () => {
  formError.value = ''
  try {
    const done = await api<QuyCheSaveResponse>('/quy-che', { method: 'POST', body: registerBody({ ...form.value!, fileKey: form.value!.file ? uploaded : undefined }) })
    if (!alive) return
    form.value = draft.value = null
    if (!done.moi) toast({ title: 'Nội dung không đổi so với phiên bản mới nhất' })
    await open(done.ma)
    if (done.moi) { toast({ title: `Đã đăng phiên bản ${done.phienBan}` }); say.value = `Đã đăng phiên bản ${done.phienBan}` }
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
  say.value = trangThai === 'dong-y' ? `Đã xác nhận liên kết của ${ref_}` : l.trangThai === 'dong-y' ? `Đã gỡ liên kết của ${ref_}` : `Đã từ chối liên kết của ${ref_}`
  await focusLinks(ref_)
})
const NO_PROPOSAL = 'Chưa tìm được quy tắc hay bước nào khớp với Điều này'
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
const titleOf = (d: { ref: string; tieuDe: string }) => (d.tieuDe ? `${d.ref}. ${d.tieuDe}` : d.ref)
</script>

<template>
  <div class="flex flex-col gap-4">
    <h2 ref="head" tabindex="-1" class="sr-only">{{ headText }}</h2>
    <p class="sr-only" role="status" aria-live="polite">{{ say }}</p>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>

    <!-- what the text would become, before it is published -->
    <template v-if="draft">
      <UiPanel :title="draft.soSanh ? `Xem trước phiên bản ${draft.phienBan} của ${draft.ten}` : `Xem trước: ${draft.ten}`"
        :description="draft.soSanh ? `${changedOf(draft.soSanh).length} điều thay đổi, ${keptCount(draft.soSanh)} điều giữ nguyên so với phiên bản ${draft.phienBan - 1}. Chưa đăng gì.` : `Tách được ${draft.dieu.length} điều. Chưa đăng gì.`">
        <div class="flex flex-col gap-4">
          <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
          <UiAlert v-if="lost.length" tone="error">{{ lost.length }} điều đang có sẽ bị bỏ: {{ lost.map((d) => d.ref).join(', ') }}. Nếu bạn chỉ dán phần sửa, hãy sửa lại và dán đầy đủ nội dung.</UiAlert>
          <UiAlert v-if="unchanged">Nội dung giống hệt phiên bản đang dùng nên không có gì để đăng.</UiAlert>
          <QuyCheChanges v-if="draft.soSanh && !unchanged" :changes="changedOf(draft.soSanh)" />
          <component :is="draft.soSanh ? UiDisclosure : 'div'" v-bind="draft.soSanh ? { summary: `Toàn bộ ${draft.dieu.length} điều đã tách` } : {}">
            <ol class="divide-y divide-ash">
              <li v-for="d in draft.dieu" :key="d.ref" class="py-2.5">
                <p class="font-medium wrap-anywhere">{{ titleOf(d) }}</p>
                <p v-if="d.noiDung" class="line-clamp-3 text-small text-slate wrap-anywhere">{{ d.noiDung }}</p>
              </li>
            </ol>
          </component>
        </div>
        <template #footer>
          <span />
          <div class="flex flex-wrap gap-2">
            <UiButton :disabled="!!busy" @click="editAgain">Sửa lại</UiButton>
            <UiButton variant="primary" :disabled="unchanged || !!busy" @click="send">Đăng phiên bản {{ draft.phienBan }}</UiButton>
          </div>
        </template>
      </UiPanel>
    </template>

    <!-- the registration form, for a first regulation or a new version -->
    <UiPanel v-else-if="form" :title="policy ? `Đăng phiên bản mới của ${policy.ten}` : 'Đăng quy chế'"
      description="Dán nội dung hoặc chọn tệp PDF có chữ. Hệ thống tách theo Điều cho bạn xem trước, chưa đăng gì cho tới khi bạn đồng ý.">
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
          <UiButton variant="primary" :disabled="!!gap || !!busy" @click="look">Xem trước</UiButton>
        </div>
      </template>
    </UiPanel>

    <!-- the list -->
    <UiPanel v-else-if="!policy" flush title="Quy chế nội bộ" description="Mỗi Điều được nối với quy tắc hoặc bước duyệt thực thi nó, do một người xác nhận.">
      <template v-if="canEdit" #actions>
        <UiButton variant="primary" :disabled="!!busy" @click="openForm">Đăng quy chế</UiButton>
      </template>
      <UiAlert v-if="listError" tone="error" class="m-4">
        <p>Chưa tải được danh sách quy chế: {{ listError }}</p>
        <template #action><UiButton size="sm" :disabled="!!busy" @click="loadList">Thử lại</UiButton></template>
      </UiAlert>
      <UiTable v-else :columns="listColumns" :rows="items ?? []" row-key="ma" :page-size="20" :empty="items ? 'Chưa đăng quy chế nào.' : 'Đang tải…'">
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
        <QuyCheChanges v-if="changed.length" :changes="changed" />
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

      <UiAlert v-if="policy.chuaThucThi.length" tone="wait">
        <p>Chưa có quy tắc hay bước duyệt nào thực thi:</p>
        <p class="flex flex-wrap gap-x-3"><button v-for="r in policy.chuaThucThi" :key="r" type="button" class="min-h-8 cursor-pointer font-medium text-blue-deep underline" @click="focusLinks(r)">{{ r }}</button></p>
      </UiAlert>

      <UiPanel title="Các điều" flush>
        <ul class="divide-y divide-ash border-t border-ash">
          <li v-for="d in policy.dieu" :key="d.ref" class="grid gap-x-8 gap-y-3 px-4.5 py-4 lg:grid-cols-2">
            <div class="min-w-0">
              <h3 class="font-semibold wrap-anywhere">{{ titleOf(d) }}</h3>
              <p v-if="d.noiDung" class="mt-1 whitespace-pre-line text-body text-steel wrap-anywhere">{{ d.noiDung }}</p>
            </div>
            <div class="min-w-0">
              <div :id="idOf(d.ref)" tabindex="-1" class="scroll-mt-24 rounded-card outline-offset-4" role="group" :aria-label="`${d.ref} được thực thi bởi`">
                <p class="text-small font-medium text-fog">Được thực thi bởi</p>
                <ul v-if="shownLinks(d.lienKet).length" class="mt-1.5 flex flex-col gap-3">
                  <li v-for="l in shownLinks(d.lienKet)" :key="`${l.loai}|${l.quyTrinh}|${l.dich}`" class="flex flex-col gap-1">
                    <span class="flex flex-wrap items-center gap-x-2 gap-y-1"><b class="font-medium wrap-anywhere">{{ l.quyTrinhTen }}</b><UiBadge :tone="linkChip(l).tone">{{ linkChip(l).text }}</UiBadge>
                      <span v-if="canEdit && latest" class="ml-auto flex flex-wrap items-center gap-2">
                        <UiButton v-if="needsConfirm(l)" size="sm" :disabled="!!busy" :aria-label="`Xác nhận liên kết ${d.ref} với ${l.nhan}`" @click="sendLink(d.ref, l, 'dong-y')">{{ l.trangThai === 'dong-y' ? 'Xác nhận lại' : 'Xác nhận' }}</UiButton>
                        <UiButton size="sm" variant="quiet" :disabled="!!busy" :aria-label="`${l.trangThai === 'dong-y' ? 'Gỡ' : 'Từ chối'} liên kết ${d.ref} với ${l.nhan}`" @click="sendLink(d.ref, l, 'tu-choi')">{{ l.trangThai === 'dong-y' ? 'Gỡ liên kết' : 'Từ chối' }}</UiButton>
                      </span>
                    </span>
                    <span class="text-body wrap-anywhere">{{ l.nhan }}</span>
                    <span v-if="l.lyDo" class="text-small text-fog wrap-anywhere">{{ l.nguon === 'ai' ? 'AI: ' : '' }}{{ l.lyDo }}</span>
                  </li>
                </ul>
                <p v-else class="mt-1 text-small text-fog">Chưa có liên kết nào.</p>
              </div>
              <div v-if="latest && (canEdit || d.moPhong)" class="mt-2 flex flex-wrap gap-2">
                <UiButton v-if="canEdit" size="sm" variant="quiet" :disabled="!!busy" :aria-label="`Đề xuất liên kết cho ${d.ref}`" @click="propose(d.ref)">Đề xuất liên kết</UiButton>
                <UiButton v-if="canEdit" size="sm" variant="quiet" :disabled="!!busy" :aria-label="`Thêm liên kết cho ${d.ref}`" @click="startAdd(d.ref)">Thêm liên kết</UiButton>
                <UiButton v-if="d.moPhong && simulating !== d.ref" size="sm" variant="quiet" :disabled="!!busy" :aria-label="`Mô phỏng thay đổi ${d.ref}`" @click="simulating = d.ref">Mô phỏng thay đổi</UiButton>
              </div>
            </div>
            <MoPhong v-if="latest && d.moPhong && simulating === d.ref" class="min-w-0 lg:col-span-2" :ma="policy.ma" :dieu-ref="d.ref" @close="simulating = null" />
          </li>
        </ul>
      </UiPanel>
    </template>

    <UiDialog :open="!!adding" :title="`Thêm liên kết cho ${adding?.ref ?? ''}`" confirm-label="Xác nhận liên kết" :busy="!!busy" :confirm-disabled="!chosen"
      description="Chọn quy tắc hoặc bước duyệt thực thi Điều này; liên kết có hiệu lực ngay khi bạn xác nhận." @close="adding = null" @confirm="confirmAdd">
      <div v-if="adding" class="flex flex-col gap-3">
        <UiAlert v-if="addError" tone="error">{{ addError }}</UiAlert>
        <UiField id="qc-qt" :label="T('quyTrinh')" required>
          <UiSelect id="qc-qt" :model-value="adding.quyTrinh" :options="processOptions" @update:model-value="pickProcess" />
        </UiField>
        <UiField v-if="adding.quyTrinh" id="qc-uv" label="Quy tắc hoặc bước duyệt" required>
          <UiSelect id="qc-uv" :model-value="adding.id" :options="candidateOptions" @update:model-value="adding.id = $event" />
        </UiField>
      </div>
    </UiDialog>
  </div>
</template>
