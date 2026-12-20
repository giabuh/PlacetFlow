<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request for the process `processKey` (route #/quy-trinh/:key); its form comes from the BPMN file. Kept alive by App.vue,
     so a half-filled form survives a visit to another page and is reset only when another process is opened or it is sent. -->
<script setup lang="ts">
import { ref, computed, watch, inject, nextTick, onActivated, type PropType } from 'vue'
import type { BaiHocCanhBaoResponse } from '../../../../server/ekg/types.ts'
import type { PreflightResponse, ProcessCatalogItem, UploadFileResponse } from '../../../../server/requests/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { t, T } from '../../core/terms.ts'
import { diVaoSo } from './cong-khai.ts'
import { mergeDraft, keepValues } from './assistance.ts'
import { layNhap, nhapMoi, type KeptDraft } from '../tro-ly/nhap.ts'
import { RUN, REFRESH, NAVIGATE } from '../../core/run.ts'
import { VERDICT_LABEL, toneOf } from '../../ui/status.ts'
import { textarea } from '../../ui/classes.ts'
import { processTitle } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import { matchingWarnings } from '../bai-hoc/lessons.ts'
import Fields from './Fields.vue'
import type { FormFieldView } from './Fields.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

type ProcessOption = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type IntakeConfigResponse = { nguon?: { items?: Array<{ ten?: string; chiNhanh?: string }> } }

const INTERNAL_CHANNEL_FIELDS = new Set(['senderId', 'lyDoCanNguoi', 'baiId'])
const CHANNEL_SOURCE_SUGGESTIONS = ['Đăng ký trực tiếp', 'Hotline', 'Facebook Messenger', 'Bình luận Facebook', 'Giới thiệu']

// `loaded`: the process list has arrived, so a key missing from it means the user may not start that process.
const props = defineProps({ processKey: { type: String, required: true }, processes: { type: Array as PropType<ProcessOption[]>, required: true }, loaded: Boolean, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
// A missing field's link: the app routes on the hash, so a plain #f-<id> would read as an unknown page and leave the form.
function toField(id: string) {
  const el = document.getElementById(`f-${id}`)
  el?.scrollIntoView({ block: 'center' })
  el?.focus({ preventScroll: true })
}
const run = inject(RUN)!
const refresh = inject(REFRESH)!
const navigate = inject(NAVIGATE)!

const selected = ref<ProcessOption | null>(null)
// A public service has one way in, its number page: an old link or the quick search lands there, not on a form the server refuses.
// KeepAlive: Back to a cached instance changes no prop, so the check also runs on activation.
const diVao = (): boolean => diVaoSo(selected.value, (h) => location.replace(h))
watch(selected, diVao, { immediate: true })
onActivated(diVao)
const values = ref<Record<string, string>>({})
const prompt = ref('')
const preflight = ref<PreflightResponse | null>(null)
const notice = ref('')
// The notice is the assistant's (a draft it filled), not a version change: it carries the AI mark.
const tuTroLy = ref(false)
const tuTroLyNgoai = ref(false)
const quoteInput = ref<HTMLInputElement | null>(null)
const hasAttachment = computed(() => Boolean(selected.value?.fields.some((f) => f.id === 'attachment')))
const isChannelIntake = computed(() => Boolean(selected.value?.fields.some((f) => f.id === 'senderId')))
const ekgProducts = ref<string[]>([])
const ekgBranches = ref<string[]>([])

async function loadIntakeSuggestions(key: string) {
  try {
    const res = await props.callApi<IntakeConfigResponse>('/truyen-thong/cau-hinh')
    if (!res || selected.value?.key !== key) return
    const items = Array.isArray(res.nguon?.items) ? res.nguon.items : []
    ekgProducts.value = [...new Set(items.map((item) => String(item?.ten ?? '').trim()).filter(Boolean))]
    ekgBranches.value = [...new Set(items.map((item) => String(item?.chiNhanh ?? '').trim()).filter(Boolean))]
  } catch { /* best-effort */ }
}

const visibleFields = computed<FormFieldView[]>(() => {
  const fields = selected.value?.fields ?? []
  if (!isChannelIntake.value) return fields
  return fields
    .filter((f) => !INTERNAL_CHANNEL_FIELDS.has(f.id) || f.required)
    .map((f) => {
      const suggestions = f.id === 'sanPham'
        ? ekgProducts.value
        : f.id === 'chiNhanh'
          ? ekgBranches.value
          : f.id === 'nguonKenh'
            ? CHANNEL_SOURCE_SUGGESTIONS
            : undefined
      return suggestions?.length ? { ...f, suggestions } : f
    })
})

watch(values, () => { preflight.value = null }, { deep: true, flush: 'sync' })

// "Lưu ý từ các lần trước": loaded once when the form opens; a failed load shows nothing, and nothing blocks sending.
const lessons = ref<BaiHocCanhBaoResponse | null>(null)
const warnings = computed(() => (lessons.value ? matchingWarnings(lessons.value.items, values.value, lessons.value.fields) : []))
async function loadLessons(processId: string, key: string) {
  lessons.value = null
  try {
    const answer = await api<BaiHocCanhBaoResponse>(`/bai-hoc/canh-bao?processId=${encodeURIComponent(processId)}`)
    if (selected.value?.key === key && Array.isArray(answer?.items)) lessons.value = answer
  } catch { /* advisory only */ }
}

function applyNhap(nhap: KeptDraft | null) {
  values.value = nhap ? mergeDraft({}, nhap.values) as Record<string, string> : {}
  prompt.value = nhap?.cau ?? ''
  preflight.value = null
  notice.value = nhap ? 'Trợ lý đã điền sẵn từ bản nháp. Hãy kiểm tra từng ô trước khi gửi.' : ''
  tuTroLy.value = !!nhap
  tuTroLyNgoai.value = !!nhap?.aiNgoai
}

function pick(p: ProcessOption) {
  selected.value = p
  loadLessons(p.id, p.key)
  // A draft the assistant made for this process opens filled once; the person checks it before Gửi.
  applyNhap(layNhap(p.key))
}

// Re-apply when the user edits the draft in chat and presses "Mở bản nháp" while this form is already open or kept alive.
function loadPendingNhap() {
  if (!selected.value) return
  const nhap = layNhap(selected.value.key)
  if (nhap) applyNhap(nhap)
}
watch(nhapMoi, loadPendingNhap)
onActivated(loadPendingNhap)

// Every refresh brings new process objects: compare by key so the form is kept unless another process is opened.
watch(() => [props.processKey, props.processes] as const, ([key, list]) => {
  const found = list.find((p) => p.key === key)
  if (selected.value?.key === key) {
    if (found && found.id !== selected.value.id) adopt(found)
    return
  }
  if (found) pick(found)
  else selected.value = null
}, { immediate: true })

watch(() => [selected.value?.key ?? '', isChannelIntake.value] as const, ([key, intake]) => {
  ekgProducts.value = []
  ekgBranches.value = []
  if (key && intake) void loadIntakeSuggestions(key)
}, { immediate: true })
onActivated(() => {
  if (selected.value && isChannelIntake.value) void loadIntakeSuggestions(selected.value.key)
})

function adopt(fresh: ProcessOption) {
  const { values: kept, dropped } = keepValues(values.value, selected.value!.fields, fresh.fields)
  selected.value = fresh
  values.value = kept as Record<string, string>
  tuTroLy.value = false
  tuTroLyNgoai.value = false
  notice.value = dropped.length ? `Biểu mẫu vừa được cập nhật, các mục sau đã thay đổi nên cần điền lại: ${dropped.join(', ')}` : 'Biểu mẫu vừa được cập nhật. Những gì bạn đã điền vẫn còn.'
}

// A 409 reloads the list, and the watch above adopts the new version. The request is not resent: the person reads the
// form first. If the list still has the old id, the refusal shows as it is.
async function onStale(e: unknown, processId: string) {
  if ((e as ApiError).status !== 409) throw e
  await refresh()
  await nextTick()
  if (selected.value?.id === processId) throw e
}

function sendValues(fields: FormFieldView[] | undefined, raw: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...raw }
  for (const f of fields ?? []) {
    if (f.type !== 'long' || typeof out[f.id] !== 'string') continue
    const s = (out[f.id] as string).trim().replace(/\s*(?:đ|₫|vnđ|vnd)\s*$/i, '').trim()
    out[f.id] = /^-?\d{1,3}([.,\s]\d{3})+$/.test(s) ? s.replace(/[.,\s]/g, '') : s
  }
  return out
}

async function checkDraft() {
  const processId = selected.value!.id
  const snapshot = JSON.stringify(values.value)
  let result: PreflightResponse
  try {
    result = await api<PreflightResponse>('/agent/preflight', { method: 'POST', body: { processId, values: sendValues(selected.value!.fields, JSON.parse(snapshot)) } })
  } catch (e) {
    await onStale(e, processId)
    return
  }
  if (selected.value?.id === processId && JSON.stringify(values.value) === snapshot) preflight.value = result
}

const check = () => run(`Đang kiểm tra ${t('hoSo')}…`, checkDraft)

const draft = () => run('Trợ lý AI đang điền…', async () => {
  const processId = selected.value!.id
  const filled = await api<Record<string, unknown>>('/agent/draft', { method: 'POST', body: { processId, text: prompt.value } })
  if (selected.value?.id !== processId) return
  values.value = mergeDraft(values.value, filled) as Record<string, string>
  await checkDraft()
})

const upload = (event: Event, id: string) => run('Đang tải tệp…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  const { key } = await api<UploadFileResponse>('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  values.value = { ...values.value, [id]: key }
})

const triggerQuotePick = () => quoteInput.value?.click()

const readQuote = (event: Event) => run('AI đang đọc ảnh/PDF báo giá…', async () => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file || !selected.value) return
  const processId = selected.value.id
  const { key } = await api<UploadFileResponse>('/files', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURI(file.name) },
  })
  const extracted = await api<{ title?: string; soTien?: number; mstNcc?: string; nhaCungCap?: string; note?: string }>(
    '/agent/doc-bao-gia',
    { method: 'POST', body: { fileKey: key } },
  )
  if (selected.value?.id !== processId) return
  const fieldIds = new Set(selected.value.fields.map((f) => f.id))
  const patch: Record<string, string> = {}
  if (fieldIds.has('attachment')) patch.attachment = key
  if (extracted.title && fieldIds.has('title')) patch.title = extracted.title
  if (extracted.soTien && fieldIds.has('soTien')) patch.soTien = String(extracted.soTien)
  if (extracted.mstNcc && fieldIds.has('mstNcc')) patch.mstNcc = extracted.mstNcc
  if (fieldIds.has('note')) {
    const noteText = [extracted.nhaCungCap && `Nhà cung cấp: ${extracted.nhaCungCap}`, extracted.note].filter(Boolean).join(' · ')
    if (noteText) patch.note = noteText
  }
  values.value = { ...values.value, ...patch }
  tuTroLy.value = true
  notice.value = 'AI đã đọc tệp báo giá và điền sẵn các trường khớp mẫu. Hãy kiểm tra lại từng ô trước khi gửi.'
  toast({ title: 'Đã trích xuất dữ liệu báo giá bằng AI' })
  await checkDraft()
})

