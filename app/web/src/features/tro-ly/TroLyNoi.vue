<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One assistant on every page but the canvas (spec AI làm giúp, K3+K4), as a chat: a round button that can be dragged
     anywhere opens a messenger-style window beside it. The person's messages are blue on the right, the assistant's grey
     on the left with the sources it read; suggestion bubbles float above the box. The talk is kept for this sign-in
     (hoi-thoai.ts): closing the window, a reload or another page keeps it. Esc closes the window. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties, type PropType } from 'vue'
import type { GoiYChiResult, GoiYGia, GoiYNganSach, KhaNangNut } from '../../../../server/tro-ly/types.ts'
import { kc, stream } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { asked } from './ask.ts'
import { apBuoc, docSuyLuan, type SuyLuanStep } from './suy-luan.ts'
import { giuNhap } from './nhap.ts'
import { gon } from './gon.ts'
import { budgetBar } from '../ekg/impact.ts'
import { BADGE, EXAMPLES, MAX, canAsk, errorText } from '../ekg/hoi-dap.ts'
import { readTalk, writeTalk, clampSpot, suggestionsFor, truocTu, nhapTu, soanTu, type ChatAnswer, type ChatCitation, type TalkMessage } from './hoi-thoai.ts'
import type { ActionOutcome } from './lam-giup.ts'
import { trang, thamSo, chiDuoc, moTaTrang, GOI_Y_TRANG, type PageContextRef } from './ngu-canh.ts'
import { revealTarget } from '../../core/target.ts'
import BuocSuyLuan from './BuocSuyLuan.vue'
import GoiYTroLy from './GoiYTroLy.vue'
import GiaDiem from './GiaDiem.vue'
import TheLamGiup from './TheLamGiup.vue'
import TheKhaNang from './TheKhaNang.vue'
import TheBanNhap from './TheBanNhap.vue'
import NutDoThi from '../ekg/NutDoThi.vue'
import UiButton from '../../ui/UiButton.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

type OpenStreamFn = (path: string, opts?: { signal?: AbortSignal }) => Promise<ReadableStream<Uint8Array> | null>
type TroLyAnswerView = ChatAnswer & { answer: { text: string; by: string } }
type AiAnswerMessage = { ai: true; error?: string; cau?: string; answer: TroLyAnswerView; trang?: PageContextRef | null; ketQua?: ActionOutcome; text?: string }
type ChatEntry = { ai: false; text: string } | AiAnswerMessage
type NutDoThiHandle = { open: (key: string) => void; close: () => void; busy: boolean }
type BudgetBarView = { approved: number; pending: number; amount: number; limitAt: number; over: boolean }

const props = defineProps({ busy: String, openStream: { type: Function as PropType<OpenStreamFn>, default: stream } })
const SIZE = 56
const store = (() => { try { return localStorage } catch { return null } })()
const user = kc.tokenParsed?.preferred_username
const sid = kc.tokenParsed?.sid ?? kc.sessionId

const open = ref(false)
const expanded = ref(false)
const tin = ref<ChatEntry[]>(readTalk(store, user, sid) as ChatEntry[])
watch(tin, (v) => writeTalk(store, user, sid, v as TalkMessage[]), { deep: true })
const question = ref('')
const loading = ref(false)
const buoc = ref<SuyLuanStep[]>([])
const nut = ref<NutDoThiHandle | null>(null)
const list = ref<HTMLElement | null>(null)
const box = ref<HTMLTextAreaElement | null>(null)
const navigate = inject(NAVIGATE, null)

// A question a page handed over (see ask.ts) opens the window with it typed in; the person still sends it.
// No text ("Hỏi thêm về hồ sơ này") only opens it.
watch(asked, (a) => {
  if (!a) return
  if (a.text) question.value = String(a.text).slice(0, MAX)
  show()
  if (a.gui && a.text) send()
}, { immediate: true })

async function show() {
  open.value = true
  await nextTick()
  scrollDown()
  box.value?.focus?.()
}
const scrollDown = () => { if (list.value) list.value.scrollTop = list.value.scrollHeight }

