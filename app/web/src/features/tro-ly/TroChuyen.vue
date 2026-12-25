<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The talk with the assistant, inside its frame (TroLy.vue) and loaded with its first opening. A question stands at the top of what is
     seen; under it one sentence, at most one card, and the sources folded. The talk and the question being typed are kept for this sign-in
     (hoi-thoai.ts): closing the frame, a reload or another page keeps them. A question without an answer, stopped or cut off, can be asked again. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import type { GoiYChiResult, KhaNangNut } from '../../../../server/tro-ly/types.ts'
import type { HoiDapStepSummary } from '../../../../server/ekg/types.ts'
import { kc, stream } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { config, t, T } from '../../core/terms.ts'
import { revealTarget } from '../../core/target.ts'
import { asked } from './ask.ts'
import { apBuoc, docSuyLuan, type SuyLuanStep } from './suy-luan.ts'
import { giuNhap } from './nhap.ts'
import { MAX, canAsk, errorText, nodeName, stepText } from '../ekg/hoi-dap.ts'
import { keyOf, readTalk, readTyped, writeTalk, suggestionsFor, truocTu, nhapTu, soanTu, type ChatAnswer, type ChatCitation, type TalkMessage } from './hoi-thoai.ts'
import type { ActionOutcome } from './lam-giup.ts'
import { trang, thamSo, chiDuoc, goiYTrang, type PageContextRef } from './ngu-canh.ts'
import BuocSuyLuan from './BuocSuyLuan.vue'
import KiemTraChi from './KiemTraChi.vue'
import TheLamGiup from './TheLamGiup.vue'
import TheKhaNang from './TheKhaNang.vue'
import TheBanNhap from './TheBanNhap.vue'
import NutDoThi from '../ekg/NutDoThi.vue'
import { textarea } from '../../ui/classes.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIconButton from '../../ui/UiIconButton.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

type OpenStreamFn = (path: string, opts?: { signal?: AbortSignal; body?: unknown }) => Promise<ReadableStream<Uint8Array> | null>
type AiMessage = Extract<TalkMessage, { ai: true }>
type NutDoThiHandle = { open: (key: string) => void; close: () => void; busy: boolean }

// covers: the frame lies over the page, so it has to leave before the page can show something. nganSach: this person may read a budget.
const props = defineProps({ busy: String, covers: Boolean, nganSach: Boolean, openStream: { type: Function as PropType<OpenStreamFn>, default: stream } })
const emit = defineEmits<{ ready: []; answered: []; hide: []; show: [] }>()
const store = (() => { try { return localStorage } catch { return null } })()
const user = kc.tokenParsed?.preferred_username
const navigate = inject(NAVIGATE, null)

const tin = ref<TalkMessage[]>(readTalk(store, user))
const question = ref(readTyped(store, user))
watch([tin, question], () => writeTalk(store, user, tin.value, question.value), { deep: true })
const loading = ref(false)
const buoc = ref<SuyLuanStep[]>([])
const nut = ref<NutDoThiHandle | null>(null)
const list = ref<HTMLElement | null>(null)
const box = ref<HTMLTextAreaElement | null>(null)

const lastAsk = computed(() => tin.value.findLastIndex((m) => !m.ai))
const last = computed(() => tin.value.at(-1))
const answerOf = (m: TalkMessage | undefined): ChatAnswer | undefined => (m?.ai ? m.answer : undefined)
// The last question at the top of what is seen, its answer under it.
const lastEl = ref<HTMLElement | null>(null)
const keepLast = (el: unknown, i: number) => { if (el && i === lastAsk.value) lastEl.value = el as HTMLElement }
const toQuestion = () => { if (list.value && lastEl.value) list.value.scrollTop = lastEl.value.offsetTop - 12 }
const toEnd = () => { if (list.value) list.value.scrollTop = list.value.scrollHeight }
const focus = () => {
  const el = box.value
  el?.focus?.()
  el?.setSelectionRange?.(el.value.length, el.value.length)
}

