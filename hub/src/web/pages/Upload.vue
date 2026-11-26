<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../lib/api.js'
import { readPicked } from '../lib/files.js'
import SignIn from '../components/SignIn.vue'

const user = ref(undefined) // undefined while loading, null when signed out
const tags = ref([])
const kind = ref('plugin')
const manifest = ref('')
const slug = ref('')
const version = ref('')
const files = ref([])
const picked = ref([])
const pickError = ref('')
const check = ref(null) // { ok, problems, warnings } of the current input, null while unchecked
const checkError = ref('')
const submitting = ref(false)
const submitError = ref('')
const doneId = ref('')
let timer, seq = 0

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
      const r = await api.post('/api/upload/check', body.value)
      if (my === seq) check.value = r
    } catch (e) { if (my === seq) checkError.value = e.message }
  }, 400)
}, { deep: true })

onMounted(async () => {
  try { user.value = (await api.get('/api/me')).user } catch { user.value = null }
  try { tags.value = await api.get('/api/tags') } catch { tags.value = [] }
})
onBeforeUnmount(() => clearTimeout(timer))

async function pickManifest(e) {
  pickError.value = ''
  try { manifest.value = (await readPicked(e.target.files))[0]?.content ?? manifest.value } catch (err) { pickError.value = err.message }
  e.target.value = ''
}
async function pickFiles(e) {
  pickError.value = ''
  try { files.value = await readPicked(e.target.files) } catch (err) { pickError.value = err.message; files.value = [] }
  e.target.value = ''
}
function toggleTag(id) {
  picked.value = picked.value.includes(id) ? picked.value.filter((t) => t !== id) : picked.value.length < 3 ? [...picked.value, id] : picked.value
}
async function submit() {
  submitting.value = true; submitError.value = ''
  try { doneId.value = (await api.post('/api/upload', body.value)).id } catch (e) { submitError.value = e.message }
  submitting.value = false
}
function again() { doneId.value = ''; manifest.value = ''; slug.value = ''; version.value = ''; files.value = []; picked.value = []; check.value = null }

const kb = computed(() => Math.max(1, Math.round(files.value.reduce((n, f) => n + f.content.length, 0) / 1024)))
const tagLabel = (id) => tags.value.find((t) => t.id === id)?.label ?? id
const input = 'w-full rounded-input border border-smoke bg-canvas px-3 py-2 hover:border-smoke-hover'
const label = 'mb-1 block text-small font-semibold text-slate'
</script>

