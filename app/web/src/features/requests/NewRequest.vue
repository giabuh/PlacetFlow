<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- New request for the process `processKey` (route #/quy-trinh/:key); its form comes from the BPMN file. Kept alive by App.vue,
     so a half-filled form survives a visit to another page and is reset only when another process is opened or it is sent. -->
<script setup lang="ts">
// @ts-nocheck
import { ref, computed, watch, inject, nextTick, onActivated } from 'vue'
import { api } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { mergeDraft, keepValues } from './assistance.ts'
import { layNhap, nhapMoi } from '../tro-ly/nhap.ts'
import { RUN, REFRESH, NAVIGATE } from '../../core/run.ts'
import { VERDICT_LABEL, toneOf } from '../../ui/status.ts'
import { textarea } from '../../ui/classes.ts'
import { processTitle } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import { matchingWarnings } from '../bai-hoc/lessons.ts'
import Fields from './Fields.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

// `loaded`: the process list has arrived, so a key missing from it means the user may not start that process.
const props = defineProps({ processKey: { type: String, required: true }, processes: { type: Array, required: true }, loaded: Boolean, busy: String, callApi: { type: Function, default: api } })
// A missing field's link: the app routes on the hash, so a plain #f-<id> would read as an unknown page and leave the form.
function toField(id) {
  const el = document.getElementById(`f-${id}`)
  el?.scrollIntoView({ block: 'center' })
  el?.focus({ preventScroll: true })
}
const run = inject(RUN)
const refresh = inject(REFRESH)
const navigate = inject(NAVIGATE)

const selected = ref(null)
const values = ref({})
const prompt = ref('')
const preflight = ref(null)
const notice = ref('')
// The notice is the assistant's (a draft it filled), not a version change: it carries the AI mark.
const tuTroLy = ref(false)
const tuTroLyNgoai = ref(false)

watch(values, () => { preflight.value = null }, { deep: true, flush: 'sync' })

// "Lưu ý từ các lần trước": loaded once when the form opens; a failed load shows nothing, and nothing blocks sending.
const lessons = ref(null)
const warnings = computed(() => (lessons.value ? matchingWarnings(lessons.value.items, values.value, lessons.value.fields) : []))
async function loadLessons(processId, key) {
  lessons.value = null
  try {
    const answer = await api(`/bai-hoc/canh-bao?processId=${encodeURIComponent(processId)}`)
    if (selected.value?.key === key && Array.isArray(answer?.items)) lessons.value = answer
  } catch { /* advisory only */ }
}

function applyNhap(nhap) {
  values.value = nhap ? mergeDraft({}, nhap.values) : {}
  prompt.value = nhap?.cau ?? ''
  preflight.value = null
  notice.value = nhap ? 'Trợ lý đã điền sẵn từ bản nháp. Hãy kiểm tra từng ô trước khi gửi.' : ''
  tuTroLy.value = !!nhap
  tuTroLyNgoai.value = !!nhap?.aiNgoai
}

function pick(p) {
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
watch(() => [props.processKey, props.processes], ([key, list]) => {
  const found = list.find((p) => p.key === key)
  if (selected.value?.key === key) {
    if (found && found.id !== selected.value.id) adopt(found)
    return
  }
  if (found) pick(found)
  else selected.value = null
}, { immediate: true })

function adopt(fresh) {
  const { values: kept, dropped } = keepValues(values.value, selected.value.fields, fresh.fields)
  selected.value = fresh
  values.value = kept
  tuTroLy.value = false
  tuTroLyNgoai.value = false
  notice.value = dropped.length ? `Biểu mẫu vừa được cập nhật, các mục sau đã thay đổi nên cần điền lại: ${dropped.join(', ')}` : 'Biểu mẫu vừa được cập nhật. Những gì bạn đã điền vẫn còn.'
}

// A 409 reloads the list, and the watch above adopts the new version. The request is not resent: the person reads the
// form first. If the list still has the old id, the refusal shows as it is.
async function onStale(e, processId) {
  if (e.status !== 409) throw e
  await refresh()
  await nextTick()
  if (selected.value?.id === processId) throw e
}

function sendValues(fields, raw) {
  const out = { ...raw }
  for (const f of fields ?? []) {
    if (f.type !== 'long' || typeof out[f.id] !== 'string') continue
    const s = out[f.id].trim().replace(/\s*(?:đ|₫|vnđ|vnd)\s*$/i, '').trim()
    out[f.id] = /^-?\d{1,3}([.,\s]\d{3})+$/.test(s) ? s.replace(/[.,\s]/g, '') : s
  }
  return out
}

async function checkDraft() {
  const processId = selected.value.id
  const snapshot = JSON.stringify(values.value)
  let result
  try {
    result = await api('/agent/preflight', { method: 'POST', body: { processId, values: sendValues(selected.value.fields, JSON.parse(snapshot)) } })
  } catch (e) {
    await onStale(e, processId)
    return
  }
  if (selected.value?.id === processId && JSON.stringify(values.value) === snapshot) preflight.value = result
}

const check = () => run(`Đang kiểm tra ${t('hoSo')}…`, checkDraft)

const draft = () => run('Trợ lý AI đang điền…', async () => {
  const processId = selected.value.id
  const filled = await api('/agent/draft', { method: 'POST', body: { processId, text: prompt.value } })
  if (selected.value?.id !== processId) return
  values.value = mergeDraft(values.value, filled)
  await checkDraft()
})

const upload = (event, id) => run('Đang tải tệp…', async () => {
  const file = event.target.files[0]
  if (!file) return
  const { key } = await api('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  values.value = { ...values.value, [id]: key }
})

const submit = () => run('Đang gửi…', async () => {
  const processId = selected.value.id
  try {
    await props.callApi('/requests', { method: 'POST', body: { processId, values: sendValues(selected.value.fields, values.value) } })
  } catch (e) {
    await onStale(e, processId)
    return
  }
  const name = processTitle(selected.value)
  pick(selected.value)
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
            <UiButton :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</UiButton>
          </div>
          <small class="text-micro text-fog">Trợ lý chỉ điền các mục còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
        </div>

        <div class="mt-5 grid gap-4 md:grid-cols-2"><Fields v-model="values" :fields="selected.fields" @upload="upload" /></div>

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
