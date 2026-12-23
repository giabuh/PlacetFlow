<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import UiAlert from '@core-ui/UiAlert.vue'
import UiButton from '@core-ui/UiButton.vue'
import UiField from '@core-ui/UiField.vue'
import UiIcon from '@core-ui/UiIcon.vue'
import UiIconButton from '@core-ui/UiIconButton.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import UiPanel from '@core-ui/UiPanel.vue'
import UiSegment from '@core-ui/UiSegment.vue'
import { input, textarea } from '../../../../app/web/src/ui/classes.ts'
import { api } from '../lib/api.ts'
import { readPicked, mergePicked, namedIn } from '../lib/files.ts'
import PageState, { LOADING, OK, failed } from '../components/PageState.vue'
import SignIn from '../components/SignIn.vue'
import type { EntryKind, MeResponse, PackFile, Tag, UploadCheckResponse, UploadResponse } from '../../worker/types.ts'

const route = useRoute()
const at = ref(LOADING)
const signedIn = ref(false)
const tags = ref<Tag[]>([])
const kind = ref<EntryKind>(route.query.kind === 'plugin' ? 'plugin' : 'pack')
const manifest = ref('')
const slug = ref(typeof route.query.slug === 'string' ? route.query.slug : '')
const version = ref('')
const files = ref<PackFile[]>([])
const picked = ref<string[]>([])
const pickError = ref('')
const dragging = ref(false)
const check = ref<UploadCheckResponse | null>(null) // the server's answer for the current input, null while unchecked
const checkError = ref('')
const submitting = ref(false)
const submitError = ref('')
const sent = ref('') // the name of what was sent
let timer: ReturnType<typeof setTimeout> | undefined, seq = 0

const body = computed(() => kind.value === 'plugin'
  ? { kind: 'plugin', manifest: manifest.value, tags: picked.value }
  : { kind: 'pack', slug: slug.value.trim(), version: version.value.trim(), files: files.value, tags: picked.value })
const hasInput = computed(() => (kind.value === 'plugin' ? manifest.value.trim() !== '' : files.value.length > 0))

async function runCheck() {
  const my = ++seq
  checkError.value = ''
  try {
    const r = await api.post<UploadCheckResponse>('/api/upload/check', body.value)
    if (my === seq) check.value = r
  } catch (e) { if (my === seq) checkError.value = (e as Error).message }
}
watch(body, () => {
  check.value = null; checkError.value = ''; submitError.value = ''
  seq++ // an answer on its way is about the old input
  clearTimeout(timer)
  if (hasInput.value) timer = setTimeout(runCheck, 400)
}, { deep: true })

async function load() {
  at.value = LOADING
  try {
    signedIn.value = !!(await api.get<MeResponse>('/api/me')).user
    if (signedIn.value) tags.value = await api.get<Tag[]>('/api/tags')
    at.value = OK
  } catch (e) { at.value = failed(e) }
}
onMounted(load)
onBeforeUnmount(() => clearTimeout(timer))

async function pickManifest(e: Event) {
  const el = e.target as HTMLInputElement
  pickError.value = ''
  try {
    const [first] = await readPicked(el.files!)
    if (first) manifest.value = first.content
  } catch (err) { pickError.value = (err as Error).message }
  el.value = ''
}
async function addFiles(list: FileList | null | undefined) {
  if (!list?.length) return
  pickError.value = ''
  try {
    files.value = await mergePicked(files.value, list)
    const own = namedIn(files.value)
    if (own) { slug.value = own.slug; version.value = own.version }
  } catch (err) { pickError.value = (err as Error).message }
}
async function pickFiles(e: Event) {
  const el = e.target as HTMLInputElement
  await addFiles(el.files)
  el.value = ''
}
function onDrop(e: DragEvent) { dragging.value = false; addFiles(e.dataTransfer?.files) }

