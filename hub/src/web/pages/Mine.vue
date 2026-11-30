<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { api } from '../lib/api.ts'
import { statusLabel, type StatusTone } from '../lib/files.ts'
import SignIn from '../components/SignIn.vue'
import type { MeResponse, MyEntry } from '../../worker/types.ts'

const state = ref('loading') // loading | signedout | ok | error
const rows = ref<MyEntry[]>([])
const error = ref('')
const filter = ref('')
const confirmingId = ref('')
const deletingId = ref('')
const notice = ref('')
const actionError = ref('')

async function load() {
  state.value = 'loading'
  try {
    if (!(await api.get<MeResponse>('/api/me')).user) { state.value = 'signedout'; return }
    rows.value = await api.get<MyEntry[]>('/api/me/entries'); state.value = 'ok'
  } catch (e) { error.value = (e as Error).message; state.value = 'error' }
}
onMounted(load)

const canDelete = (r: MyEntry) => r.status === 'pending' || r.status === 'rejected'
const viewLink = (r: MyEntry) => (r.kind === 'plugin' ? '/plugin/' : '/goi/') + encodeURIComponent(r.slug)
const reuploadLink = (r: MyEntry) => ({ path: '/dang-len', query: { kind: r.kind, slug: r.slug } })

const counts = computed(() => ({
  all: rows.value.length,
  pending: rows.value.filter((r) => r.status === 'pending').length,
  approved: rows.value.filter((r) => r.status === 'approved').length,
  rejected: rows.value.filter((r) => r.status === 'rejected').length,
  revoked: rows.value.filter((r) => r.status === 'revoked').length,
}))
const tabs = computed<[string, string, number][]>(() => [
  ['', 'Tất cả', counts.value.all],
  ['pending', 'Chờ duyệt', counts.value.pending],
  ['approved', 'Đã duyệt', counts.value.approved],
  ['rejected', 'Bị từ chối', counts.value.rejected],
  ...(counts.value.revoked ? [['revoked', 'Đã thu hồi', counts.value.revoked] as [string, string, number]] : []),
])
const visible = computed(() => (filter.value ? rows.value.filter((r) => r.status === filter.value) : rows.value))

async function confirmDelete(r: MyEntry) {
  deletingId.value = r.id
  actionError.value = ''
  notice.value = ''
  try {
    await api.del('/api/me/entries/' + encodeURIComponent(r.id))
    rows.value = rows.value.filter((x) => x.id !== r.id)
    confirmingId.value = ''
    notice.value = `Đã xoá "${r.title || r.slug}" (v${r.version}).`
  } catch (e) {
    actionError.value = (e as Error).message
    confirmingId.value = ''
    load()
  } finally {
    deletingId.value = ''
  }
}

const TONE: Record<StatusTone, string> = {
  amber: 'border-[#fde68a] bg-amber-tint text-amber',
  green: 'border-[#99f6e4] bg-green-tint text-green',
  red: 'border-[#fecaca] bg-red-tint text-red-deep',
}
const th = 'border-b border-ash bg-paper-soft px-4 py-2.5 text-left text-micro font-bold text-fog whitespace-nowrap'
const td = 'border-b border-paper px-4 py-3.5 align-middle'
const date = (s: string) => new Date(s).toLocaleDateString('vi-VN')
</script>

