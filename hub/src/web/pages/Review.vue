<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { api } from '../lib/api.ts'
import { statusLabel } from '../lib/files.ts'
import SignIn from '../components/SignIn.vue'
import type { MeResponse, MyEntry, PackFile, ReviewAction, ReviewDetailResponse, ReviewQueueResponse } from '../../worker/types.ts'

type ReviewDetail = ReviewDetailResponse & { author: string | null }
type ReviewDialog = { resign: true; action?: undefined } | { resign?: false; action: ReviewAction }

const state = ref('loading') // loading | signedout | forbidden | ok | error
const error = ref('')
const queue = ref<ReviewQueueResponse>({ pending: [], decided: [] })
const tab = ref('pending')
const detail = ref<ReviewDetail | null>(null)
const detailError = ref('')
const notice = ref('') // result of the last action, shown above the list
const dlg = ref<ReviewDialog | null>(null) // { action } | { resign: true }
const reason = ref('')
const busy = ref(false)
const dlgError = ref('')
const dlgEl = ref<HTMLElement | null>(null)
let opener: Element | null = null // the button that opened the dialog, focused again on close
watch(dlg, async (now) => {
  if (now) {
    opener = document.activeElement
    await nextTick()
    dlgEl.value?.querySelector<HTMLElement>('textarea, button:last-child')?.focus()
  } else if (opener?.isConnected) { (opener as HTMLElement).focus(); opener = null }
})

async function loadQueue() {
  queue.value = await api.get<ReviewQueueResponse>('/api/review')
}
async function load() {
  state.value = 'loading'
  try {
    const me = (await api.get<MeResponse>('/api/me')).user
    if (!me) { state.value = 'signedout'; return }
    if (!me.maintainer) { state.value = 'forbidden'; return }
    await loadQueue(); state.value = 'ok'
  } catch (e) { error.value = (e as Error).message; state.value = 'error' }
}
onMounted(load)

async function select(row: MyEntry) {
  detailError.value = ''; detail.value = null
  // /api/review/:id has no author (no user join), so keep the one from the list row.
  try { detail.value = { ...(await api.get<ReviewDetailResponse>('/api/review/' + encodeURIComponent(row.id))), author: row.author } } catch (e) { detailError.value = (e as Error).message }
}
const files = computed<PackFile[]>(() => {
  const d = detail.value
  if (!d?.content) return []
  if (d.kind === 'plugin') return [{ name: 'plugin.json', content: d.content }]
  try { return JSON.parse(d.content) } catch { return [] }
})
const name = (d: ReviewDetail | null) => `${d!.title || d!.slug} ${d!.version}`
const date = (s: string | null) => new Date(s!).toLocaleDateString('vi-VN')

const ACTIONS: Record<ReviewAction, { label: string; ask: string; tone: string; needReason: boolean }> = {
  approve: { label: 'Duyệt và ký', ask: 'Duyệt', tone: 'bg-green text-canvas', needReason: false },
  reject: { label: 'Từ chối…', ask: 'Từ chối', tone: 'bg-red text-canvas', needReason: true },
  revoke: { label: 'Thu hồi…', ask: 'Thu hồi', tone: 'bg-red text-canvas', needReason: true },
}
function ask(action: ReviewAction) { dlg.value = { action }; reason.value = ''; dlgError.value = '' }
function askResign() { dlg.value = { resign: true }; dlgError.value = '' }
const reasonOk = computed(() => { const n = reason.value.trim().length; return n >= 5 && n <= 500 })
const needReason = computed(() => !!dlg.value?.action && ACTIONS[dlg.value.action].needReason)

