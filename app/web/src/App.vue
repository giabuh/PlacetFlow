<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, computed, onMounted } from 'vue'
import { kc, api } from './api.js'
import Fields from './Fields.vue'
import Documents from './Documents.vue'

const me = kc.tokenParsed
const roles = me.realm_access?.roles ?? []
const isStaff = roles.includes('ctsv')
const hasDocuments = isStaff || roles.includes('sinh-vien')
const tab = ref('new')
const error = ref('')
const busy = ref('')

const processes = ref([])
const selected = ref(null)
const values = ref({})
const prompt = ref('')

const requests = ref([])
const tasks = ref([])
const task = ref(null)
const taskValues = ref({})

const VERDICT = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-kha-dung': 'AI không khả dụng', 'khong-du-dieu-kien': 'Không đủ điều kiện' }

async function run(label, fn) {
  error.value = ''
  busy.value = label
  try {
    await fn()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = ''
  }
}

const refresh = () => run('Đang tải…', async () => {
  ;[processes.value, requests.value, tasks.value] = await Promise.all([api('/processes'), api('/requests'), api('/tasks')])
})

function pick(p) {
  selected.value = p
  values.value = {}
  prompt.value = ''
}

const draft = () => run('Trợ lý AI đang điền…', async () => {
  const filled = await api('/agent/draft', { method: 'POST', body: { processId: selected.value.id, text: prompt.value } })
  values.value = { ...values.value, ...filled }
})

const upload = (event, id) => run('Đang tải tệp…', async () => {
  const file = event.target.files[0]
  if (!file) return
  const { key } = await api('/files', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURI(file.name) } })
  values.value = { ...values.value, [id]: key }
})

const submit = () => run('Đang gửi…', async () => {
  await api('/requests', { method: 'POST', body: { processId: selected.value.id, values: values.value } })
  selected.value = null
  tab.value = 'mine'
  await refresh()
})

const openTask = (id) => run('Đang mở…', async () => {
  task.value = await api(`/tasks/${id}`)
  taskValues.value = Object.fromEntries(task.value.form.filter((f) => f.writable).map((f) => [f.id, f.value ?? '']))
})

const decide = () => run('Đang lưu…', async () => {
  await api(`/tasks/${task.value.id}`, { method: 'POST', body: { values: taskValues.value } })
  task.value = null
  await refresh()
})

const download = (key) => run('Đang tải…', async () => {
  const blob = await api(`/files/${key}`)
  window.open(URL.createObjectURL(blob), '_blank', 'noopener')
})

const openCount = computed(() => tasks.value.length)
const validTasks = computed(() => tasks.value.filter((t) => t.aiVerdict === 'hop-le'))
const batchResult = ref('')

const approveValid = () => run('Đang duyệt…', async () => {
  const { done, skipped } = await api('/tasks/batch', { method: 'POST', body: { ids: validTasks.value.map((t) => t.id), values: { decision: 'duyet' } } })
  batchResult.value = `Đã duyệt ${done.length}, bỏ qua ${skipped.length}`
  await refresh()
})

onMounted(refresh)
</script>