let abort: AbortController | null = null
onBeforeUnmount(() => abort?.abort())
// shown: what the bubble says when a tapped choice sends a longer whole question.
async function send(text = question.value, shown: string | null = null) {
  if (!canAsk(text, loading.value)) return
  const cau = text.trim().slice(0, MAX)
  const truoc = truocTu(tin.value as TalkMessage[])
  const nhap = nhapTu(tin.value as TalkMessage[])
  const soan = soanTu(tin.value as TalkMessage[])
  const page = trang.value ? { ...trang.value } : null
  question.value = ''
  tin.value = [...tin.value, { ai: false, text: shown ?? cau }]
  loading.value = true
  buoc.value = []
  nut.value?.close()
  await nextTick(); scrollDown()
  abort = new AbortController()
  try {
    const answer = await docSuyLuan<TroLyAnswerView>({ open: (signal) => props.openStream(`/tro-ly/suy-luan?cau=${encodeURIComponent(cau)}${thamSo(page)}${truoc}${nhap}${soan}`, { signal }),
      onBuoc: (e) => { buoc.value = apBuoc(buoc.value, e); nextTick(scrollDown) }, signal: abort.signal })
    // The page it was asked on, so its ↗ shows only while the person is still there.
    tin.value = [...tin.value, { ai: true, cau, answer, trang: answer.trang ? page : null }]
  } catch (e) {
    if ((e as Error)?.name !== 'AbortError') tin.value = [...tin.value, { ai: true, error: errorText(e) } as ChatEntry]
  } finally {
    loading.value = false
    await nextTick(); scrollDown()
  }
}
function onEnter(e: KeyboardEvent) {
  if (e.shiftKey || e.isComposing) return
  e.preventDefault()
  send()
}
const fresh = () => { abort?.abort(); tin.value = []; buoc.value = []; question.value = '' }
// Quick replies: the choices of a question asked back, else the questions offered by a fixed answer, else those of the page.
const suggestions = computed(() => {
  if (loading.value) return []
  const last = (tin.value.at(-1) as AiAnswerMessage | undefined)?.answer
  if (last?.luaChon?.length) return last.luaChon
  const list = last?.goiY?.length ? last.goiY : suggestionsFor(trang.value ? GOI_Y_TRANG[trang.value.loai] : EXAMPLES, tin.value)
  return list.map((s) => ({ nhan: s, cau: s }))
})
// ↗: the window gets out of the way and the page lands on the item; an item no longer there is said so in the talk.
const missing = ref(new Set<string>())
async function point(i: number, c: ChatCitation) {
  open.value = false
  if (await revealTarget(c.cho!)) return
  missing.value = new Set([...missing.value, `${i}:${c.key}`])
  show()
}
const lastAi = computed(() => tin.value.findLastIndex((m) => m.ai))
// A prepared action's outcome stays with its message, so the card shows as done after a reload.
const ghiKetQua = (i: number, k: ActionOutcome) => { tin.value = tin.value.map((m, j) => (j === i ? { ...m, ketQua: { ...(m as AiAnswerMessage).ketQua, ...k } } as ChatEntry : m)) }

async function dienVaoO(text: string | null | undefined) {
  question.value = String(text ?? '').slice(0, MAX)
  await nextTick()
  box.value?.focus?.()
}
async function chayKhaNang(btn: KhaNangNut | null | undefined) {
  if (!btn) return
  if (btn.loai === 'mo-trang' && btn.trang) {
    navigate?.(btn.trang)
    return
  }
  if (btn.loai === 'gui' && btn.cau) {
    send(btn.cau, btn.nhan === btn.cau ? null : btn.nhan)
    return
  }
  if (btn.loai === 'dien-o' && btn.cau) {
    await dienVaoO(btn.cau)
    return
  }
  if (btn.loai === 'soan') {
    // Keep whatever text the user already typed in `question`; append the short prompt bubble once and focus the input.
    const last = tin.value.at(-1)
    if (!(last?.ai && last.answer?.khongTruoc && last.answer?.answer?.text === btn.loiHoi)) {
      tin.value = [...tin.value, {
        ai: true,
        cau: btn.nhan,
        answer: {
          answer: { text: btn.loiHoi, by: 'tro-ly' },
          citations: [],
          steps: [],
          search: null,
          goiYNhap: btn.goiY ? [btn.goiY] : [],
          khongTruoc: true,
          dangSoan: true,
        },
        trang: null,
      }]
    }
    await nextTick()
    scrollDown()
    box.value?.focus?.()
  }
}

