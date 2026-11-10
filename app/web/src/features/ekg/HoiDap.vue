<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Hỏi đáp (spec 9, D5): ask in plain words, read the answer with its sources; a chip opens the node it cites in a dialog.
     `initial` is an answer to show before any question (the render tests feed it; the page itself starts empty).
     `compact`: the box on Tổng quan, with no empty-answer card. -->
<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { api, stream } from '../../core/api.js'
import { NAVIGATE } from '../../core/run.js'
import { gon } from '../tro-ly/gon.js'
import { budgetBar } from './impact.js'
import { apBuoc, docSuyLuan } from '../tro-ly/suy-luan.js'
import { giuNhap } from '../tro-ly/nhap.js'
import GoiYTroLy from '../tro-ly/GoiYTroLy.vue'
import GiaDiem from '../tro-ly/GiaDiem.vue'
import DoThiSuyLuan from '../tro-ly/DoThiSuyLuan.vue'
import { t } from '../../core/terms.js'
import { textarea } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { BADGE, EXAMPLES, MAX, SEARCH_NOTE, canAsk, errorText, stepText } from './hoi-dap.js'

// cau: a question handed in by a bulletin card ({ text, at }); it fills the box, the reader still presses "Hỏi".
const props = defineProps({ initial: Object, busy: String, initialNodeError: String, compact: Boolean, cau: Object })
// Buttons that wrap their text (UiButton cuts it with an ellipsis): examples and chips can be long at 390 px.
const WRAP = 'max-w-full cursor-pointer rounded-full border-2 border-ash bg-canvas px-3 py-1.5 text-left text-small font-semibold text-charcoal shadow-press-neutral transition hover:bg-paper active:translate-y-0.75 active:shadow-none disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0'
const id = useId()
const question = ref('')
watch(() => props.cau, (c) => { if (c?.text) question.value = String(c.text).slice(0, MAX) })
const answer = ref(props.initial ?? null)
const loading = ref(false)
const error = ref('')
// The nodes opened in the dialog, the last one shown; "Quay lại" pops it.
const stack = ref([])
const nodeError = ref(props.initialNodeError ?? '')
const node = computed(() => stack.value.at(-1))
// The dialog opens only in a browser (its modal helper needs `document`; the render tests run without one).
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const nodeLoading = ref(false)
const top = ref(null)

// The reading streams (GET /tro-ly/suy-luan): each step shows as it runs, and the graph lights the data it read.
const buoc = ref([])
const navigate = inject(NAVIGATE, null)
let abort = null
onBeforeUnmount(() => abort?.abort())
async function ask() {
  if (!canAsk(question.value, loading.value)) return
  loading.value = true
  error.value = ''
  buoc.value = []
  close()
  abort = new AbortController()
  const cau = question.value.trim()
  try {
    answer.value = await docSuyLuan({ open: (signal) => stream(`/tro-ly/suy-luan?cau=${encodeURIComponent(cau)}`, { signal }),
      onBuoc: (e) => { buoc.value = apBuoc(buoc.value, e) }, signal: abort.signal })
    answer.value.cau = cau
  } catch (e) {
    answer.value = null
    if (e?.name !== 'AbortError') error.value = errorText(e)
  } finally {
    loading.value = false
  }
}
const ICON = { dang: '…', xong: '✓', loi: '!' }
const goiY = computed(() => answer.value?.chi?.goiY ?? null)
const ngan = computed(() => goiY.value?.nganSach ?? null)
const bar = computed(() => ngan.value && budgetBar({ limit: ngan.value.han, approved: ngan.value.daDung, pending: 0, amount: ngan.value.khoanNay }))
// "Mở biểu mẫu đã điền": the draft goes to the form of this process; the person checks it and presses Gửi there.
function moBieuMau() {
  const d = answer.value?.deNghi
  if (!d) return
  giuNhap(d, answer.value.cau)
  navigate?.('start', { key: d.key })
}