let abort: AbortController | null = null
onBeforeUnmount(() => abort?.abort())
// shown: what the talk shows when a tapped choice sends a longer question; page: where it was asked.
async function send(text = question.value, shown: string | null = null, page: PageContextRef | null = trang.value && { ...trang.value }) {
  if (!canAsk(text, loading.value)) return
  const cau = text.trim().slice(0, MAX)
  const body = { cau, ...thamSo(page), ...truocTu(tin.value), ...nhapTu(tin.value), ...soanTu(tin.value) }
  // A tapped choice leaves alone what is being typed.
  if (text === question.value) question.value = ''
  tin.value = [...tin.value, { ai: false, text: shown ?? cau, ...(shown && { cau }), ...(page && { trang: page }) }]
  loading.value = true
  buoc.value = []
  nut.value?.close()
  const { signal } = abort = new AbortController()
  await nextTick(); toQuestion()
  try {
    const answer = await docSuyLuan<ChatAnswer>({ open: () => props.openStream('/tro-ly/suy-luan', { signal, body }),
      onBuoc: (e) => { buoc.value = apBuoc(buoc.value, e) } })
    // The page it was asked on, so "Xem trên trang" shows only while the person is still there.
    if (!signal.aborted) tin.value = [...tin.value, { ai: true, cau, answer, trang: answer.trang ? page : null }]
  } catch (e) {
    if (!signal.aborted) tin.value = [...tin.value, { ai: true, error: errorText(e) }]
  } finally {
    loading.value = false
  }
  if (signal.aborted) return
  emit('answered')
  await nextTick(); toQuestion()
}
function stop() {
  abort?.abort()
  focus()
}
// The last question again, from the page it was asked on.
const unanswered = computed(() => !loading.value && last.value?.ai === false)
function retry() {
  const q = tin.value[lastAsk.value]
  if (!q || q.ai) return
  tin.value = tin.value.slice(0, lastAsk.value)
  send(q.cau ?? q.text, q.cau ? q.text : null, q.trang ?? null)
}
function onEnter(e: KeyboardEvent) {
  if (e.shiftKey || e.isComposing) return
  e.preventDefault()
  send()
}
const fresh = () => { abort?.abort(); tin.value = []; buoc.value = []; question.value = '' }

// What can be asked next: the choices of a question asked back, else what a fixed answer offers, else the things of this page.
const asks = (cau: string): KhaNangNut => ({ nhan: cau, loai: 'gui', cau })
const suggestions = computed<KhaNangNut[]>(() => {
  const answer = answerOf(last.value)
  if (answer?.dangSoan) return (answer.goiYNhap ?? []).map((cau) => ({ nhan: cau, loai: 'dien-o', cau }))
  if (answer?.luaChon?.length) return answer.luaChon.map((c) => ({ ...c, loai: 'gui' }))
  return suggestionsFor(answer?.goiY?.length ? answer.goiY.map(asks) : goiYTrang(trang.value, props.nganSach), tin.value)
})
async function chon(btn: KhaNangNut) {
  if (btn.loai === 'mo-trang') return navigate?.(btn.trang)
  if (btn.loai === 'gui') return send(btn.cau, btn.nhan === btn.cau ? null : btn.nhan)
  if (btn.loai === 'dien-o') {
    question.value = btn.cau.slice(0, MAX)
    await nextTick()
    return focus()
  }
  // The question of a draft is asked here, without the server; what was typed already stays.
  if (!(answerOf(last.value)?.dangSoan)) {
    tin.value = [...tin.value, { ai: true, cau: btn.nhan, answer: { answer: { text: btn.loiHoi, by: 'tro-ly' }, goiYNhap: btn.goiY ? [btn.goiY] : [], khongTruoc: true, dangSoan: true }, trang: null }]
  }
  await nextTick()
  toEnd()
  focus()
}

// To the item on the page: a frame that covers the page leaves first; an item no longer there is said so in the talk.
const missing = ref(new Set<string>())
async function point(i: number, c: ChatCitation) {
  if (props.covers) { emit('hide'); await nextTick() }
  if (await revealTarget(c.cho!)) return
  missing.value = new Set([...missing.value, `${i}:${c.key}`])
  emit('show')
}
// A page the answer sends to is its next step, not a source: it stands under the answer.
const isPage = (c: { kind?: string; href?: string }): boolean => c.kind === 'Trang' && !!c.href
const sources = (a: ChatAnswer) => (a.citations ?? []).filter((c) => !isPage(c))
const toPages = (a: ChatAnswer) => (a.citations ?? []).filter(isPage)
const readSteps = (a: ChatAnswer): string => ((a.steps ?? []) as HoiDapStepSummary[]).map(stepText).join('; ')
// What the rules found about an amount to spend, when they found something.
const checkOf = (a: ChatAnswer): GoiYChiResult | null => (a.chi?.goiY?.chips?.length ? a.chi.goiY as GoiYChiResult : null)
// A prepared action's outcome stays with its message, so the card shows as done after a reload.
const ghiKetQua = (i: number, k: ActionOutcome) => { tin.value = tin.value.map((m, j) => (j === i ? { ...m, ketQua: { ...(m as AiMessage).ketQua, ...k } } as TalkMessage : m)) }
// "Mở bản nháp": hands the draft to its form, where the person checks it and presses Gửi.
function moBieuMau(m: AiMessage) {
  const d = m.answer?.deNghi
  if (!d) return
  giuNhap(d, d.moTa ?? m.cau, m.answer!.aiNgoai, kc.tokenParsed?.sub)
  navigate?.('start', { key: d.key })
}