const submit = () => run('Đang gửi…', async () => {
  const processId = selected.value!.id
  try {
    await props.callApi('/requests', { method: 'POST', body: { processId, values: sendValues(selected.value!.fields, values.value) } })
  } catch (e) {
    await onStale(e, processId)
    return
  }
  const name = processTitle(selected.value!)
  pick(selected.value!)
  await refresh()
  navigate('mine')
  toast({ title: `Đã gửi ${t('deNghi')} ${name}`, message: `Hệ thống đang kiểm tra ${t('hoSo')}, bạn theo dõi ở danh sách.` })
})
</script>

<template>
  <section :aria-label="`Tạo ${t('deNghi')}`">
    <UiPanel v-if="!selected && loaded" :title="`Bạn không được gửi ${t('quyTrinh')} này`">
      <p class="text-fog">{{ T('quyTrinh') }} không có trong danh sách bạn được gửi, hoặc đã ngừng triển khai.</p>
      <template #footer>
        <UiButton @click="navigate('catalog')">Về danh mục {{ t('quyTrinh') }}</UiButton>
      </template>
    </UiPanel>

    <form v-else-if="selected" @submit.prevent="submit">
      <UiAlert v-if="notice" class="mb-4"><DauAi v-if="tuTroLy" nhan="AI điền sẵn" class="mr-2" /><NhanAiNgoai v-if="tuTroLy && tuTroLyNgoai" class="mr-2" />{{ notice }}</UiAlert>
      <UiPanel :title="processTitle(selected)" :description="`Mẫu ${t('deNghi')}`">
        <div class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-4">
          <label for="assist" class="text-small font-medium">Mô tả bằng lời, trợ lý AI điền giúp — bạn kiểm tra lại trước khi gửi</label>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start">
            <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" :class="textarea" class="flex-1"
              placeholder="Mô tả ngắn gọn việc cần xử lý và thời hạn cần có kết quả"></textarea>
            <div class="flex flex-wrap gap-2">
              <UiButton :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</UiButton>
              <template v-if="hasAttachment">
                <input ref="quoteInput" type="file" accept="image/png,image/jpeg,application/pdf" class="sr-only" @change="readQuote" />
                <UiButton id="btn-doc-bao-gia-ai" :disabled="!!busy" @click="triggerQuotePick">
                  Đọc ảnh/PDF báo giá bằng AI
                </UiButton>
              </template>
            </div>
          </div>
          <small class="text-micro text-fog">Trợ lý chỉ điền các mục còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
        </div>

        <div class="mt-5 grid gap-4 md:grid-cols-2"><Fields v-model="values" :fields="visibleFields" @upload="upload" /></div>

        <UiAlert v-if="warnings.length" tone="wait" class="mt-5" aria-label="Lưu ý từ các lần trước">
          <h4 class="text-title font-semibold">Lưu ý từ các lần trước</h4>
          <ul class="mt-1.5 list-disc pl-5">
            <li v-for="w in warnings" :key="w.text" class="wrap-anywhere">{{ w.text }} <span class="text-fog">({{ w.count }} lần bị trả về)</span></li>
          </ul>
          <small class="mt-1.5 block text-micro text-steel">Chỉ để bạn tham khảo, {{ t('nguoiDuyet') }} sẽ quyết định.</small>
        </UiAlert>

        <div class="mt-5 flex flex-wrap items-center gap-3">
          <UiButton :disabled="!!busy" @click="check">Kiểm tra trước khi gửi</UiButton>
          <small class="text-small text-fog">Kiểm tra điều kiện và thông tin còn thiếu trước khi tạo {{ t('hoSo') }}.</small>
        </div>
        <aside v-if="preflight" class="mt-4 flex flex-col gap-2 rounded-card border border-ash p-4" aria-live="polite" aria-label="Kết quả kiểm tra bản nháp">
          <h4 class="flex flex-wrap items-center gap-2 text-title font-semibold">
            <UiBadge :tone="toneOf('preflight', preflight)">
              {{ preflight.missing.length ? 'Cần bổ sung thông tin' : (VERDICT_LABEL[preflight.verdict] ?? 'Kết quả kiểm tra') }}
            </UiBadge>
            <NhanAiNgoai v-if="preflight.ai?.aiNgoai" />
          </h4>
          <p v-if="preflight.missing.length">Bạn bổ sung <a class="text-blue underline" :href="`#f-${preflight.missing[0].id}`" @click.prevent="toField(preflight.missing[0].id)">{{ preflight.missing[0].name }}</a> trước nhé.</p>
          <ul v-if="preflight.missing.length > 1" class="list-disc pl-5">
            <li v-for="field in preflight.missing.slice(1)" :key="field.id">Còn thiếu: <a class="text-blue underline" :href="`#f-${field.id}`" @click.prevent="toField(field.id)">{{ field.name }}</a></li>
          </ul>
          <p>{{ preflight.review }}</p>
          <ul v-if="preflight.nextSteps.length" class="list-disc pl-5"><li v-for="step in preflight.nextSteps" :key="step">{{ step }}</li></ul>
          <small class="text-micro text-fog">Kết quả áp dụng cho bản nháp hiện tại. {{ T('hoSo') }} được kiểm tra lại sau khi gửi và do {{ t('nguoiDuyet') }} quyết định.</small>
        </aside>

        <template #footer>
          <UiButton variant="link" @click="navigate('catalog')">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy">Gửi {{ t('deNghi') }}</UiButton>
        </template>
      </UiPanel>
    </form>
  </section>
</template>
