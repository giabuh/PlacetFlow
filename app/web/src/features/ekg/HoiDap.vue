<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Hỏi đáp (spec 9, D5): ask in plain words, read the answer with its sources; a chip opens the node it cites in a dialog.
     `initial` is an answer to show before any question (the render tests feed it; the page itself starts empty).
     `compact`: the box on Tổng quan, with no empty-answer card. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, useId, watch, type PropType } from 'vue'
import type { HoiDapAskResponse } from '../../../../server/ekg/types.ts'
import type { DeNghiDraft } from '../../../../server/tro-ly/types.ts'
import { kc, stream } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { gon } from '../tro-ly/gon.ts'
import { budgetBar } from './impact.ts'
import { apBuoc, docSuyLuan, type SuyLuanStep } from '../tro-ly/suy-luan.ts'
import { giuNhap } from '../tro-ly/nhap.ts'
import GoiYTroLy from '../tro-ly/GoiYTroLy.vue'
import GiaDiem from '../tro-ly/GiaDiem.vue'
import BuocSuyLuan from '../tro-ly/BuocSuyLuan.vue'
import { t } from '../../core/terms.ts'
import { textarea } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import NutDoThi from './NutDoThi.vue'
import { BADGE, EXAMPLES, MAX, SEARCH_NOTE, canAsk, errorText, stepText } from './hoi-dap.ts'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

type HoiDapAnswerView = HoiDapAskResponse & { cau?: string; deNghi?: DeNghiDraft | null }
type NutDoThiHandle = { open: (key: string) => void; close: () => void; busy: boolean }

// cau: a question handed in by a bulletin card ({ text, at }); it fills the box, the reader still presses "Hỏi".
const props = defineProps({ initial: Object as PropType<HoiDapAnswerView | null>, busy: String, initialNodeError: String, compact: Boolean, cau: Object as PropType<{ text?: string; at?: number } | null> })
// Buttons that wrap their text (UiButton cuts it with an ellipsis): examples and chips can be long at 390 px.
const WRAP = 'max-w-full cursor-pointer rounded-full border-2 border-ash bg-canvas px-3 py-1.5 text-left text-small font-semibold text-charcoal shadow-press-neutral transition hover:bg-paper active:translate-y-0.75 active:shadow-none disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0'
const id = useId()
const question = ref('')
// Immediate: the floating assistant mounts this box only once a card has handed the question over.
watch(() => props.cau, (c) => { if (c?.text) question.value = String(c.text).slice(0, MAX) }, { immediate: true })
const answer = ref<HoiDapAnswerView | null>(props.initial ?? null)
const loading = ref(false)
const error = ref('')
const nut = ref<NutDoThiHandle | null>(null)

// The reading streams (POST /tro-ly/suy-luan): each step shows as it runs, and the graph lights the data it read.
const buoc = ref<SuyLuanStep[]>([])
const navigate = inject(NAVIGATE, null)
let abort: AbortController | null = null
onBeforeUnmount(() => abort?.abort())
async function ask() {
  if (!canAsk(question.value, loading.value)) return
  loading.value = true
  error.value = ''
  buoc.value = []
  nut.value?.close()
  abort = new AbortController()
  const cau = question.value.trim()
  try {
    answer.value = await docSuyLuan<HoiDapAnswerView>({ open: (signal) => stream('/tro-ly/suy-luan', { signal, body: { cau } }),
      onBuoc: (e) => { buoc.value = apBuoc(buoc.value, e) }, signal: abort.signal })
    answer.value.cau = cau
  } catch (e) {
    answer.value = null
    if ((e as { name?: string } | null)?.name !== 'AbortError') error.value = errorText(e)
  } finally {
    loading.value = false
  }
}
const goiY = computed(() => answer.value?.chi?.goiY ?? null)
const ngan = computed(() => goiY.value?.nganSach ?? null as unknown as NonNullable<NonNullable<HoiDapAskResponse['chi']>['goiY']['nganSach']>)
const bar = computed(() => ngan.value && budgetBar({ limit: ngan.value.han, approved: ngan.value.daDung, pending: 0, amount: ngan.value.khoanNay }))
// "Mở biểu mẫu đã điền": the draft goes to the form of this process; the person checks it and presses Gửi there.
function moBieuMau() {
  const d = answer.value?.deNghi
  if (!d) return
  giuNhap(d, answer.value!.cau, answer.value!.aiNgoai, kc.tokenParsed?.sub)
  navigate?.('start', { key: d.key })
}

