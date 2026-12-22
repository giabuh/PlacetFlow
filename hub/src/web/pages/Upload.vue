<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../lib/api.ts'
import { readPicked, mergePicked } from '../lib/files.ts'
import SignIn from '../components/SignIn.vue'
import type { EntryKind, MeResponse, MeUser, PackFile, Tag, UploadCheckResponse, UploadResponse } from '../../worker/types.ts'

const route = useRoute()
const user = ref<MeUser | null | undefined>(undefined) // undefined while loading, null when signed out
const tags = ref<Tag[]>([])
const kind = ref<EntryKind>(route.query.kind === 'pack' ? 'pack' : 'plugin')
const manifest = ref('')
const manifestName = ref('')
const slug = ref(typeof route.query.slug === 'string' ? route.query.slug : '')
const version = ref('')
const files = ref<PackFile[]>([])
const picked = ref<string[]>([])
const pickError = ref('')
const dragging = ref(false)
const check = ref<UploadCheckResponse | null>(null) // { ok, problems, warnings, title } of the current input, null while unchecked
const checkError = ref('')
const submitting = ref(false)
const submitError = ref('')
const doneId = ref('')
const packInputEl = ref<HTMLInputElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined, seq = 0

const body = computed(() => kind.value === 'plugin'
  ? { kind: 'plugin', manifest: manifest.value, tags: picked.value }
  : { kind: 'pack', slug: slug.value.trim(), version: version.value.trim(), files: files.value, tags: picked.value })
const hasInput = computed(() => (kind.value === 'plugin' ? manifest.value.trim() !== '' : files.value.length > 0))

watch(body, () => {
  check.value = null; checkError.value = ''; submitError.value = ''
  clearTimeout(timer)
  if (!hasInput.value) return
  const my = ++seq
  timer = setTimeout(async () => {
    try {
      const r = await api.post<UploadCheckResponse>('/api/upload/check', body.value)
      if (my === seq) check.value = r
    } catch (e) { if (my === seq) checkError.value = (e as Error).message }
  }, 400)
}, { deep: true })

onMounted(async () => {
  try { user.value = (await api.get<MeResponse>('/api/me')).user } catch { user.value = null }
  try { tags.value = await api.get<Tag[]>('/api/tags') } catch { tags.value = [] }
})
onBeforeUnmount(() => clearTimeout(timer))

async function pickManifest(e: Event) {
  pickError.value = ''
  try {
    const [first] = await readPicked((e.target as HTMLInputElement).files!)
    if (first) { manifest.value = first.content; manifestName.value = first.name }
  } catch (err) { pickError.value = (err as Error).message }
  (e.target as HTMLInputElement).value = ''
}
function clearManifest() {
  manifest.value = ''; manifestName.value = ''; pickError.value = ''
}

async function addPackFiles(fileList: FileList | null | undefined) {
  if (!fileList?.length) return
  pickError.value = ''
  try {
    files.value = await mergePicked(files.value, fileList)
  } catch (err) { pickError.value = (err as Error).message }
}
async function pickFiles(e: Event) {
  await addPackFiles((e.target as HTMLInputElement).files);
  (e.target as HTMLInputElement).value = ''
}
async function onDrop(e: DragEvent) {
  dragging.value = false
  await addPackFiles(e.dataTransfer?.files)
}
function removeFile(name: string) {
  files.value = files.value.filter((f) => f.name !== name)
  pickError.value = ''
}
function clearAllFiles() {
  files.value = []
  pickError.value = ''
}

function toggleTag(id: string) {
  picked.value = picked.value.includes(id)
    ? picked.value.filter((t) => t !== id)
    : picked.value.length < 3 ? [...picked.value, id] : picked.value
}
async function submit() {
  submitting.value = true; submitError.value = ''
  try { doneId.value = (await api.post<UploadResponse>('/api/upload', body.value)).id } catch (e) { submitError.value = (e as Error).message }
  submitting.value = false
}
function again() {
  doneId.value = ''; manifest.value = ''; manifestName.value = ''; slug.value = ''; version.value = ''; files.value = []; picked.value = []; check.value = null; pickError.value = ''
}