<template>
  <header class="masthead">
    <div>
      <p class="kicker">DX-OS Open-Core · Không gian Quy trình số</p>
      <h1>Trình duyệt số</h1>
    </div>
    <div class="who">
      <span>{{ me.name }} <small>({{ me.preferred_username }})</small></span>
      <button class="link" @click="kc.logout()">Đăng xuất</button>
    </div>
  </header>

  <nav class="tabs" aria-label="Chức năng">
    <button :aria-current="tab === 'new'" @click="tab = 'new'; task = null">Tạo đề nghị</button>
    <button :aria-current="tab === 'mine'" @click="tab = 'mine'; task = null">Đề nghị của tôi</button>
    <button :aria-current="tab === 'tasks'" @click="tab = 'tasks'">
      Việc cần xử lý <span v-if="openCount" class="badge">{{ openCount }}</span>
    </button>
    <button v-if="hasDocuments" :aria-current="tab === 'docs'" @click="tab = 'docs'; task = null">Giấy tờ</button>
    <button class="link refresh" :disabled="!!busy" @click="refresh">Làm mới</button>
  </nav>

  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-if="busy" class="status" role="status">{{ busy }}</p>

  <main>
    <!-- New request: any deployed process shows up here, its form comes from the BPMN file. -->
    <section v-if="tab === 'new'" aria-labelledby="h-new">
      <h2 id="h-new" class="sr-only">Tạo đề nghị</h2>
      <div v-if="!selected" class="catalog">
        <button v-for="p in processes" :key="p.id" class="doc-type" @click="pick(p)">
          <span class="doc-name">{{ p.name }}</span>
          <span class="doc-meta">{{ p.fields.length }} trường · {{ p.key }}</span>
        </button>
        <p v-if="!processes.length && !busy">Chưa có quy trình nào được triển khai.</p>
      </div>

      <form v-else class="sheet" @submit.prevent="submit">
        <p class="kicker">Mẫu đề nghị</p>
        <h2>{{ selected.name }}</h2>

        <div class="assist">
          <label for="assist">Mô tả bằng lời, trợ lý AI điền giúp — bạn kiểm tra lại trước khi gửi</label>
          <div class="assist-row">
            <textarea id="assist" v-model="prompt" rows="2" placeholder="Ví dụ: Em cần giấy xác nhận để đi xe buýt"></textarea>
            <button type="button" :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</button>
          </div>
        </div>

        <div class="grid"><Fields v-model="values" :fields="selected.fields" @upload="upload" /></div>

        <div class="actions">
          <button type="button" class="link" @click="selected = null">Quay lại</button>
          <button type="submit" class="primary" :disabled="!!busy">Gửi đề nghị</button>
        </div>
      </form>
    </section>

    <section v-if="tab === 'mine'" aria-labelledby="h-mine">
      <h2 id="h-mine" class="sr-only">Đề nghị của tôi</h2>
      <p v-if="!requests.length && !busy">Bạn chưa gửi đề nghị nào.</p>
      <article v-for="r in requests" :key="r.id" class="row" :class="{ done: r.done }">
        <div>
          <p class="doc-meta">{{ r.process }} · {{ new Date(r.created_at).toLocaleString('vi-VN') }}</p>
          <h3>{{ r.title }}</h3>
          <p v-if="r.aiReview" class="ai" :data-verdict="r.aiVerdict"><b>AI · {{ VERDICT[r.aiVerdict] }}:</b> {{ r.aiReview }}</p>
          <p v-if="r.comment" class="comment">Ý kiến: {{ r.comment }}</p>
        </div>
        <span v-if="r.done" class="stamp" :data-status="r.status">{{ r.status }}</span>
        <span v-else class="pending">Đang chờ<br /><b>{{ r.status }}</b></span>
      </article>
    </section>

    <section v-if="tab === 'tasks' && !task" aria-labelledby="h-tasks">
      <h2 id="h-tasks" class="sr-only">Việc cần xử lý</h2>
      <p v-if="!tasks.length && !busy">Không có việc nào đang chờ bạn.</p>
      <button v-if="validTasks.length" type="button" class="primary" :disabled="!!busy" @click="approveValid">Duyệt {{ validTasks.length }} hồ sơ hợp lệ</button>
      <p aria-live="polite">{{ batchResult }}</p>
      <button v-for="t in tasks" :key="t.id" class="row as-button" @click="openTask(t.id)">
        <div>
          <p class="doc-meta">{{ t.name }} · từ {{ t.initiator }}</p>
          <h3>{{ t.title }}</h3>
        </div>
        <span v-if="t.aiVerdict" class="pill" :data-verdict="t.aiVerdict">AI: {{ VERDICT[t.aiVerdict] }}</span>
      </button>
    </section>

    <form v-if="tab === 'tasks' && task" class="sheet" @submit.prevent="decide">
      <p class="kicker">{{ task.process }} · người đề nghị: {{ task.initiator }}</p>
      <h2>{{ task.name }}</h2>

      <dl class="details">
        <template v-for="d in task.details" :key="d.id">
          <dt>{{ d.name }}</dt>
          <dd v-if="d.id === 'attachment'"><button type="button" class="link" @click="download(d.value)">{{ d.value.split('/').pop() }}</button></dd>
          <dd v-else>{{ d.value }}</dd>
        </template>
      </dl>

      <aside v-if="task.ai" class="ai-card" :data-verdict="task.ai.verdict" aria-label="Ý kiến trợ lý AI">
        <p class="kicker">Trợ lý AI thẩm định · {{ VERDICT[task.ai.verdict] }}</p>
        <p>{{ task.ai.review }}</p>
        <small>AI chỉ góp ý. Quyết định thuộc về bạn.</small>
      </aside>
      <p v-if="task.issueError" class="error">Chưa cấp được giấy: {{ task.issueError }}</p>
      <p v-if="task.ruleReasons" class="comment">Luật kiểm tra điều kiện: {{ task.ruleReasons }}</p>
      <p v-if="task.lastComment" class="comment">Ý kiến trước: {{ task.lastComment }}</p>

      <div class="grid"><Fields v-model="taskValues" :fields="task.form" /></div>

      <div class="actions">
        <button type="button" class="link" @click="task = null">Quay lại</button>
        <button type="submit" class="primary" :disabled="!!busy">Xác nhận</button>
      </div>
    </form>

    <Documents v-if="tab === 'docs'" :staff="isStaff" />
  </main>
</template>