</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="compact ? 'Hỏi về số liệu' : `Hỏi về chi tiêu, ngân sách và ${t('deNghi')}`" description="Chỉ trả lời từ dữ liệu bạn được xem; mọi con số đều dẫn về nguồn.">
      <form class="flex flex-col gap-3" @submit.prevent="ask">
        <UiField :id="`${id}-q`" label="Câu hỏi">
          <textarea :id="`${id}-q`" v-model="question" :class="textarea" :rows="compact ? 2 : 3" :maxlength="MAX" placeholder="Ví dụ: Ngân sách năm nay còn bao nhiêu?"></textarea>
          <small class="self-end text-micro text-fog">{{ question.length }}/{{ MAX }}</small>
        </UiField>
        <div class="flex flex-wrap items-center gap-2">
          <UiButton type="submit" variant="primary" :disabled="!canAsk(question, loading || !!busy)">Hỏi</UiButton>
          <button v-for="e in EXAMPLES" :key="e" type="button" :class="WRAP" :disabled="loading || !!busy" :title="e" @click="question = e">{{ e }}</button>
        </div>
      </form>
    </UiPanel>

    <UiPanel v-if="buoc.length" title="Trợ lý đang suy luận" :description="loading ? 'Từng bước đọc dữ liệu bạn được xem' : 'Các bước đã làm'">
      <div class="flex flex-col gap-3">
        <BuocSuyLuan :buoc="buoc" :xong="!loading" />
      </div>
    </UiPanel>

    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <p v-else-if="loading && !buoc.length" class="text-body text-fog" role="status">Đang tra cứu và soạn câu trả lời…</p>

    <GoiYTroLy v-if="!loading && goiY?.chips.length" :goi-y="goiY">
      <template v-if="bar || goiY.gia" #hinh>
        <div v-if="bar" class="flex flex-col gap-1">
          <div class="relative flex h-3 overflow-hidden rounded-full bg-paper" role="img"
            :aria-label="`Đã dùng ${gon(ngan.daDung)} · khoản này ${gon(ngan.khoanNay)} · còn ${gon(ngan.con)}`">
            <span class="bg-steel" :style="{ width: `${bar.approved}%` }"></span>
            <span :class="bar.over ? 'bg-red' : 'bg-blue'" :style="{ width: `${bar.amount}%` }"></span>
            <span v-if="bar.over" class="absolute inset-y-0 w-0.5 bg-charcoal" :style="{ left: `${bar.limitAt}%` }"></span>
          </div>
          <p class="text-micro text-fog">Đã dùng {{ gon(ngan.daDung) }} · khoản này {{ gon(ngan.khoanNay) }} · còn {{ gon(ngan.con) }}</p>
        </div>
        <GiaDiem v-if="goiY.gia" :gia="goiY.gia" />
      </template>
      <template v-if="(answer as HoiDapAnswerView).deNghi" #nut>
        <UiButton id="tro-ly-mo-bieu-mau" variant="primary" @click="moBieuMau">Mở biểu mẫu đã điền</UiButton>
        <span class="text-small text-fog">Bạn kiểm tra rồi tự bấm Gửi</span>
      </template>
    </GoiYTroLy>

    <UiPanel v-if="!loading && answer?.deNghi" :title="`Bản nháp: ${answer.deNghi.name}`" description="Chưa gửi đi. Trợ lý chỉ điền sẵn.">
      <div class="flex flex-col gap-2 text-small">
        <p v-if="answer.deNghi.conThieu.length"><span class="font-medium">Còn thiếu:</span> {{ answer.deNghi.conThieu.join(', ') }}</p>
        <p v-if="answer.deNghi.buocDuyet.length"><span class="font-medium">Sẽ qua:</span> {{ answer.deNghi.buocDuyet.join(' → ') }}</p>
        <p v-for="d in answer.deNghi.dieu" :key="`${d.ma}-${d.ref}`" class="wrap-anywhere"><span class="font-medium">Theo {{ d.ref }}:</span> {{ d.tieuDe }}</p>
        <div v-if="!goiY?.chips.length"><UiButton variant="primary" @click="moBieuMau">Mở biểu mẫu đã điền</UiButton></div>
      </div>
    </UiPanel>

    <UiPanel v-if="!loading && !error && answer" title="Câu trả lời">
      <template #actions>
        <DauAi v-if="answer.answer.by === 'ai'" :nhan="BADGE.ai" />
        <UiBadge v-else tone="system">{{ BADGE[answer.answer.by] }}</UiBadge>
        <NhanAiNgoai v-if="answer.aiNgoai" />
        <UiBadge v-if="SEARCH_NOTE[answer.search as string]" tone="neutral">{{ SEARCH_NOTE[answer.search as string] }}</UiBadge>
      </template>
      <div class="flex flex-col gap-4">
        <p class="whitespace-pre-line wrap-anywhere">{{ answer.answer.text }}</p>
        <section v-if="answer.citations.length" aria-labelledby="h-hd-cite">
          <h4 id="h-hd-cite" class="text-small font-medium">Căn cứ</h4>
          <ul class="mt-1.5 flex flex-wrap gap-2">
            <li v-for="c in answer.citations" :key="c.key" class="min-w-0 max-w-full">
              <button v-if="c.open" type="button" :class="WRAP" :disabled="nut?.busy" :title="`${c.kindLabel}: ${c.label}. ${c.line}`" @click="nut?.open(c.key)">{{ c.kindLabel }}: {{ c.label }}</button>
              <UiBadge v-else tone="neutral" :title="`${c.kindLabel}: ${c.label}. ${c.line}`">{{ c.kindLabel }}: {{ c.label }}</UiBadge>
            </li>
          </ul>
        </section>
        <section v-if="answer.steps.length && !buoc.length" aria-labelledby="h-hd-steps">
          <h4 id="h-hd-steps" class="text-small font-medium">Đã tra cứu</h4>
          <ul class="mt-1.5 list-disc pl-5 text-small text-steel">
            <li v-for="(s, k) in answer.steps" :key="k" class="wrap-anywhere">{{ stepText(s) }}</li>
          </ul>
        </section>
      </div>
    </UiPanel>
    <UiPanel v-else-if="!loading && !error && !compact"><p class="text-body text-fog">Chưa có câu hỏi nào. Hãy gõ câu hỏi ở trên hoặc chọn một câu hỏi mẫu.</p></UiPanel>

    <NutDoThi ref="nut" :initial-error="initialNodeError" />
  </div>
</template>