const full = computed(() => picked.value.length >= 3)
function toggleTag(id: string) {
  if (picked.value.includes(id)) picked.value = picked.value.filter((t) => t !== id)
  else if (!full.value) picked.value = [...picked.value, id]
}
async function submit() {
  if (!check.value?.ok || submitting.value) return
  submitting.value = true; submitError.value = ''
  const title = check.value.title
  try { await api.post<UploadResponse>('/api/upload', body.value); sent.value = title || slug.value } catch (e) { submitError.value = (e as Error).message }
  submitting.value = false
}
function again() {
  sent.value = ''; manifest.value = ''; slug.value = ''; version.value = ''; files.value = []; picked.value = []; pickError.value = ''
}
const size = (s: string) => `${Math.max(1, Math.round(new TextEncoder().encode(s).length / 1024))} KB`
const picker = 'focus-frame inline-flex h-10 w-fit cursor-pointer items-center gap-2 rounded-button border border-field px-4 font-semibold hover:border-steel hover:bg-paper'
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader title="Đăng mẫu" description="Người kiểm duyệt đọc mẫu của bạn trước khi mọi người thấy." />
    <PageState :at="at" @retry="load" />
    <template v-if="at.state === 'ok'">
      <SignIn v-if="!signedIn" why="Đăng nhập để đăng mẫu" />
      <UiAlert v-else-if="sent" tone="good">
        <p class="font-semibold">Đã gửi “{{ sent }}” để kiểm duyệt</p>
        <p class="mt-1">Kết quả hiện ở Mẫu của tôi. Bạn xóa được mẫu khi chưa ai duyệt.</p>
        <div class="mt-3 flex flex-wrap gap-2"><UiButton href="/cua-toi">Xem mẫu của tôi</UiButton><UiButton variant="quiet" @click="again">Đăng mẫu khác</UiButton></div>
      </UiAlert>

      <div v-else class="grid gap-5 lg:grid-cols-3 lg:items-start">
        <form class="flex min-w-0 flex-col gap-5 lg:col-span-2" @submit.prevent="submit">
          <UiSegment v-model="kind" label="Bạn đăng gì" class="self-start" :items="[{ id: 'pack', label: 'Quy trình, sổ, trang' }, { id: 'plugin', label: 'Tiện ích mở rộng' }]" />

          <UiPanel v-if="kind === 'plugin'" title="Bản kê khai của tiện ích" description="Một tệp plugin.json. Chọn tệp hoặc dán nội dung.">
            <div class="flex flex-col gap-3">
              <label :class="picker"><UiIcon name="upload" />Chọn plugin.json<input type="file" accept=".json,application/json" class="sr-only" @change="pickManifest" /></label>
              <UiField id="manifest" label="Nội dung plugin.json">
                <textarea id="manifest" v-model="manifest" rows="10" spellcheck="false" :class="textarea" class="font-mono" placeholder='{ "id": "ten-tien-ich", "version": "1.0.0", … }'></textarea>
              </UiField>
            </div>
          </UiPanel>

          <UiPanel v-else title="Tệp của mẫu" description="Tệp bạn đã xuất từ PlacetFlow: application.json, resource.json, hoặc mọi tệp của một gói quy trình.">
            <div class="flex flex-col gap-4">
              <label class="focus-frame flex cursor-pointer flex-col items-center gap-1 rounded-card border border-dashed border-field px-4 py-6 text-center" :class="dragging ? 'bg-blue-tint' : 'bg-paper-soft hover:bg-paper'"
                @dragover.prevent="dragging = true" @dragleave.prevent="dragging = false" @drop.prevent="onDrop">
                <UiIcon name="upload" class="size-6 text-fog" />
                <span class="font-semibold">{{ files.length ? 'Chọn thêm tệp' : 'Chọn tệp từ máy' }} hoặc kéo vào đây</span>
                <span class="text-small text-fog">Tối đa 40 tệp, tổng 1 MB. Tệp ZIP cần giải nén trước.</span>
                <input type="file" multiple accept=".json,.txt,.csv,.xml,.dmn" class="sr-only" @change="pickFiles" />
              </label>
              <ul v-if="files.length" class="max-h-72 divide-y divide-ash overflow-y-auto rounded-card border border-ash">
                <li v-for="f in files" :key="f.name" class="flex items-center gap-3 py-1 pr-1.5 pl-3.5">
                  <span class="min-w-0 flex-1 text-small wrap-anywhere">{{ f.name }}</span>
                  <span class="text-micro text-fog tabular-nums">{{ size(f.content) }}</span>
                  <UiIconButton icon="x" :label="`Bỏ tệp ${f.name}`" @click="files = files.filter((x) => x.name !== f.name); pickError = ''" />
                </li>
              </ul>
              <div class="grid gap-4 md:grid-cols-2">
                <UiField id="slug" label="Mã mẫu" required hint="Chữ thường không dấu, số và gạch ngang."><input id="slug" v-model="slug" type="text" autocomplete="off" placeholder="thanh-toan-tam-ung" :class="input" /></UiField>
                <UiField id="ver" label="Phiên bản" required hint="Bản đầu tiên là 1.0.0, bản sau cao hơn."><input id="ver" v-model="version" type="text" autocomplete="off" placeholder="1.0.0" :class="input" /></UiField>
              </div>
            </div>
          </UiPanel>
          <UiAlert v-if="pickError" tone="error">{{ pickError }}</UiAlert>

          <UiPanel title="Chủ đề" :description="`Chọn từ 1 đến 3 chủ đề để người khác tìm thấy. Đã chọn ${picked.length}.`">
            <div role="group" aria-label="Chủ đề" class="flex flex-wrap gap-2">
              <button v-for="t in tags" :key="t.id" type="button" :aria-pressed="picked.includes(t.id)" :disabled="full && !picked.includes(t.id)"
                class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-pill border px-3.5 text-small font-semibold disabled:cursor-not-allowed disabled:opacity-55 pointer-coarse:h-10"
                :class="picked.includes(t.id) ? 'border-blue bg-blue-tint text-blue-deep' : 'border-field hover:bg-paper'" @click="toggleTag(t.id)"><UiIcon v-if="picked.includes(t.id)" name="check" class="size-4" />{{ t.label }}</button>
            </div>
          </UiPanel>

          <UiAlert v-if="submitError" tone="error">{{ submitError }}</UiAlert>
          <div class="flex flex-wrap items-center gap-3">
            <UiButton type="submit" variant="primary" :disabled="!check?.ok" :loading="submitting">Gửi kiểm duyệt</UiButton>
            <span v-if="!check?.ok" class="text-small text-fog">{{ !hasInput ? 'Hãy chọn tệp trước.' : check ? `Còn ${check.problems.length} chỗ cần sửa.` : checkError ? 'Chưa kiểm tra được.' : 'Đang kiểm tra…' }}</span>
          </div>
        </form>

        <aside class="min-w-0" aria-live="polite">
          <UiPanel title="Kiểm tra trước khi gửi">
            <UiAlert v-if="checkError" tone="error">{{ checkError }}<template #action><UiButton size="sm" @click="runCheck">Thử lại</UiButton></template></UiAlert>
            <ul v-else-if="!hasInput" class="flex list-disc flex-col gap-1.5 pl-5 text-small">
              <li>Bỏ tên người, số điện thoại, email và mã số thuế thật.</li>
              <li>Đọc lại tên bước, nhãn và lời hướng dẫn: mọi người sẽ thấy chúng.</li>
              <li v-if="kind === 'pack'">Danh sách nhân viên không được đăng lên.</li>
              <li v-else>Kèm ảnh container hoặc địa chỉ mã nguồn, nếu không thì chưa ai cài được.</li>
            </ul>
            <p v-else-if="!check" class="text-small text-fog">Đang kiểm tra…</p>
            <div v-else class="flex flex-col gap-3">
              <UiAlert v-if="check.ok" tone="good">Gửi được rồi{{ check.title ? `: “${check.title}”` : '' }}.</UiAlert>
              <UiAlert v-else tone="error"><p class="font-semibold">Cần sửa trước khi gửi</p><p v-for="p in check.problems" :key="p" class="mt-1 text-small">{{ p }}</p></UiAlert>
              <UiAlert v-if="check.warnings.length" tone="wait"><p v-for="w in check.warnings" :key="w" class="text-small">{{ w }}</p></UiAlert>
            </div>
          </UiPanel>
        </aside>
      </div>
    </template>
  </div>
</template>