const bytesOf = (s: string) => new TextEncoder().encode(s).length
const fmtKB = (bytes: number) => (bytes < 1024 ? '1 KB' : `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`)
const totalKB = computed(() => Math.max(1, Math.round(files.value.reduce((n, f) => n + bytesOf(f.content), 0) / 1024)))
const tagLabel = (id: string) => tags.value.find((t) => t.id === id)?.label ?? id

function fileMeta(name: string) {
  const low = name.toLowerCase()
  if (low === 'plugin.json') return { badge: 'ERR', cls: 'bg-red-tint text-red-deep', invalid: true }
  if (low.endsWith('.bpmn20.xml')) return { badge: 'BPMN', cls: 'bg-green-tint text-green', invalid: false }
  if (low.endsWith('.dmn')) return { badge: 'DMN', cls: 'bg-amber-tint text-amber', invalid: false }
  if (low.endsWith('.json')) return { badge: 'JSON', cls: 'bg-blue-tint text-blue-deep', invalid: false }
  if (low.endsWith('.csv')) return { badge: 'CSV', cls: 'bg-paper text-slate', invalid: false }
  return { badge: 'TXT', cls: 'bg-paper text-fog', invalid: false }
}

const inputCls = 'w-full rounded-input border border-smoke bg-canvas px-3 py-2 text-body text-ink transition hover:border-smoke-hover focus:border-blue'
const labelCls = 'mb-1.5 block text-small font-semibold text-slate'
</script>