// Loads a node into the dialog on top of the ones already opened.
async function open(key) {
  if (nodeLoading.value) return
  nodeLoading.value = true
  nodeError.value = ''
  const first = !stack.value.length
  try {
    const card = await api(`/hoi-dap/nut/${encodeURIComponent(key)}`)
    stack.value = [...stack.value, card]
    if (!first) { await nextTick(); top.value?.focus() }
  } catch (e) {
    // The answer card stays; the message shows in the dialog.
    nodeError.value = errorText(e)
  } finally {
    nodeLoading.value = false
  }
}
const back = async () => { nodeError.value = ''; stack.value = stack.value.slice(0, -1); await nextTick(); top.value?.focus() }
const close = () => { stack.value = []; nodeError.value = '' }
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
        <DoThiSuyLuan :buoc="buoc" />
        <ol class="flex flex-col gap-1 text-small" aria-live="polite">
          <li v-for="b in buoc" :key="b.ma" class="flex gap-2">
            <span :class="b.trangThai === 'loi' ? 'text-red' : b.trangThai === 'xong' ? 'text-green' : 'text-blue'" aria-hidden="true">{{ ICON[b.trangThai] }}</span>
            <span class="min-w-0 wrap-anywhere"><span class="font-medium">{{ b.nhan }}</span><span v-if="b.chiTiet" class="text-fog"> · {{ b.chiTiet }}</span></span>
          </li>
        </ol>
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
      <template v-if="answer.deNghi" #nut>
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
        <UiBadge :tone="answer.answer.by === 'ai' ? 'current' : 'system'">{{ BADGE[answer.answer.by] }}</UiBadge>
        <UiBadge v-if="SEARCH_NOTE[answer.search]" tone="neutral">{{ SEARCH_NOTE[answer.search] }}</UiBadge>
      </template>
      <div class="flex flex-col gap-4">
        <p class="whitespace-pre-line wrap-anywhere">{{ answer.answer.text }}</p>
        <section v-if="answer.citations.length" aria-labelledby="h-hd-cite">
          <h4 id="h-hd-cite" class="text-small font-medium">Căn cứ</h4>
          <ul class="mt-1.5 flex flex-wrap gap-2">
            <li v-for="c in answer.citations" :key="c.key" class="min-w-0 max-w-full">
              <button v-if="c.open" type="button" :class="WRAP" :disabled="nodeLoading" :title="`${c.kindLabel}: ${c.label}. ${c.line}`" @click="open(c.key)">{{ c.kindLabel }}: {{ c.label }}</button>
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

    <UiDialog :open="mounted && (stack.length > 0 || !!nodeError)" :title="node ? `${node.kindLabel}: ${node.label}` : 'Không mở được'" info @close="close">
      <UiAlert v-if="nodeError" tone="error">{{ nodeError }}</UiAlert>
      <template v-if="node">
        <div ref="top" tabindex="-1" class="sr-only">{{ node.kindLabel }}: {{ node.label }}</div>
        <dl class="flex flex-col gap-1 text-small">
          <div v-for="f in node.facts" :key="f.name" class="flex gap-3">
            <dt class="w-2/5 shrink-0 text-fog wrap-anywhere">{{ f.name }}</dt>
            <dd class="min-w-0 wrap-anywhere">{{ f.value }}</dd>
          </div>
        </dl>
        <section v-if="node.links.length" aria-labelledby="h-hd-links">
          <h4 id="h-hd-links" class="text-small font-medium">Liên quan</h4>
          <ul class="mt-1.5 flex flex-col gap-1.5">
            <li v-for="(l, k) in node.links" :key="`${l.edge}-${l.key}-${k}`">
              <button type="button" :class="WRAP" :disabled="nodeLoading" :title="`${l.edgeLabel}: ${l.kindLabel} ${l.label}`" @click="open(l.key)">{{ l.edgeLabel }}: {{ l.kindLabel }} {{ l.label }}</button>
            </li>
          </ul>
        </section>
        <div v-if="stack.length > 1"><UiButton size="sm" @click="back">Quay lại</UiButton></div>
      </template>
    </UiDialog>
  </div>
</template>