const goiYOf = (m: AiAnswerMessage): GoiYChiResult | null => m.answer?.chi?.goiY as GoiYChiResult | undefined ?? null
const barOf = (m: AiAnswerMessage): BudgetBarView | null | undefined => {
  const n = goiYOf(m)?.nganSach
  return n && budgetBar({ limit: n.han, approved: n.daDung, pending: 0, amount: n.khoanNay })
}
// "Mở bản nháp": hands the latest draft to its form and closes the panel so the user reviews and presses Gửi there.
function moBieuMau(m: AiAnswerMessage) {
  if (!m.answer?.deNghi) return
  giuNhap(m.answer.deNghi, m.answer.deNghi.moTa ?? m.cau, m.answer.aiNgoai)
  closePanel()
  navigate?.('start', { key: m.answer.deNghi.key })
}

// The launcher: dragged anywhere on screen (kept in this browser), a press without moving opens or closes.
const SPOT_KEY = 'placetflow-tro-ly-vi-tri'
const spot = ref({ right: 16, bottom: 16 })
const view = ref({ w: 1440, h: 900, top: 0, kbOpen: false })
const fit = () => {
  const vv = globalThis.visualViewport
  const w = Math.round(vv?.width || innerWidth)
  const h = Math.round(vv?.height || innerHeight)
  const top = Math.round(vv?.offsetTop ?? 0)
  const wasKb = view.value.kbOpen
  const kbOpen = innerHeight - h > 100
  view.value = { w, h, top, kbOpen }
  spot.value = clampSpot(spot.value, innerWidth, innerHeight, SIZE)
  if (!wasKb && kbOpen && open.value) nextTick(scrollDown)
}
let drag: { x: number; y: number; from: { right: number; bottom: number }; moved: boolean } | null = null
function down(e: PointerEvent) {
  if (e.button !== 0) return
  drag = { x: e.clientX, y: e.clientY, from: { ...spot.value }, moved: false }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag) return
  const dx = e.clientX - drag.x
  const dy = e.clientY - drag.y
  if (!drag.moved && Math.hypot(dx, dy) < 6) return
  drag.moved = true
  spot.value = clampSpot({ right: drag.from.right - dx, bottom: drag.from.bottom - dy }, innerWidth, innerHeight, SIZE)
}
function up() {
  if (!drag) return
  const moved = drag.moved
  drag = null
  if (moved) { try { store?.setItem(SPOT_KEY, JSON.stringify(spot.value)) } catch { /* the spot is a convenience */ } return }
  toggle()
}
const closePanel = () => { open.value = false; expanded.value = false }
const toggle = () => (open.value ? closePanel() : show())
const fabHidden = computed(() => expanded.value || (open.value && view.value.w < 640 && view.value.kbOpen))
const isExpandedEmpty = computed(() => expanded.value && !tin.value.length && !loading.value)

async function toggleExpand() {
  const el = box.value
  const start = typeof el?.selectionStart === 'number' ? el.selectionStart : null
  const end = typeof el?.selectionEnd === 'number' ? el.selectionEnd : null
  const hadText = Boolean(question.value)
  expanded.value = !expanded.value
  await nextTick()
  scrollDown()
  if (el && hadText) {
    el.focus?.()
    if (start !== null && end !== null) el.setSelectionRange?.(start, end)
  }
}