<template>
  <div>
    <div class="mb-5">
      <h1 class="m-0 font-display text-page font-extrabold tracking-page text-ink">Đăng lên kho</h1>
      <p class="mb-0 mt-1 text-body text-fog">Mục mới sẽ vào hàng chờ kiểm duyệt. Khi được duyệt, kho tự ký số Ed25519 và đưa vào danh mục.</p>
    </div>

    <p v-if="user === undefined" class="py-6 text-fog" role="status">Đang tải…</p>
    <SignIn v-else-if="!user" />
    <div v-else-if="doneId" class="rounded-card border border-[#99f6e4] bg-green-tint p-5" role="status">
      <div class="flex items-start gap-3">
        <svg class="mt-0.5 shrink-0 text-green" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
        <div>
          <p class="m-0 font-display text-title font-bold text-green">Đã gửi kiểm duyệt</p>
          <p class="mb-3.5 mt-1 text-slate">Bạn có thể theo dõi trạng thái hoặc rút lại mục này ở trang <RouterLink to="/cua-toi" class="font-semibold text-blue hover:underline">Của tôi</RouterLink>.</p>
          <div class="flex flex-wrap gap-2">
            <RouterLink to="/cua-toi" class="rounded-button bg-blue px-3.5 py-1.5 text-small font-semibold text-canvas hover:bg-blue-deep hover:no-underline">Xem trong Của tôi</RouterLink>
            <button type="button" class="cursor-pointer rounded-button border border-smoke bg-canvas px-3.5 py-1.5 text-small font-semibold text-slate hover:bg-paper" @click="again">Đăng thêm</button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
      <form class="min-w-0 space-y-5 rounded-card border border-ash bg-canvas p-5 shadow-subtle" @submit.prevent="submit">
        <!-- Mode selector cards -->
        <div>
          <span :class="labelCls">Chọn loại đóng góp</span>
          <div role="group" aria-label="Loại" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              :aria-pressed="kind === 'plugin'"
              class="flex cursor-pointer items-start gap-3 rounded-[11px] border p-3 text-left transition"
              :class="kind === 'plugin' ? 'border-blue bg-blue-tint shadow-[0_0_0_1px_#2563eb]' : 'border-ash bg-paper-soft hover:border-smoke-hover hover:bg-canvas'"
              @click="kind = 'plugin'"
            >
              <span
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-input border"
                :class="kind === 'plugin' ? 'border-blue bg-blue text-canvas' : 'border-ash bg-canvas text-steel'"
                aria-hidden="true"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" />
                </svg>
              </span>
              <span class="min-w-0">
                <span class="block text-body font-bold text-ink">Plugin</span>
                <span class="mt-0.5 block text-micro text-fog">1 tệp plugin.json định nghĩa bước tự động</span>
              </span>
            </button>

            <button
              type="button"
              :aria-pressed="kind === 'pack'"
              class="flex cursor-pointer items-start gap-3 rounded-[11px] border p-3 text-left transition"
              :class="kind === 'pack' ? 'border-blue bg-blue-tint shadow-[0_0_0_1px_#2563eb]' : 'border-ash bg-paper-soft hover:border-smoke-hover hover:bg-canvas'"
              @click="kind = 'pack'"
            >
              <span
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-input border"
                :class="kind === 'pack' ? 'border-blue bg-blue text-canvas' : 'border-ash bg-canvas text-steel'"
                aria-hidden="true"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="6" height="6" rx="1" />
                  <rect x="15" y="3" width="6" height="6" rx="1" />
                  <rect x="9" y="15" width="6" height="6" rx="1" />
                  <path d="M6 9v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9M12 14v1" />
                </svg>
              </span>
              <span class="min-w-0">
                <span class="block text-body font-bold text-ink">Gói tài nguyên</span>
                <span class="mt-0.5 block text-micro text-fog">resource.json, application.json hoặc gói BPMN &amp; DMN</span>
              </span>
            </button>
          </div>
        </div>

        <!-- Plugin form -->
        <div v-if="kind === 'plugin'">
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <label for="manifest" class="text-small font-semibold text-slate">Nội dung plugin.json</label>
            <span v-if="manifestName" class="font-mono text-micro text-fog">{{ manifestName }} · {{ fmtKB(bytesOf(manifest)) }}</span>
          </div>
          <textarea id="manifest" v-model="manifest" rows="11" spellcheck="false" :class="inputCls" class="font-mono text-small leading-relaxed" placeholder='{ "id": "ten-plugin", "version": "1.0.0", … }'></textarea>
          <div class="mt-2.5 flex flex-wrap items-center gap-2">
            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-button border border-smoke bg-canvas px-3 py-1.5 text-small font-semibold text-slate transition hover:border-smoke-hover hover:bg-paper hover:text-ink">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              Chọn plugin.json
              <input type="file" accept=".json,application/json" class="sr-only" @change="pickManifest" />
            </label>
            <button
              v-if="manifest"
              type="button"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-button border border-[#fecaca] bg-red-tint px-3 py-1.5 text-small font-semibold text-red-deep transition hover:bg-[#fee2e2]"
              @click="clearManifest"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
              Xoá nội dung đã chọn
            </button>
          </div>
        </div>

        <!-- Pack form -->
        <template v-else>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_168px]">
            <div>
              <label for="slug" :class="labelCls">Mã gói (slug)</label>
              <input id="slug" v-model="slug" type="text" autocomplete="off" :class="inputCls" class="font-mono" placeholder="thanh-toan-tam-ung" />
            </div>
            <div>
              <label for="ver" :class="labelCls">Phiên bản</label>
              <input id="ver" v-model="version" type="text" autocomplete="off" :class="inputCls" class="font-mono" placeholder="1.0.0" />
            </div>
          </div>

          <div>
            <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span class="text-small font-semibold text-slate">Tệp của gói</span>
              <span class="text-micro text-fog">Chọn thêm tệp sẽ gộp vào danh sách hiện có</span>
            </div>

            <label
              class="flex cursor-pointer flex-col items-center gap-2 rounded-md border-[1.5px] border-dashed px-4 py-5 text-center transition"
              :class="dragging ? 'border-blue bg-blue-tint' : 'border-smoke bg-paper-soft hover:border-blue hover:bg-blue-tint/50'"
              @dragover.prevent="dragging = true"
              @dragleave.prevent="dragging = false"
              @drop.prevent="onDrop"
            >
              <span class="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-ash bg-canvas text-blue shadow-subtle" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </span>
              <span class="text-body font-semibold text-ink"><span class="text-blue underline underline-offset-2">Chọn nhiều tệp từ máy</span> hoặc kéo thả vào đây</span>
              <span class="text-micro text-fog">resource.json, application.json hoặc các tệp của gói BPMN · Tối đa 40 tệp, tổng 1 MB</span>
              <input ref="packInputEl" type="file" multiple accept=".json,.txt,.csv,.xml,.dmn" class="sr-only" @change="pickFiles" />
            </label>

            <!-- Interactive selected file list with per-file delete and clear all -->
            <div v-if="files.length" class="mt-3 overflow-hidden rounded-[11px] border border-ash bg-canvas">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash bg-paper-soft px-3 py-2 text-micro">
                <span class="font-semibold text-slate tabular-nums">{{ files.length }} tệp đã chọn · {{ totalKB }} KB</span>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    class="inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-smoke bg-canvas px-2.5 py-1 text-micro font-semibold text-slate transition hover:bg-paper hover:text-ink"
                    @click="packInputEl?.click()"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    Thêm tệp
                  </button>
                  <button
                    type="button"
                    class="inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-[#fecaca] bg-red-tint px-2.5 py-1 text-micro font-semibold text-red-deep transition hover:bg-[#fee2e2]"
                    @click="clearAllFiles"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6" />
                    </svg>
                    Xoá tất cả
                  </button>
                </div>
              </div>

              <ul class="m-0 max-h-72 list-none divide-y divide-paper overflow-y-auto p-0">
                <li
                  v-for="f in files"
                  :key="f.name"
                  class="flex items-center justify-between gap-2.5 px-3 py-2 transition hover:bg-row-hover"
                  :class="fileMeta(f.name).invalid ? 'bg-[#fff7f7]' : ''"
                >
                  <div class="flex min-w-0 flex-1 items-center gap-2">
                    <span class="w-11 shrink-0 rounded-[5px] py-0.5 text-center font-mono text-label font-bold" :class="fileMeta(f.name).cls">{{ fileMeta(f.name).badge }}</span>
                    <span class="truncate font-mono text-small text-ink" :title="f.name">{{ f.name }}</span>
                    <span v-if="fileMeta(f.name).invalid" class="shrink-0 rounded-pill border border-[#fecaca] bg-red-tint px-2 py-0.5 text-[11px] font-semibold text-red-deep whitespace-nowrap">Không hợp lệ trong gói</span>
                  </div>
                  <div class="flex shrink-0 items-center gap-2">
                    <span class="font-mono text-micro text-fog tabular-nums">{{ fmtKB(bytesOf(f.content)) }}</span>
                    <button
                      type="button"
                      :aria-label="'Xoá tệp ' + f.name"
                      :title="'Xoá tệp ' + f.name"
                      class="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[7px] border border-transparent text-fog transition hover:border-[#fecaca] hover:bg-red-tint hover:text-red"
                      @click="removeFile(f.name)"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </template>

        <p v-if="pickError" class="m-0 rounded-input border border-[#fecaca] bg-red-tint px-3 py-2 text-small text-red-deep" role="alert">{{ pickError }}</p>

        <!-- Tags -->
        <div>
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <span class="text-small font-semibold text-slate">Nhãn phân loại</span>
            <span class="text-micro text-fog tabular-nums">Đã chọn {{ picked.length }} / 3</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="t in tags"
              :key="t.id"
              type="button"
              :aria-pressed="picked.includes(t.id)"
              :disabled="!picked.includes(t.id) && picked.length >= 3"
              class="cursor-pointer rounded-pill border px-2.5 py-1 text-small transition disabled:cursor-not-allowed disabled:opacity-45"
              :class="picked.includes(t.id) ? 'border-[#bfdbfe] bg-blue-tint font-semibold text-blue-deep' : 'border-ash bg-canvas text-slate hover:border-smoke-hover hover:bg-row-hover'"
              @click="toggleTag(t.id)"
            >
              {{ t.label }}
            </button>
          </div>
        </div>

        <p v-if="submitError" class="m-0 rounded-input border border-[#fecaca] bg-red-tint p-3 text-small text-red-deep" role="alert">{{ submitError }}</p>

        <div class="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            :disabled="!check?.ok || submitting"
            class="inline-flex cursor-pointer items-center gap-2 rounded-button bg-blue px-4 py-2 font-semibold text-canvas shadow-subtle transition hover:bg-blue-deep disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M22 2 11 13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
            {{ submitting ? 'Đang gửi…' : 'Gửi kiểm duyệt' }}
          </button>
          <span v-if="check?.ok" class="text-micro font-medium text-green">Tất cả kiểm tra đều đạt</span>
          <span v-else-if="check?.problems?.length" class="text-micro text-fog tabular-nums">Còn {{ check.problems.length }} vấn đề cần xử lý</span>
        </div>
      </form>

      <!-- Right-side sticky live validation -->
      <aside class="min-w-0 rounded-card border border-ash bg-canvas p-5 shadow-subtle lg:sticky lg:top-20" aria-live="polite">
        <h2 class="m-0 mb-3 font-display text-title font-bold text-ink">Kiểm tra tự động</h2>

        <div v-if="checkError" class="rounded-[10px] border border-[#fecaca] bg-red-tint p-3 text-small text-red-deep" role="alert">{{ checkError }}</div>

        <template v-else-if="!hasInput">
          <div class="flex items-start gap-2.5 rounded-[10px] border border-ash bg-paper-soft p-3 text-small text-slate">
            <svg class="mt-0.5 shrink-0 text-fog" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
            <span>{{ kind === 'pack' ? 'Chọn hoặc kéo thả các tệp của gói để hệ thống kiểm tra tự động.' : 'Chọn tệp hoặc dán nội dung plugin.json để kiểm tra tự động.' }}</span>
          </div>
          <ul v-if="kind === 'pack'" class="mb-0 mt-3 list-none space-y-1.5 p-0 text-small text-fog">
            <li>Mẫu sổ, tự động hóa, thành phần giao diện, chủ đề và mẫu trang dùng resource.json.</li>
            <li>Ứng dụng chỉ cần một tệp <code class="font-mono text-micro text-slate">application.json</code>. Mã gói và phiên bản phải giống trong tệp.</li>
            <li>Khi xuất, tên nhóm, dữ liệu và thiết lập riêng của đơn vị được thay bằng vị trí trống. Tên bước, nhãn và lời hướng dẫn vẫn giữ nguyên, nên hãy đọc lại trước khi đăng.</li>
            <li>Gói BPMN cần goi.json, don-vi.csv và ít nhất một sơ đồ *.bpmn20.xml.</li>
            <li>• Chọn từ 1 đến 3 nhãn phân loại</li>
          </ul>
        </template>

        <div v-else-if="!check" class="rounded-[10px] border border-ash bg-paper-soft p-3 text-small text-fog" role="status">Đang kiểm tra…</div>

        <template v-else>
          <div v-if="check.ok" class="mb-3 flex items-start gap-2 rounded-[10px] border border-[#99f6e4] bg-green-tint p-3 text-small font-semibold text-green">
            <svg class="mt-0.5 shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>Đạt: sẵn sàng gửi kiểm duyệt{{ check.title ? ' · ' + check.title : '' }}</span>
          </div>

          <div v-else class="mb-3 flex items-start gap-2 rounded-[10px] border border-[#fecaca] bg-red-tint p-3 text-small font-semibold text-red-deep">
            <svg class="mt-0.5 shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="m15 9-6 6M9 9l6 6" />
            </svg>
            <span>Cần sửa {{ check.problems.length }} vấn đề trước khi gửi</span>
          </div>

          <ul v-if="check.problems.length" class="m-0 list-none space-y-2 p-0">
            <li v-for="p in check.problems" :key="p" class="flex items-start gap-2 break-words text-small text-red-deep">
              <svg class="mt-0.5 shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="m15 9-6 6M9 9l6 6" />
              </svg>
              <span>{{ p }}</span>
            </li>
          </ul>

          <ul v-if="check.warnings.length" class="m-0 mt-3 list-none space-y-2 p-0">
            <li v-for="w in check.warnings" :key="w" class="flex items-start gap-2 break-words text-small text-amber">
              <svg class="mt-0.5 shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <path d="M12 9v4M12 17h.01" />
              </svg>
              <span>{{ w }}</span>
            </li>
          </ul>
        </template>

        <p class="mb-0 mt-4 border-t border-paper pt-3 text-micro text-fog">
          {{ picked.length ? 'Nhãn: ' + picked.map(tagLabel).join(', ') : 'Chưa chọn nhãn.' }}
        </p>
      </aside>
    </div>
  </div>
</template>