// A question a page handed over (see ask.ts) comes typed in; the person still sends it, unless they tapped it there (gui).
watch(asked, (a) => {
  if (!a) return
  asked.value = null
  if (!a.text) return
  if (a.gui) send(a.text)
  else question.value = a.text.slice(0, MAX)
}, { immediate: true })

// Signed out in another tab: the talk leaves this one too.
const onStorage = (e: StorageEvent) => { if (e.key === keyOf(user) && e.newValue === null) fresh() }
onMounted(() => {
  addEventListener('storage', onStorage)
  try { store?.removeItem('placetflow-tro-ly-vi-tri') } catch { /* where the old floating button stood */ }
  emit('ready')
})
onBeforeUnmount(() => removeEventListener('storage', onStorage))
defineExpose({ focus, fresh, toQuestion, started: computed(() => tin.value.length > 0) })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div ref="list" class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
      <div class="flex flex-col gap-3">
        <div v-if="!tin.length" class="flex flex-col gap-1">
          <h3 class="font-display text-heading font-bold">Tôi giúp được gì?</h3>
          <p v-if="config.ai" class="text-small text-steel">Hỏi về chi tiêu{{ nganSach ? ', ngân sách' : '' }} hay {{ t('deNghi') }} của {{ t('donVi') }}. Tôi chỉ đọc dữ liệu bạn được xem và luôn kèm nguồn.</p>
          <p v-else class="text-small text-steel">Tôi tra được {{ nganSach ? 'ngân sách, ' : '' }}chi tiêu, việc đang chờ bạn, và soạn sẵn {{ t('deNghi') }}. Hỏi ngắn, nêu rõ {{ t('donVi') }} và thời gian thì dễ trả lời đúng.</p>
        </div>

        <template v-for="(m, i) in tin" :key="i">
          <p v-if="!m.ai" :ref="(el) => keepLast(el, i)" class="max-w-4/5 self-end rounded-card bg-paper px-3 py-2 text-body whitespace-pre-line wrap-anywhere" :class="i > 0 && 'mt-3'"><span class="sr-only">Bạn hỏi: </span>{{ m.text }}</p>
          <UiAlert v-else-if="m.error" tone="error">
            {{ m.error }}
            <template v-if="i === tin.length - 1 && lastAsk >= 0" #action><UiButton size="sm" @click="retry">Thử lại</UiButton></template>
          </UiAlert>
          <div v-else-if="m.answer" class="flex flex-col gap-2 text-body">
            <p v-if="m.answer.nguCanhLoi" class="text-small text-amber">Không đọc được trang đang mở, câu trả lời dựa trên dữ liệu chung.</p>
            <p v-if="m.answer.hieuLa" class="text-small text-fog">Hiểu là: {{ m.answer.hieuLa }}</p>
            <p v-if="m.answer.answer.text" class="whitespace-pre-line wrap-anywhere">{{ m.answer.answer.text }}</p>
            <TheKhaNang v-if="m.answer.khaNang" :k="m.answer.khaNang" :disabled="loading || !!busy" @hanh-dong="chon" />
            <TheLamGiup v-if="m.answer.hanhDong" :h="m.answer.hanhDong" :ket-qua="m.ketQua ?? null" :trang="trang" @xong="(k) => ghiKetQua(i, k)" @hoi="(c) => send(c)" @trang="covers && emit('hide')" />
            <TheBanNhap v-if="m.answer.deNghi" :d="m.answer.deNghi" :disabled="loading || !!busy" @mo="moBieuMau(m)" />
            <template v-if="checkOf(m.answer)">
              <!-- One card: beside a draft the check is folded, its verdict is the sentence above. -->
              <UiDisclosure v-if="m.answer.deNghi">
                <template #summary><span class="text-small">{{ checkOf(m.answer)!.chips.length }} điều đã kiểm tra</span></template>
                <KiemTraChi :goi-y="checkOf(m.answer)!" />
              </UiDisclosure>
              <KiemTraChi v-else :goi-y="checkOf(m.answer)!" />
            </template>
            <div v-if="toPages(m.answer).length" class="flex flex-wrap gap-2">
              <UiButton v-for="c in toPages(m.answer)" :key="c.key" size="sm" :href="c.href" class="max-w-full" @click="covers && emit('hide')"><span class="truncate">{{ nodeName(c.kindLabel, c.label) }}</span></UiButton>
            </div>
            <UiDisclosure v-if="sources(m.answer).length">
              <template #summary><span class="text-small">Nguồn ({{ sources(m.answer).length }})</span></template>
              <ul class="flex flex-col" aria-label="Nguồn">
                <li v-for="c in sources(m.answer)" :key="c.key" class="flex items-center gap-1">
                  <div class="min-w-0 flex-1 py-1">
                    <UiButton v-if="c.href" variant="quiet" size="sm" :href="c.href">{{ nodeName(c.kindLabel, c.label) }}</UiButton>
                    <UiButton v-else-if="c.open" variant="quiet" size="sm" :disabled="nut?.busy" @click="nut?.open(c.key)">{{ nodeName(c.kindLabel, c.label) }}</UiButton>
                    <p v-else class="text-small wrap-anywhere">{{ nodeName(c.kindLabel, c.label) }}</p>
                    <p v-if="c.line" class="text-small text-fog wrap-anywhere">{{ c.line }}</p>
                    <p v-if="missing.has(`${i}:${c.key}`)" class="text-small text-amber">Mục này không còn trên trang.</p>
                  </div>
                  <UiIconButton v-if="chiDuoc(m, c, trang) && !missing.has(`${i}:${c.key}`)" icon="crosshair" size="sm" :label="`Xem trên trang: ${c.label}`" @click="point(i, c)" />
                </li>
              </ul>
              <p v-if="readSteps(m.answer)" class="mt-1 text-small text-fog wrap-anywhere">Đã tra cứu: {{ readSteps(m.answer) }}.</p>
            </UiDisclosure>
            <p v-if="m.answer.answer.by === 'ai' || m.answer.aiNgoai" class="flex flex-wrap items-center gap-1.5 text-micro text-fog">
              <span v-if="m.answer.answer.by === 'ai'">AI viết câu này, số liệu đã đối chiếu.</span>
              <NhanAiNgoai v-if="m.answer.aiNgoai" />
            </p>
          </div>
        </template>

        <div v-if="loading" role="status"><BuocSuyLuan :buoc="buoc" /></div>
        <div v-else-if="unanswered" class="flex flex-wrap items-center gap-2 text-small text-steel">
          <span>Câu này chưa được trả lời.</span>
          <UiButton size="sm" @click="retry">Thử lại</UiButton>
        </div>
        <ul v-else-if="suggestions.length && !(last?.ai && last.error)" class="mt-1 flex flex-col items-start gap-2" :aria-label="tin.length ? 'Hỏi tiếp' : 'Gợi ý'">
          <li v-for="s in suggestions" :key="s.nhan" class="max-w-full"><UiButton size="sm" wrap :disabled="!!busy" @click="chon(s)">{{ s.nhan }}</UiButton></li>
        </ul>
      </div>
    </div>

    <form class="flex shrink-0 items-end gap-2 border-t border-ash p-3 pb-safe" @submit.prevent="send()">
      <label for="tro-ly-cau" class="sr-only">Câu hỏi cho trợ lý</label>
      <textarea id="tro-ly-cau" ref="box" v-model="question" rows="2" :maxlength="MAX" placeholder="Hỏi hoặc nhờ trợ lý…" class="min-w-0 flex-1 resize-none" :class="textarea" @keydown.enter="onEnter"></textarea>
      <UiButton v-if="loading" key="dung" icon="square" @click="stop">Dừng</UiButton>
      <UiButton v-else key="gui" type="submit" variant="primary" :disabled="!canAsk(question, !!busy)">Gửi</UiButton>
    </form>
    <NutDoThi ref="nut" />
  </div>
</template>