// The window sits beside the launcher, on the side with room; when expanded on desktop it opens as a centered workspace
// dialog (max 860x760) so wide screens do not leave empty side wings, while phones keep a full-fit sheet above the keyboard.
const PANEL_W = 384
const EXPANDED_MAX_W = 860
const EXPANDED_MAX_H = 760
const panelStyle = computed<CSSProperties>(() => {
  const { w, h, top, kbOpen } = view.value
  if (expanded.value) {
    if (w < 640) {
      const pad = kbOpen ? 0 : 8
      return { left: `${pad}px`, right: `${pad}px`, top: `${top + pad}px`, height: `${Math.max(220, h - pad * 2)}px`, transformOrigin: 'center center' }
    }
    const width = Math.min(EXPANDED_MAX_W, Math.max(320, w - 48))
    const height = Math.max(360, Math.min(EXPANDED_MAX_H, h - 48))
    const left = Math.round((w - width) / 2)
    const topY = Math.round(top + (h - height) / 2)
    return { left: `${left}px`, top: `${topY}px`, width: `${width}px`, height: `${height}px`, transformOrigin: 'center center' }
  }
  if (w < 640) {
    if (kbOpen) return { left: '8px', right: '8px', top: `${top + 8}px`, height: `${Math.max(220, h - 16)}px`, transformOrigin: 'bottom right' }
    return { left: '12px', right: '12px', top: `${top + 12}px`, height: `${Math.max(240, h - spot.value.bottom - SIZE - 20)}px`, transformOrigin: 'bottom right' }
  }
  const height = Math.min(620, h - 32)
  const btnTop = h - spot.value.bottom - SIZE
  const btnLeft = w - spot.value.right - SIZE
  const clampX = (x: number) => Math.min(Math.max(16, x), w - PANEL_W - 16)
  const clampY = (y: number) => Math.min(Math.max(16, y), h - height - 16)
  // It grows out of the launcher and shrinks back into it, as a messenger bubble does.
  const px = (left: number, topY: number) => ({ left: `${left}px`, top: `${topY}px`, height: `${height}px`,
    transformOrigin: `${btnLeft + SIZE / 2 - left}px ${btnTop + SIZE / 2 - topY}px` })
  // Above or below when it fits there, else to the side, so the window never covers its own button.
  if (btnTop - 24 >= height) return px(clampX(btnLeft + SIZE / 2 - PANEL_W / 2), btnTop - 8 - height)
  if (spot.value.bottom - 24 >= height) return px(clampX(btnLeft + SIZE / 2 - PANEL_W / 2), btnTop + SIZE + 8)
  const left = btnLeft >= PANEL_W + 24 ? btnLeft - 8 - PANEL_W : btnLeft + SIZE + 8
  return px(clampX(left), clampY(btnTop + SIZE / 2 - height / 2))
})

const onKey = (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || !open.value) return
  if (expanded.value) { expanded.value = false; return }
  open.value = false
}
// Going to another page closes the window (the talk stays), so the page it leads to is not hidden.
const shut = () => { closePanel() }
// On a phone the launcher covers the buttons at the end of a row: it steps aside while the page scrolls down.
const aside = ref(false)
let lastY = 0
const onScroll = () => {
  const y = scrollY
  if (Math.abs(y - lastY) < 8) return
  aside.value = innerWidth < 520 && y > lastY && y > 40
  lastY = y
}
onMounted(() => {
  addEventListener('hashchange', shut)
  addEventListener('scroll', onScroll, { passive: true })
  try { const s = JSON.parse(store?.getItem(SPOT_KEY) ?? 'null'); if (s) spot.value = s } catch { /* default spot */ }
  fit()
  addEventListener('keydown', onKey)
  addEventListener('resize', fit)
  globalThis.visualViewport?.addEventListener?.('resize', fit)
  globalThis.visualViewport?.addEventListener?.('scroll', fit)
})
onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  removeEventListener('resize', fit)
  removeEventListener('hashchange', shut)
  removeEventListener('scroll', onScroll)
  globalThis.visualViewport?.removeEventListener?.('resize', fit)
  globalThis.visualViewport?.removeEventListener?.('scroll', fit)
})
</script>