<template>
  <div>
    <div class="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="m-0 font-display text-page font-extrabold tracking-page text-ink">Của tôi</h1>
        <p class="mb-0 mt-1 text-body text-fog">Quản lý các plugin và gói quy trình bạn đã gửi. Mục đang chờ duyệt hoặc bị từ chối có thể rút lại / xoá ngay.</p>
      </div>
      <RouterLink
        v-if="state === 'ok'"
        to="/dang-len"
        class="inline-flex items-center gap-1.5 rounded-button bg-blue px-4 py-2 text-small font-semibold text-canvas shadow-subtle transition hover:bg-blue-deep hover:no-underline"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Đăng mục mới
      </RouterLink>
    </div>

    <p v-if="state === 'loading'" class="py-6 text-fog" role="status">Đang tải…</p>
    <SignIn v-else-if="state === 'signedout'" />
    <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep" role="alert">
      {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
    </div>

    <div v-else-if="!rows.length" class="rounded-card border border-ash bg-canvas px-4 py-12 text-center text-fog">
      <p class="m-0">Bạn chưa đăng mục nào lên kho.</p>
      <RouterLink to="/dang-len" class="mt-3 inline-block rounded-button bg-blue px-4 py-2 text-small font-semibold text-canvas hover:bg-blue-deep hover:no-underline">Đăng lên kho</RouterLink>
    </div>

    <template v-else>
      <div v-if="notice" class="mb-4 flex items-center justify-between gap-3 rounded-input border border-[#99f6e4] bg-green-tint px-3.5 py-2.5 text-small text-green" role="status">
        <span>{{ notice }}</span>
        <button type="button" class="cursor-pointer font-semibold text-green hover:underline" @click="notice = ''">Đóng</button>
      </div>
      <div v-if="actionError" class="mb-4 flex items-center justify-between gap-3 rounded-input border border-[#fecaca] bg-red-tint px-3.5 py-2.5 text-small text-red-deep" role="alert">
        <span>{{ actionError }}</span>
        <button type="button" class="cursor-pointer font-semibold text-red-deep hover:underline" @click="actionError = ''">Đóng</button>
      </div>

      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Lọc trạng thái" class="inline-flex flex-wrap gap-0.5 rounded-[10px] border border-ash bg-paper p-[3px]">
          <button
            v-for="[v, label, n] in tabs"
            :key="v"
            type="button"
            :aria-pressed="filter === v"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-small font-semibold transition whitespace-nowrap"
            :class="filter === v ? 'bg-canvas text-ink shadow-subtle' : 'text-steel hover:text-ink'"
            @click="filter = v; confirmingId = ''"
          >
            <span>{{ label }}</span>
            <span class="text-micro tabular-nums" :class="filter === v ? 'text-blue' : 'text-fog'">{{ n }}</span>
          </button>
        </div>
        <span class="text-micro text-fog">Mục đã duyệt &amp; ký số không thể tự xoá để đảm bảo toàn vẹn chuỗi cung ứng.</span>
      </div>

      <div v-if="!visible.length" class="rounded-card border border-ash bg-canvas px-4 py-10 text-center text-fog">
        Không có mục nào ở trạng thái này.
      </div>

      <div v-else class="overflow-hidden rounded-card border border-ash bg-canvas shadow-subtle">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[760px] border-collapse">
            <thead>
              <tr>
                <th :class="th">Mục</th>
                <th :class="th">Loại</th>
                <th :class="th">Phiên bản</th>
                <th :class="th">Ngày gửi</th>
                <th :class="th">Trạng thái</th>
                <th :class="th" class="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in visible" :key="r.id" class="transition hover:bg-row-hover">
                <td :class="td" class="min-w-48">
                  <div class="break-words font-bold text-ink">{{ r.title || r.slug }}</div>
                  <div class="mt-0.5 font-mono text-micro text-fog">{{ r.slug }}</div>
                </td>
                <td :class="td">
                  <span
                    class="inline-flex items-center rounded-[7px] border px-2 py-0.5 text-micro font-semibold whitespace-nowrap"
                    :class="r.kind === 'plugin' ? 'border-[#ddd6fe] bg-[#f5f3ff] text-violet' : 'border-[#99f6e4] bg-green-tint text-green'"
                  >
                    {{ r.kind === 'plugin' ? 'Plugin' : 'Gói quy trình' }}
                  </span>
                </td>
                <td :class="td" class="whitespace-nowrap">
                  <span class="rounded-[6px] border border-ash bg-paper-soft px-1.5 py-0.5 font-mono text-micro text-fog">v{{ r.version }}</span>
                </td>
                <td :class="td" class="whitespace-nowrap text-small text-fog tabular-nums">{{ date(r.created_at) }}</td>
                <td :class="td" class="min-w-40">
                  <span class="inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-micro font-semibold whitespace-nowrap" :class="TONE[statusLabel(r.status).tone]">
                    <span class="h-1.5 w-1.5 rounded-pill bg-current" aria-hidden="true"></span>
                    {{ statusLabel(r.status).text }}
                  </span>
                  <div v-if="r.reason" class="mt-1.5 max-w-xs break-words text-micro text-red-deep">Lý do: {{ r.reason }}</div>
                </td>
                <td :class="td" class="text-right whitespace-nowrap">
                  <!-- Pending or Rejected: inline 2-step withdraw/delete -->
                  <div v-if="canDelete(r)" class="inline-flex items-center justify-end gap-1.5">
                    <template v-if="confirmingId === r.id">
                      <button
                        type="button"
                        :disabled="deletingId === r.id"
                        class="cursor-pointer rounded-button bg-red px-2.5 py-1 text-micro font-semibold text-canvas transition hover:bg-red-deep disabled:opacity-50"
                        @click="confirmDelete(r)"
                      >
                        {{ deletingId === r.id ? 'Đang xoá…' : 'Xác nhận xoá' }}
                      </button>
                      <button
                        type="button"
                        :disabled="deletingId === r.id"
                        class="cursor-pointer rounded-button border border-smoke bg-canvas px-2.5 py-1 text-micro font-semibold text-slate hover:bg-paper disabled:opacity-50"
                        @click="confirmingId = ''"
                      >
                        Huỷ
                      </button>
                    </template>
                    <template v-else>
                      <RouterLink
                        v-if="r.status === 'rejected'"
                        :to="reuploadLink(r)"
                        class="rounded-button border border-smoke bg-canvas px-2.5 py-1 text-micro font-semibold text-slate transition hover:bg-paper hover:text-ink hover:no-underline"
                      >
                        Đăng lại
                      </RouterLink>
                      <button
                        type="button"
                        class="inline-flex cursor-pointer items-center gap-1.5 rounded-button border border-ash bg-canvas px-2.5 py-1 text-micro font-semibold text-slate transition hover:border-[#fecaca] hover:bg-red-tint hover:text-red-deep"
                        @click="confirmingId = r.id; actionError = ''"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                          <path d="M10 11v6M14 11v6" />
                        </svg>
                        {{ r.status === 'pending' ? 'Rút lại & xoá' : 'Xoá' }}
                      </button>
                    </template>
                  </div>

                  <!-- Approved: signed lock + view on hub -->
                  <div v-else-if="r.status === 'approved'" class="inline-flex items-center justify-end gap-2">
                    <span class="inline-flex items-center gap-1 text-micro text-fog whitespace-nowrap" title="Mục đã ký số công khai nên không thể tự xoá">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="3" y="11" width="18" height="11" rx="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                      Đã ký số
                    </span>
                    <RouterLink
                      :to="viewLink(r)"
                      class="rounded-button border border-smoke bg-canvas px-2.5 py-1 text-micro font-semibold text-slate transition hover:bg-paper hover:text-ink hover:no-underline"
                    >
                      Xem trên kho
                    </RouterLink>
                  </div>

                  <!-- Revoked -->
                  <span v-else class="text-micro text-fog whitespace-nowrap">Đã lưu vết</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
