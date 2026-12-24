<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Sửa để không lặp lại": the one dialog of an administrator about a reason. Two ways to keep it from coming back, each offered only when
     there is something to do: a change of the form, opened as a draft on the canvas, or a rule in the reasons table, checked and put into
     use from here. The reminder to senders is a switch of its own and counts at once. -->
<script setup lang="ts">
import { computed, inject, markRaw, ref, watch, type PropType } from 'vue'
import type { BaiHocDeXuatResponse, BaiHocMutationResponse, Lesson, LessonChangeProposed } from '../../../../server/ekg/types.ts'
import type { CanvasCheckResponse, CanvasFinding, CanvasGraph, CanvasProcessResponse } from '../../../../server/canvas/types.ts'
import type { ApiError } from '../../core/api-error.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import DauAi from '../../ui/DauAi.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import { evidenceLine } from './lessons.ts'
import { addReasonRow, fieldNames, parseMin, ruleWords, type AddReasonRowResult } from './rule.ts'
import { apDeXuat, deXuatChu, deLaiNhapKhung, mucDuocSua } from './de-xuat.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type Way = 'bieu-mau' | 'quy-tac'
const props = defineProps({ lesson: { type: Object as PropType<Lesson | null>, default: null }, quyTrinh: { type: String, required: true }, reasonsTable: Boolean, username: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits<{ close: []; change: [item: Lesson | undefined]; done: [text: string] }>()
const navigate = inject(NAVIGATE, null)

const proposed = ref<LessonChangeProposed | null>(null)
const reading = ref(false)
const working = ref(false)
const error = ref('')
const way = ref<Way>('bieu-mau')
const rule = ref({ text: '', min: '' })
const names = ref<Record<string, string>>({})
const findings = ref<CanvasFinding[]>([])
const warned = ref(false) // the check had remarks that stop nothing: a second press goes on
let base: { graph: CanvasGraph; version: number } | null = null

const form = computed(() => (proposed.value && proposed.value.loai !== 'luat' ? proposed.value : null))
const canRule = computed(() => !!props.lesson?.proposal && props.reasonsTable && !props.lesson.rule)
const ways = computed((): Way[] => [...(form.value ? ['bieu-mau' as const] : []), ...(canRule.value ? ['quy-tac' as const] : [])])
const message = (e: unknown): string => (e as ApiError | null)?.body?.message || (e as Error | null)?.message || 'Chưa thực hiện được, hãy thử lại sau.'

const read = async () => { const { graph, version } = await props.callApi<CanvasProcessResponse>(`/admin/canvas/process/${encodeURIComponent(props.quyTrinh)}`); base = { graph: markRaw(graph), version }; names.value = fieldNames(graph); return base }
watch(() => props.lesson?.ma, async (ma) => {
  proposed.value = null
  error.value = ''
  findings.value = []
  warned.value = false
  base = null
  if (!ma) return
  const l = props.lesson!
  rule.value = { text: l.proposal?.text ?? '', min: l.proposal ? l.proposal.amount.min.toLocaleString('vi-VN') : '' }
  if (l.rule) return
  reading.value = true
  const asked = await Promise.allSettled([props.callApi<BaiHocDeXuatResponse>('/bai-hoc/de-xuat', { method: 'POST', body: { quyTrinh: props.quyTrinh, ma } }), canRule.value ? read() : null])
  if (props.lesson?.ma !== ma) return
  if (asked[0].status === 'fulfilled') proposed.value = asked[0].value.deXuat
  else error.value = message(asked[0].reason)
  way.value = ways.value[0] ?? 'bieu-mau'
  reading.value = false
})
const edited = () => { findings.value = []; warned.value = false; error.value = '' }

// The change of the form becomes the draft of the canvas, where the administrator reads it and puts it into use.
async function openDraft(d: LessonChangeProposed) {
  const { graph, version } = await read()
  const next = apDeXuat(graph, d)
  if (!next) throw new Error('Biểu mẫu vừa thay đổi nên gợi ý không còn khớp. Đóng hộp này rồi mở lại để lấy gợi ý mới.')
  let storage: Storage | null = null
  try { storage = localStorage } catch { /* blocked: said below */ }
  if (!storage || !deLaiNhapKhung(storage, { username: props.username, key: props.quyTrinh, graph: next, version })) throw new Error(`Trình duyệt không cho lưu bản nháp. Hãy sửa trực tiếp trong ${t('quyTrinh')}.`)
  const muc = mucDuocSua(next, d)
  emit('close')
  navigate?.('canvasOpen', { key: props.quyTrinh }, { nhap: 'tiep', ...(muc && { muc }) })
}

function patched(graph: CanvasGraph, min: number): AddReasonRowResult<CanvasGraph> {
  const p = props.lesson!.proposal!
  return addReasonRow(graph, { categoryField: p.category.field, category: p.category.id, amountField: p.amount.field, min, text: rule.value.text.trim(), labels: names.value })
}
async function addRule() {
  const l = props.lesson!, parsed = parseMin(rule.value.min)
  if (parsed.error !== undefined) throw new Error(parsed.error)
  const { graph, version } = base ?? await read()
  const out = patched(graph, parsed.min)
  if (out.error !== undefined) throw new Error(out.error)
  if (!warned.value) {
    findings.value = (await props.callApi<CanvasCheckResponse>('/admin/canvas/check', { method: 'POST', body: { graph: out.graph, baseVersion: version } })).findings ?? []
    if (findings.value.length) { warned.value = !findings.value.some((f) => f.severity === 'error'); return }
  }
  let made: { version: number | null }
  try {
    made = await props.callApi<{ version: number | null }>('/admin/canvas/deploy', { method: 'POST', body: { graph: out.graph, baseVersion: version } })
  } catch (e) {
    // Somebody put another version into use meanwhile: the next press starts from that one.
    if ((e as ApiError).status === 409) { base = null; edited() }
    findings.value = (e as ApiError).body?.findings as CanvasFinding[] | undefined ?? findings.value
    throw e
  }
  const text = `Đã đưa bản ${made.version} vào sử dụng, có thêm quy tắc “${rule.value.text.trim()}”.`
  try {
    const { item } = await props.callApi<BaiHocMutationResponse>('/bai-hoc/luat', { method: 'POST', body: { quyTrinh: props.quyTrinh, ma: l.ma, version: made.version, text: rule.value.text.trim(), category: l.proposal!.category.id, min: parsed.min } })
    emit('change', item)
    emit('done', text)
  } catch (e) {
    // The new version is in use; only the mark on this reason failed.
    emit('done', `${text} Danh sách này chưa ghi nhận được: ${message(e)}`)
  }
}

async function act(work: () => Promise<unknown>) {
  if (working.value) return
  working.value = true
  error.value = ''
  try { await work() } catch (e) { error.value = message(e) } finally { working.value = false }
}
const confirm = () => { if (!ways.value.length) return emit('close'); return act(() => (way.value === 'bieu-mau' ? openDraft(form.value!) : addRule())) }
const remind = (on: boolean) => act(async () => { const { item } = await props.callApi<BaiHocMutationResponse>('/bai-hoc/an', { method: 'POST', body: { quyTrinh: props.quyTrinh, ma: props.lesson!.ma, an: !on } }); emit('change', item) })
// A switch and no box to tick: it counts at once, whatever the buttons below do.
const toggle = 'mt-0.5 h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-pill bg-smoke transition-colors after:block after:size-4 after:translate-x-0.5 after:translate-y-0.5 after:rounded-pill after:bg-canvas after:transition-transform checked:bg-blue checked:after:translate-x-4.5'
const label = computed(() => (way.value === 'bieu-mau' ? 'Mở bản nháp để xem' : warned.value ? 'Vẫn đưa vào sử dụng' : 'Thêm và đưa vào sử dụng'))
</script>

<template>
  <UiDialog :open="!!lesson" :title="lesson ? `Để không bị trả lại vì “${lesson.text}”` : ''" :info="!reading && !ways.length" :confirm-label="label" :confirm-disabled="reading || (way === 'quy-tac' && (!rule.text.trim() || !rule.min.trim()))" :busy="working" @close="emit('close')" @confirm="confirm">
    <template v-if="lesson">
      <p v-if="reading" role="status" class="text-fog">Đang tìm cách sửa…</p>
      <p v-else-if="lesson.rule" class="wrap-anywhere">Bản {{ lesson.rule.version }} đã có quy tắc này: {{ T('hoSo') }} rơi vào trường hợp đó được báo ngay khi gửi.</p>
      <div v-else-if="!ways.length && !error" class="flex flex-col items-start gap-3">
        <p class="wrap-anywhere">Chưa có gợi ý sửa nào cho lý do này. Bạn có thể tự sửa biểu mẫu trong {{ t('quyTrinh') }}.</p>
        <UiButton id="sua-ly-do-mo" @click="emit('close'); navigate?.('canvasOpen', { key: quyTrinh })">Mở {{ t('quyTrinh') }}</UiButton>
      </div>
      <fieldset v-else-if="ways.length" class="flex flex-col gap-3">
        <legend class="mb-2 text-small font-semibold">{{ ways.length > 1 ? 'Chọn một cách' : 'Cách sửa' }}</legend>
        <div v-if="form" class="flex items-start gap-2.5">
          <input v-if="ways.length > 1" id="cach-bieu-mau" v-model="way" type="radio" name="cach-sua" value="bieu-mau" class="mt-1 accent-blue" />
          <div class="min-w-0">
            <component :is="ways.length > 1 ? 'label' : 'p'" :for="ways.length > 1 ? 'cach-bieu-mau' : undefined" class="font-semibold" :class="ways.length > 1 && 'cursor-pointer'">Sửa biểu mẫu gửi</component>
            <p class="wrap-anywhere">{{ deXuatChu(form) }}</p>
            <p class="mt-0.5 text-small text-steel wrap-anywhere">{{ form.lyDo }}</p>
            <DauAi v-if="form.boi === 'ai'" nhan="AI gợi ý" class="mt-1" />
          </div>
        </div>
        <div v-if="canRule" class="flex items-start gap-2.5">
          <input v-if="ways.length > 1" id="cach-quy-tac" v-model="way" type="radio" name="cach-sua" value="quy-tac" class="mt-1 accent-blue" />
          <div class="min-w-0 flex-1">
            <component :is="ways.length > 1 ? 'label' : 'p'" :for="ways.length > 1 ? 'cach-quy-tac' : undefined" class="font-semibold" :class="ways.length > 1 && 'cursor-pointer'">Thêm quy tắc báo ngay khi gửi</component>
            <p class="wrap-anywhere">Khi {{ ruleWords(lesson.proposal!, names) }}.</p>
            <p class="mt-0.5 text-small text-steel wrap-anywhere">{{ evidenceLine(lesson.proposal!) }}.</p>
            <div v-if="way === 'quy-tac'" class="mt-3 flex flex-col gap-3">
              <UiField id="quy-tac-chu" :label="`Câu báo cho ${t('nguoiGui')}`" hint="Tối đa 160 ký tự." required><input id="quy-tac-chu" v-model="rule.text" :class="input" maxlength="160" @input="edited" /></UiField>
              <UiField id="quy-tac-tien" :label="`${(names[lesson.proposal!.amount.field] || 'Số tiền').replace(/ \(đồng\)$/, '')} từ (đồng)`" required><input id="quy-tac-tien" v-model="rule.min" :class="input" inputmode="numeric" @input="edited" /></UiField>
              <p class="text-small text-steel">{{ T('quyTrinh') }} có bản mới ngay sau khi bạn bấm. {{ T('hoSo') }} đang xử lý không đổi.</p>
            </div>
          </div>
        </div>
      </fieldset>
      <div aria-live="polite" class="flex flex-col gap-2">
        <UiAlert v-for="(f, k) in findings" :key="k" :tone="f.severity === 'error' ? 'error' : 'wait'">{{ f.message }}</UiAlert>
        <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      </div>
      <label v-if="!reading" class="flex items-start gap-2.5 border-t border-ash pt-3">
        <input id="nhac-khi-dien" type="checkbox" role="switch" :class="toggle" :checked="!lesson.hidden" :disabled="working" @change="remind(($event.target as HTMLInputElement).checked)" />
        <span class="min-w-0"><span class="block font-semibold">Nhắc {{ t('nguoiGui') }} khi điền</span><span class="block text-small text-steel">Biểu mẫu gửi hiện lý do này để họ tránh. Bật hoặc tắt là có hiệu lực ngay.</span></span>
      </label>
    </template>
  </UiDialog>
</template>