<template>
  <div>
    <h1 class="font-display text-page font-bold">Đăng lên kho</h1>
    <p class="text-fog">Mục mới chờ người kiểm duyệt. Được duyệt thì kho ký số và đưa vào danh mục.</p>
    <p v-if="user === undefined" class="py-6 text-fog" role="status">Đang tải…</p>
    <SignIn v-else-if="!user" />
    <div v-else-if="doneId" class="rounded-card border border-[#99f6e4] bg-green-tint p-5" role="status">
      <p class="m-0 text-title font-semibold text-green">Đã gửi kiểm duyệt</p>
      <p class="mb-3 mt-1 text-slate">Bạn sẽ thấy kết quả ở trang <RouterLink to="/cua-toi" class="text-blue hover:underline">Của tôi</RouterLink>.</p>
      <button type="button" class="cursor-pointer rounded-button border border-smoke bg-canvas px-3 py-1.5 hover:bg-paper" @click="again">Đăng thêm</button>
    </div>
    <div v-else class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <form class="min-w-0 space-y-4 rounded-card border border-ash bg-canvas p-4" @submit.prevent="submit">
        <div>
          <span :class="label">Loại</span>
          <div role="group" aria-label="Loại" class="inline-flex overflow-hidden rounded-input border border-smoke">
            <button v-for="[v, t] in [['plugin', 'Plugin'], ['pack', 'Gói quy trình']]" :key="v" type="button" :aria-pressed="kind === v"
              class="cursor-pointer px-3 py-1.5 font-medium" :class="kind === v ? 'bg-blue text-canvas' : 'text-slate hover:bg-paper'" @click="kind = v">{{ t }}</button>
          </div>
        </div>

        <div v-if="kind === 'plugin'">
          <label for="manifest" :class="label">Nội dung plugin.json</label>
          <textarea id="manifest" v-model="manifest" rows="12" spellcheck="false" :class="input" class="font-mono text-small" placeholder='{ "id": "ten-plugin", "version": "1.0.0", … }'></textarea>
          <label class="mt-2 inline-block cursor-pointer rounded-button border border-smoke bg-canvas px-3 py-1.5 hover:bg-paper">Chọn plugin.json
            <input type="file" accept=".json,application/json" class="sr-only" @change="pickManifest" />
          </label>
        </div>
        <template v-else>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px]">
            <div><label for="slug" :class="label">Mã gói (slug)</label><input id="slug" v-model="slug" type="text" autocomplete="off" :class="input" placeholder="thanh-toan-tam-ung" /></div>
            <div><label for="ver" :class="label">Phiên bản</label><input id="ver" v-model="version" type="text" autocomplete="off" :class="input" placeholder="1.0.0" /></div>
          </div>
          <div>
            <span :class="label">Tệp của gói</span>
            <label class="block cursor-pointer rounded-card border border-dashed border-smoke bg-paper-soft px-4 py-5 text-center text-slate hover:border-blue">
              <span class="text-blue">Chọn nhiều tệp</span>
              <span class="mt-1 block text-small text-fog">goi.json, don-vi.csv, *.bpmn20.xml, *.dmn… tối đa 40 tệp, 1 MB</span>
              <input type="file" multiple accept=".json,.txt,.csv,.xml,.dmn" class="sr-only" @change="pickFiles" />
            </label>
            <p v-if="files.length" class="mb-0 mt-2 break-words font-mono text-small text-fog">{{ files.length }} tệp đã chọn · {{ kb }} KB — {{ files.map((f) => f.name).join(', ') }}</p>
          </div>
        </template>
        <p v-if="pickError" class="m-0 text-red" role="alert">{{ pickError }}</p>

        <div>
          <span :class="label">Nhãn (chọn 1 đến 3)</span>
          <div class="flex flex-wrap gap-2">
            <button v-for="t in tags" :key="t.id" type="button" :aria-pressed="picked.includes(t.id)" :disabled="!picked.includes(t.id) && picked.length >= 3"
              class="cursor-pointer rounded-pill border px-2.5 py-0.5 text-small disabled:cursor-not-allowed disabled:opacity-50"
              :class="picked.includes(t.id) ? 'border-[#bfdbfe] bg-blue-tint text-blue-deep' : 'border-smoke bg-canvas text-slate hover:bg-paper'" @click="toggleTag(t.id)">{{ t.label }}</button>
          </div>
        </div>

        <p v-if="submitError" class="m-0 rounded-input border border-[#fecaca] bg-red-tint p-3 text-red-deep" role="alert">{{ submitError }}</p>
        <button type="submit" :disabled="!check?.ok || submitting"
          class="cursor-pointer rounded-button bg-blue px-4 py-2 font-semibold text-canvas hover:bg-blue-deep disabled:cursor-not-allowed disabled:opacity-50">{{ submitting ? 'Đang gửi…' : 'Gửi kiểm duyệt' }}</button>
      </form>

      <aside class="min-w-0 self-start rounded-card border border-ash bg-canvas p-4" aria-live="polite">
        <h2 class="m-0 mb-2 font-display text-title font-semibold">Kiểm tra tự động</h2>
        <p v-if="checkError" class="m-0 text-red" role="alert">{{ checkError }}</p>
        <p v-else-if="!hasInput" class="m-0 text-fog">Chọn hoặc dán nội dung để kiểm tra.</p>
        <p v-else-if="!check" class="m-0 text-fog" role="status">Đang kiểm tra…</p>
        <template v-else>
          <p v-if="check.ok" class="m-0 rounded-input bg-green-tint p-2 text-small text-green">Đạt: không có vấn đề{{ check.title ? ' · ' + check.title : '' }}</p>
          <ul v-if="check.problems.length" class="m-0 list-none space-y-1.5 p-0">
            <li v-for="p in check.problems" :key="p" class="break-words text-small text-red">✕ {{ p }}</li>
          </ul>
          <ul v-if="check.warnings.length" class="m-0 mt-2 list-none space-y-1.5 p-0">
            <li v-for="w in check.warnings" :key="w" class="break-words text-small text-amber">! {{ w }}</li>
          </ul>
        </template>
        <p v-if="picked.length" class="mb-0 mt-3 text-small text-fog">Nhãn: {{ picked.map(tagLabel).join(', ') }}</p>
      </aside>
    </div>
  </div>
</template>