<template>
  <div class="vao-rieng print:hidden">
    <div v-if="open && expanded" class="fixed inset-0 z-30 bg-ink/40 backdrop-blur-xs" aria-hidden="true" @click="expanded = false"></div>
    <Transition enter-from-class="opacity-0 scale-95" leave-to-class="opacity-0 scale-95"
      enter-active-class="transition duration-200 ease-out motion-reduce:transition-none" leave-active-class="transition duration-150 ease-in motion-reduce:transition-none">
    <section v-if="open" id="tro-ly-noi" aria-label="Trợ lý" :role="expanded ? 'dialog' : undefined" :aria-modal="expanded ? 'true' : undefined" :style="panelStyle"
      class="fixed z-40 flex flex-col overflow-hidden rounded-lg border bg-canvas shadow-overlay"
      :class="expanded ? 'border-card-border' : 'border-ash sm:w-chat'">
      <header class="shrink-0 border-b border-ash bg-canvas" :class="expanded ? 'px-5 py-3.5' : 'px-3 py-2.5'">
        <div class="mx-auto flex w-full items-center gap-2" :class="expanded && 'max-w-chat-wide'">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-blue text-canvas" aria-hidden="true">
            <svg viewBox="0 0 24 24" class="size-4" fill="currentColor"><path d="M12 2l1.9 5.6 5.6 1.9-5.6 1.9L12 17l-1.9-5.6-5.6-1.9 5.6-1.9z" /><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" /></svg>
          </span>
          <div class="min-w-0 flex-1">
            <h2 class="text-title text-charcoal" :class="expanded ? 'font-display font-bold' : 'font-semibold'">Trợ lý</h2>
            <p v-if="trang" class="truncate text-micro text-blue">Đang xem: {{ moTaTrang(trang) }}</p>
            <p v-else class="truncate text-micro text-fog">Trả lời từ dữ liệu bạn được xem, kèm nguồn</p>
          </div>
          <button v-if="tin.length" type="button" class="shrink-0 cursor-pointer rounded-pill px-2 py-1 text-micro font-medium whitespace-nowrap text-steel transition-colors hover:bg-paper hover:text-charcoal" @click="fresh">Trò chuyện mới</button>
          <button id="tro-ly-mo-rong" type="button" :aria-label="expanded ? 'Thu nhỏ' : 'Mở rộng'" :title="expanded ? 'Thu nhỏ' : 'Mở rộng'" :aria-pressed="expanded"
            class="flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-pill px-2 text-micro font-medium whitespace-nowrap text-steel transition-colors hover:bg-paper hover:text-charcoal" @mousedown.prevent @click="toggleExpand">
            <svg v-if="!expanded" viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
            <svg v-else viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7" /></svg>
            <span class="hidden sm:inline">{{ expanded ? 'Thu nhỏ' : 'Mở rộng' }}</span>
          </button>
          <button type="button" aria-label="Đóng trợ lý" class="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-pill text-steel transition-colors hover:bg-paper hover:text-charcoal" @click="closePanel">
            <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      </header>

      <div ref="list" class="min-h-0 flex-1 overflow-y-auto bg-paper-soft" :class="expanded ? 'px-5 py-5' : 'px-3 py-4'" aria-live="polite">
        <div v-if="isExpandedEmpty" class="mx-auto flex min-h-full w-full max-w-chat-wide flex-col items-center justify-center gap-4 py-6 text-center">
          <span class="flex size-12 items-center justify-center rounded-card border border-ash bg-blue-tint text-blue shadow-subtle" aria-hidden="true">
            <svg viewBox="0 0 24 24" class="size-6" fill="currentColor"><path d="M12 2l1.9 5.6 5.6 1.9-5.6 1.9L12 17l-1.9-5.6-5.6-1.9 5.6-1.9z" /><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" /></svg>
          </span>
          <div class="flex max-w-lg flex-col items-center gap-1.5">
            <p class="font-display text-heading font-bold text-charcoal">Chào anh/chị, tôi có thể giúp gì hôm nay?</p>
            <p class="text-small text-fog">
              Hỏi tôi về chi tiêu, ngân sách hay {{ t('deNghi') }} của {{ t('donVi') }}; tôi chỉ đọc dữ liệu anh/chị được xem và luôn kèm nguồn.
            </p>
          </div>
          <div v-if="suggestions.length" class="grid w-full max-w-2xl grid-cols-1 gap-2.5 pt-2 text-left sm:grid-cols-2" aria-label="Gợi ý câu hỏi">
            <button v-for="s in suggestions" :key="s.cau" type="button" :disabled="!!busy"
              class="group flex cursor-pointer items-center justify-between gap-3 rounded-md border border-card-border bg-canvas px-3.5 py-3 text-left text-small font-medium text-charcoal shadow-subtle transition-colors hover:border-blue hover:bg-blue-tint hover:text-blue disabled:cursor-not-allowed disabled:opacity-55 wrap-anywhere sm:last:odd:col-span-2"
              @click="send(s.cau, s.nhan === s.cau ? null : s.nhan)">
              <span class="min-w-0 flex-1">{{ s.nhan }}</span>
              <span class="shrink-0 text-silver transition-colors group-hover:text-blue" aria-hidden="true">→</span>
            </button>
          </div>
        </div>
        <div v-else class="mx-auto flex w-full flex-col gap-3" :class="expanded && 'max-w-chat-wide'">
        <div class="flex items-end gap-2">
          <span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-blue text-micro font-bold text-canvas" aria-hidden="true">✦</span>
          <p class="max-w-4/5 rounded-lg rounded-bl-input border border-ash bg-canvas px-3.5 py-2.5 text-small text-charcoal">
            Chào anh/chị. Hỏi tôi về chi tiêu, ngân sách hay {{ t('deNghi') }} của {{ t('donVi') }}; tôi chỉ đọc dữ liệu anh/chị được xem và luôn kèm nguồn.
          </p>
        </div>

        <template v-for="(m, i) in tin" :key="i">
          <div v-if="!m.ai" class="flex justify-end">
            <p class="max-w-4/5 rounded-lg rounded-br-input bg-blue px-3.5 py-2.5 text-small whitespace-pre-line text-canvas wrap-anywhere">{{ m.text }}</p>
          </div>
          <div v-else class="flex items-end gap-2">
            <span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-blue text-micro font-bold text-canvas" aria-hidden="true">✦</span>
            <p v-if="m.error" class="min-w-0 flex-1 rounded-lg rounded-bl-input bg-red-tint px-3.5 py-2.5 text-small text-red-deep sm:flex-initial sm:max-w-4/5" role="alert">{{ m.error }}</p>
            <div v-else class="flex min-w-0 flex-1 flex-col gap-2 rounded-lg rounded-bl-input border border-ash bg-canvas px-3.5 py-2.5 text-small text-charcoal sm:flex-initial sm:max-w-4/5">
              <p v-if="m.answer.nguCanhLoi" class="text-micro text-amber">Không đọc được trang đang mở, câu trả lời dựa trên dữ liệu chung.</p>
              <p v-if="m.answer.hieuLa" class="text-micro text-fog">Hiểu là: {{ m.answer.hieuLa }}</p>
              <p v-if="m.answer.answer.text" class="whitespace-pre-line wrap-anywhere">{{ m.answer.answer.text }}</p>
              <TheKhaNang v-if="m.answer.khaNang" :k="m.answer.khaNang" :disabled="loading || !!busy" @hanh-dong="chayKhaNang" />
              <div v-if="m.answer.goiYNhap?.length" class="flex flex-wrap gap-1.5 pt-0.5">
                <button v-for="g in m.answer.goiYNhap" :key="g" type="button" :disabled="loading || !!busy"
                  class="cursor-pointer rounded-input border border-blue bg-paper px-2.5 py-1 text-left text-micro font-medium text-blue hover:bg-blue-tint disabled:cursor-not-allowed disabled:opacity-55 wrap-anywhere"
                  @click="dienVaoO(g)">{{ g }}</button>
              </div>
              <TheLamGiup v-if="m.answer.hanhDong" :h="m.answer.hanhDong" :ket-qua="m.ketQua ?? null" :trang="trang"
                @xong="(k) => ghiKetQua(i, k)" @hoi="(c) => send(c)" />
              <ul v-if="m.answer.citations?.length" class="flex flex-wrap gap-1.5" aria-label="Nguồn">
                <li v-for="c in m.answer.citations" :key="c.key" class="flex min-w-0 max-w-full items-center gap-1">
                  <a v-if="c.href" :href="c.href" class="block min-w-0 max-w-full truncate rounded-pill border border-ash bg-paper px-2 py-0.5 text-micro text-blue hover:border-blue"
                    :title="`${c.kindLabel}: ${c.label}. ${c.line}`" @click="closePanel">{{ c.kindLabel }}: {{ c.label }}</a>
                  <button v-else-if="c.open" type="button" class="block min-w-0 max-w-full cursor-pointer truncate rounded-pill border border-ash bg-paper px-2 py-0.5 text-micro text-blue hover:border-blue"
                    :disabled="nut?.busy" :title="`${c.kindLabel}: ${c.label}. ${c.line}`" @click="nut?.open(c.key)">{{ c.kindLabel }}: {{ c.label }}</button>
                  <span v-else class="block min-w-0 max-w-full truncate rounded-pill border border-ash bg-paper px-2 py-0.5 text-micro text-steel" :title="`${c.kindLabel}: ${c.label}. ${c.line}`">{{ c.kindLabel }}: {{ c.label }}</span>
                  <button v-if="chiDuoc(m, c, trang) && !missing.has(`${i}:${c.key}`)" type="button" :aria-label="`Xem trên trang: ${c.label}`" title="Xem trên trang"
                    class="shrink-0 cursor-pointer rounded-pill border border-blue bg-canvas px-1.5 py-0.5 text-micro font-semibold text-blue hover:bg-blue-tint" @click="point(i, c)">↗</button>
                  <span v-else-if="missing.has(`${i}:${c.key}`)" class="shrink-0 text-micro text-fog">Mục này không còn trên trang</span>
                </li>
              </ul>
              <GoiYTroLy v-if="i === lastAi && goiYOf(m)?.chips.length" :goi-y="goiYOf(m)">
                <template v-if="barOf(m) || (goiYOf(m) as GoiYChiResult).gia" #hinh>
                  <div v-if="barOf(m)" class="relative flex h-3 overflow-hidden rounded-pill bg-paper" role="img"
                    :aria-label="`Đã dùng ${gon(((goiYOf(m) as GoiYChiResult).nganSach as GoiYNganSach).daDung)} · khoản này ${gon(((goiYOf(m) as GoiYChiResult).nganSach as GoiYNganSach).khoanNay)} · còn ${gon(((goiYOf(m) as GoiYChiResult).nganSach as GoiYNganSach).con)}`">
                    <span class="bg-steel" :style="{ width: `${(barOf(m) as BudgetBarView).approved}%` }"></span>
                    <span :class="(barOf(m) as BudgetBarView).over ? 'bg-red' : 'bg-blue'" :style="{ width: `${(barOf(m) as BudgetBarView).amount}%` }"></span>
                  </div>
                  <GiaDiem v-if="(goiYOf(m) as GoiYChiResult).gia" :gia="(goiYOf(m) as GoiYChiResult).gia as GoiYGia" />
                </template>
              </GoiYTroLy>
              <TheBanNhap v-if="m.answer.deNghi" :d="m.answer.deNghi" :disabled="loading || !!busy" @mo="moBieuMau(m)" />
              <div v-if="BADGE[m.answer.answer.by] || m.answer.aiNgoai" class="flex flex-wrap items-center gap-1.5">
                <span v-if="BADGE[m.answer.answer.by]" class="text-micro text-fog">{{ m.answer.answer.by === 'ai' ? `✦ ${BADGE.ai}` : BADGE[m.answer.answer.by] }}</span>
                <NhanAiNgoai v-if="m.answer.aiNgoai" />
              </div>
            </div>
          </div>
        </template>

        <div v-if="loading" class="flex items-end gap-2" role="status">
          <span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-blue text-micro font-bold text-canvas" aria-hidden="true">✦</span>
          <div class="min-w-0 max-w-4/5 rounded-lg rounded-bl-input border border-ash bg-canvas px-3.5 py-2.5 text-small">
            <BuocSuyLuan v-if="buoc.length" :buoc="buoc" :xong="false" />
            <span v-else class="flex gap-1 py-1" aria-label="Trợ lý đang trả lời">
              <span class="size-2 animate-bounce rounded-pill bg-fog"></span>
              <span class="size-2 animate-bounce rounded-pill bg-fog"></span>
              <span class="size-2 animate-bounce rounded-pill bg-fog"></span>
            </span>
          </div>
        </div>
        </div>
      </div>

      <!-- Wrapped suggestion chips: full text always readable in both compact and expanded layouts; hidden when empty expanded view already shows starter cards. -->
      <div v-if="suggestions.length && !isExpandedEmpty" class="shrink-0 border-t border-ash bg-paper-soft" :class="[view.kbOpen ? 'max-h-32 overflow-y-auto py-1.5' : 'py-2', expanded ? 'px-5' : 'px-3']" aria-label="Gợi ý câu hỏi">
        <div class="mx-auto flex w-full flex-wrap gap-1.5" :class="expanded && 'max-w-chat-wide'">
          <button v-for="s in suggestions" :key="s.cau" type="button" :disabled="!!busy"
            class="max-w-full cursor-pointer rounded-input border border-blue bg-canvas px-2.5 py-1 text-left text-micro font-medium text-blue shadow-subtle transition-colors hover:bg-blue-tint disabled:cursor-not-allowed disabled:opacity-55 wrap-anywhere"
            @click="send(s.cau, s.nhan === s.cau ? null : s.nhan)">{{ s.nhan }}</button>
        </div>
      </div>
      <form class="shrink-0 border-t border-ash bg-canvas" :class="expanded ? 'px-5 py-3.5' : 'px-3 py-2.5'" @submit.prevent="send()">
        <div class="mx-auto flex w-full items-end gap-2" :class="expanded ? 'max-w-chat-wide rounded-card border border-smoke bg-canvas p-1.5 pl-3.5 shadow-subtle transition-colors focus-within:border-blue focus-within:shadow-ring' : ''">
          <label for="tro-ly-cau" class="sr-only">Câu hỏi cho trợ lý</label>
          <textarea id="tro-ly-cau" ref="box" v-model="question" rows="1" :maxlength="MAX" placeholder="Nhắn cho trợ lý…"
            class="max-h-28 flex-1 resize-none text-small text-charcoal placeholder:text-fog focus:outline-none"
            :class="expanded ? 'min-h-9 bg-transparent py-1.5' : 'min-h-10 rounded-lg border border-ash bg-paper px-3.5 py-2 focus:border-blue focus:bg-canvas'"
            @keydown.enter="onEnter"></textarea>
          <button type="submit" aria-label="Gửi" :disabled="!canAsk(question, loading || !!busy)"
            class="flex shrink-0 cursor-pointer items-center justify-center rounded-pill bg-blue text-canvas transition-colors hover:bg-blue-deep disabled:cursor-not-allowed disabled:bg-ash disabled:text-fog"
            :class="expanded ? 'size-9' : 'size-10'">
            <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4l17.4-7.5a1 1 0 000-1.8L3.4 3.6a1 1 0 00-1.4 1.1L4 11l9 1-9 1-2 6.3a1 1 0 001.4 1.1z" /></svg>
          </button>
        </div>
      </form>
      <NutDoThi ref="nut" />
    </section>
    </Transition>

    <button type="button" aria-controls="tro-ly-noi" :aria-expanded="open" :aria-label="open ? 'Đóng trợ lý' : 'Mở trợ lý'"
      :title="open ? 'Đóng trợ lý' : 'Trợ lý (kéo để đổi chỗ)'" :style="{ right: `${spot.right}px`, bottom: `${spot.bottom}px` }"
      class="fixed z-40 flex size-14 cursor-pointer touch-none items-center justify-center rounded-pill bg-blue text-canvas shadow-overlay transition select-none hover:bg-blue-deep active:scale-95 motion-reduce:transition-none"
      :class="[fabHidden && 'hidden', aside && !open && 'pointer-events-none translate-y-24 opacity-0']" @focus="aside = false"
      @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="drag = null" @keydown.enter.prevent="toggle" @keydown.space.prevent="toggle">
      <Transition mode="out-in" enter-from-class="opacity-0 -rotate-90 scale-50" leave-to-class="opacity-0 rotate-90 scale-50"
        enter-active-class="transition duration-150 ease-out motion-reduce:transition-none" leave-active-class="transition duration-100 ease-in motion-reduce:transition-none">
      <svg v-if="!open" key="mo" viewBox="0 0 24 24" class="size-7" aria-hidden="true">
        <path fill="currentColor" d="M12 2C6.5 2 2 6.1 2 11.2c0 2.9 1.4 5.4 3.7 7.1V22l3.4-1.9c.9.3 1.9.4 2.9.4 5.5 0 10-4.1 10-9.2S17.5 2 12 2z" />
        <path class="fill-blue" d="M12 6.5l1.1 3.1 3.1 1.1-3.1 1.1L12 15l-1.1-3.2-3.1-1.1 3.1-1.1z" />
      </svg>
      <svg v-else key="dong" viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </Transition>
      <span v-if="loading && !open" class="absolute top-0 right-0 size-3.5 animate-pulse rounded-pill border-2 border-canvas bg-green" aria-hidden="true"></span>
    </button>
  </div>
</template>