async function confirm() {
  busy.value = true; dlgError.value = ''
  const d = detail.value, resign = dlg.value!.resign, action = dlg.value!.action
  try {
    if (resign) await api.post('/api/review/resign')
    else await api.post(`/api/review/${encodeURIComponent(d!.id)}/${action}`, needReason.value ? { reason: reason.value.trim() } : {})
    notice.value = resign ? 'Đã ký lại danh mục.' : `Đã xử lý: ${name(d)}.`
    dlg.value = null
    if (!resign) detail.value = null
    await loadQueue()
  } catch (e) {
    // Already decided by someone else, or saved but not re-signed: the queue changed, so reload it and close the dialog.
    if ((e as Error).message === 'Mục đã được xử lý' || (e as Error).message.startsWith('Đã lưu quyết định')) {
      notice.value = (e as Error).message + ((e as Error).message.startsWith('Đã lưu') ? ' Hãy bấm "Ký lại danh mục".' : ''); dlg.value = null; detail.value = null
      try { await loadQueue() } catch { /* the notice stays; the list refreshes on retry */ }
    } else dlgError.value = (e as Error).message
  }
  busy.value = false
}

const btn = 'cursor-pointer rounded-button border px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50'
const list = computed(() => queue.value[tab.value as 'pending' | 'decided'])
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h1 class="font-display text-page font-bold">Kiểm duyệt</h1>
        <p class="text-fog">Chỉ người kiểm duyệt thấy trang này.</p>
      </div>
      <button v-if="state === 'ok'" type="button" :class="btn" class="border-smoke bg-canvas text-slate hover:bg-paper" @click="askResign">Ký lại danh mục</button>
    </div>

    <p v-if="state === 'loading'" class="py-6 text-fog" role="status">Đang tải…</p>
    <SignIn v-else-if="state === 'signedout'" />
    <div v-else-if="state === 'forbidden'" class="rounded-card border border-ash bg-canvas px-4 py-10 text-center" role="alert">
      <p class="m-0 text-title font-semibold">403 · Bạn không có quyền kiểm duyệt</p>
      <p class="mb-0 mt-1 text-fog">Trang này chỉ dành cho người kiểm duyệt của kho.</p>
    </div>
    <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep" role="alert">
      {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
    </div>

    <template v-else>
      <p v-if="notice" class="mb-3 rounded-input border border-[#bfdbfe] bg-blue-tint p-3 text-blue-deep" role="status">{{ notice }}</p>
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div class="min-w-0 self-start rounded-card border border-ash bg-canvas p-2">
          <div role="group" aria-label="Danh sách" class="mb-2 flex gap-1">
            <button v-for="[v, t] in [['pending', 'Chờ duyệt (' + queue.pending.length + ')'], ['decided', 'Đã xử lý']]" :key="v" type="button" :aria-pressed="tab === v"
              class="flex-1 cursor-pointer rounded-input px-2 py-1.5 font-medium" :class="tab === v ? 'bg-blue-tint font-semibold text-blue-deep' : 'text-slate hover:bg-paper'" @click="tab = v">{{ t }}</button>
          </div>
          <p v-if="!list.length" class="m-0 px-2 py-6 text-center text-fog">{{ tab === 'pending' ? 'Không có mục nào chờ duyệt.' : 'Chưa có mục nào được xử lý.' }}</p>
          <ul v-else class="m-0 max-h-96 list-none overflow-y-auto p-0">
            <li v-for="e in list" :key="e.id">
              <button type="button" class="w-full cursor-pointer rounded-input border-0 bg-transparent px-2 py-2 text-left hover:bg-paper" :class="detail?.id === e.id ? '!bg-blue-tint' : ''" @click="select(e)">
                <span class="block break-words font-semibold">{{ e.title || e.slug }}</span>
                <span class="block text-small text-fog">{{ e.kind === 'plugin' ? 'Plugin' : 'Gói' }} · {{ e.version }} · @{{ e.author }} · {{ date(tab === 'pending' ? e.created_at : e.decided_at) }}<template v-if="tab === 'decided'"> · {{ statusLabel(e.status).text }}</template></span>
              </button>
            </li>
          </ul>
        </div>

        <div class="min-w-0 rounded-card border border-ash bg-canvas p-4">
          <p v-if="detailError" class="m-0 text-red" role="alert">{{ detailError }}</p>
          <p v-else-if="!detail" class="m-0 text-fog">Chọn một mục để xem nội dung.</p>
          <template v-else>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 class="m-0 break-words font-display text-heading font-semibold">{{ name(detail) }}</h2>
                <p class="m-0 text-small text-fog">{{ detail.kind === 'plugin' ? 'Plugin' : 'Gói quy trình' }} · @{{ detail.author }} · {{ statusLabel(detail.status).text }}<template v-if="detail.reason"> · Lý do: {{ detail.reason }}</template></p>
              </div>
              <div class="flex gap-2">
                <template v-if="detail.status === 'pending'">
                  <button type="button" :class="btn" class="border-red bg-canvas text-red hover:bg-red-tint" @click="ask('reject')">Từ chối…</button>
                  <button type="button" :class="btn" class="border-green bg-green text-canvas" @click="ask('approve')">Duyệt và ký</button>
                </template>
                <button v-else-if="detail.status === 'approved'" type="button" :class="btn" class="border-red bg-canvas text-red hover:bg-red-tint" @click="ask('revoke')">Thu hồi…</button>
              </div>
            </div>

            <p v-if="!detail.problems.length" class="mb-0 mt-3 rounded-input bg-green-tint p-2 text-small text-green">Kiểm tra tự động đạt: 0 vấn đề</p>
            <ul v-else class="mb-0 mt-3 list-none space-y-1 p-0">
              <li v-for="p in detail.problems" :key="p" class="break-words text-small text-red">✕ {{ p }}</li>
            </ul>
            <ul v-if="detail.warnings.length" class="mb-0 mt-2 list-none space-y-1 p-0">
              <li v-for="w in detail.warnings" :key="w" class="break-words text-small text-amber">! {{ w }}</li>
            </ul>
            <p v-if="detail.description" class="mb-0 mt-3 break-words text-slate">{{ detail.description }}</p>

            <h3 class="mb-1 mt-4 font-display text-title font-semibold">Tệp thô ({{ files.length }})</h3>
            <details v-for="f in files" :key="f.name" class="mb-1.5 rounded-input border border-ash">
              <summary class="cursor-pointer break-all px-3 py-1.5 font-mono text-small">{{ f.name }}</summary>
              <pre class="m-0 max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-ash bg-paper-soft p-3 font-mono text-small">{{ f.content }}</pre>
            </details>
          </template>
        </div>
      </div>
    </template>

    <div v-if="dlg" class="fixed inset-0 z-20 flex items-center justify-center bg-ink/40 p-4" @keydown.esc="dlg = null">
      <div ref="dlgEl" role="dialog" aria-modal="true" aria-labelledby="dlg-t" class="w-full max-w-dialog rounded-card bg-canvas p-5 shadow-overlay">
        <h2 id="dlg-t" class="m-0 break-words font-display text-heading font-semibold">
          {{ dlg.resign ? 'Ký lại danh mục?' : `${ACTIONS[dlg.action].ask} “${name(detail)}”?` }}
        </h2>
        <p class="mb-3 mt-2 text-small text-fog">
          {{ dlg.resign ? 'Kho ký lại danh mục hiện tại bằng khoá cộng đồng và gia hạn ngày hết hạn.' : dlg.action === 'approve' ? 'Kho sẽ ký lại danh mục bằng khoá cộng đồng; doanh nghiệp tin khoá này sẽ thấy mục mới ở lần làm mới danh mục kế tiếp.' : 'Người đăng sẽ thấy lý do này.' }}
        </p>
        <template v-if="needReason">
          <label for="ly-do" class="mb-1 block text-small font-semibold text-slate">Lý do (5 đến 500 ký tự)</label>
          <textarea id="ly-do" v-model="reason" rows="3" maxlength="500" class="w-full rounded-input border border-smoke px-3 py-2"></textarea>
        </template>
        <p v-if="dlgError" class="mb-0 mt-2 text-red" role="alert">{{ dlgError }}</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" :class="btn" class="border-smoke bg-canvas hover:bg-paper" :disabled="busy" @click="dlg = null">Huỷ</button>
          <button type="button" :class="[btn, dlg.resign ? 'border-blue bg-blue text-canvas' : ACTIONS[dlg.action].tone]" :disabled="busy || (needReason && !reasonOk)" @click="confirm">{{ busy ? 'Đang xử lý…' : dlg.resign ? 'Ký lại' : ACTIONS[dlg.action].label.replace('…', '') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
