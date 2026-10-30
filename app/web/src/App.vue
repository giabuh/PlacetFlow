<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { kc, api } from './api.js'
import { mergeDraft } from './assistance.js'
import Fields from './Fields.vue'
import Documents from './Documents.vue'
import Admin from './Admin.vue'

const me = kc.tokenParsed
const roles = me.realm_access?.roles ?? []
const tab = ref('new')
const error = ref('')
const busy = ref('')

const processes = ref([])
const selected = ref(null)
const values = ref({})
const prompt = ref('')
const preflight = ref(null)
const insights = ref(null)

const requests = ref([])
const tasks = ref([])
const task = ref(null)
const taskValues = ref({})

const VERDICT = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-kha-dung': 'AI không khả dụng', 'khong-du-dieu-kien': 'Không đủ điều kiện' }
// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => task.value?.form?.some((f) => f.id === 'decision' && f.writable) ?? false)
const handled = ref([])
const insightProcesses = ref([])
const insightKey = ref('')

watch(values, () => { preflight.value = null }, { deep: true, flush: 'sync' })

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
  ;[processes.value, requests.value, tasks.value, handled.value, insightProcesses.value] = await Promise.all([
    api('/processes'), api('/requests'), api('/tasks'), api('/handled'), api('/insights/processes')])
  if (!insightKey.value && insightProcesses.value.length) insightKey.value = insightProcesses.value[0].key
})

function pick(p) {
  selected.value = p
  values.value = {}
  prompt.value = ''
  preflight.value = null
}

async function checkDraft() {
  const processId = selected.value.id
  const snapshot = JSON.stringify(values.value)
  const result = await api('/agent/preflight', { method: 'POST', body: { processId, values: JSON.parse(snapshot) } })
  if (selected.value?.id === processId && JSON.stringify(values.value) === snapshot) preflight.value = result
}

const check = () => run('Đang kiểm tra hồ sơ…', checkDraft)

const draft = () => run('Trợ lý AI đang điền…', async () => {
  const processId = selected.value.id
  const filled = await api('/agent/draft', { method: 'POST', body: { processId, text: prompt.value } })
  if (selected.value?.id !== processId) return
  values.value = mergeDraft(values.value, filled)
  await checkDraft()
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
  tab.value = 'tasks'
})

const clarify = () => run('Đang soạn câu hỏi…', async () => {
  const id = task.value.id
  const snapshot = JSON.stringify(taskValues.value)
  const { comment } = await api(`/tasks/${id}/clarification`, { method: 'POST', body: {} })
  if (task.value?.id !== id) return
  if (JSON.stringify(taskValues.value) !== snapshot) throw new Error('Bạn vừa sửa biểu mẫu. Hãy bấm soạn lại nếu vẫn cần câu hỏi gợi ý.')
  taskValues.value = { ...taskValues.value, decision: 'bo-sung', comment }
})

const loadInsights = () => run('Đang tổng hợp vướng mắc…', async () => {
  tab.value = 'insights'
  task.value = null
  insights.value = null
  insights.value = await api(`/insights?processKey=${encodeURIComponent(insightKey.value)}`)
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
// The BFF skips anything that is not a review step.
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
    <button :aria-current="tab === 'docs'" @click="tab = 'docs'; task = null">Văn bản</button>
    <button v-if="insightProcesses.length" :aria-current="tab === 'insights'" :disabled="!!busy" @click="loadInsights">Vướng mắc</button>
    <button v-if="roles.includes('quan-tri-quy-trinh')" :aria-current="tab === 'admin'" @click="tab = 'admin'; task = null">Quản lý quy trình</button>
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
            <textarea id="assist" v-model="prompt" rows="2" maxlength="2000" placeholder="Ví dụ: Ngân hàng cần giấy xác nhận đang học để vay vốn, thứ Sáu em phải nộp"></textarea>
            <button type="button" :disabled="!prompt.trim() || !!busy" @click="draft">Điền giúp</button>
          </div>
          <small>Trợ lý chỉ điền các trường còn trống. Bạn có thể sửa trực tiếp trên biểu mẫu.</small>
        </div>

        <div class="grid"><Fields v-model="values" :fields="selected.fields" @upload="upload" /></div>

        <div class="preflight-control">
          <button type="button" class="secondary" :disabled="!!busy" @click="check">Kiểm tra trước khi gửi</button>
          <small>Kiểm tra điều kiện và thông tin còn thiếu trước khi tạo hồ sơ.</small>
        </div>
        <aside v-if="preflight" class="ai-card preflight" :data-verdict="preflight.verdict" aria-live="polite" aria-label="Kết quả kiểm tra bản nháp">
          <h3>{{ preflight.missing.length ? 'Cần bổ sung thông tin' : (VERDICT[preflight.verdict] ?? 'Kết quả kiểm tra') }}</h3>
          <p v-if="preflight.missing.length">Bạn bổ sung <a :href="`#f-${preflight.missing[0].id}`">{{ preflight.missing[0].name }}</a> trước nhé.</p>
          <ul v-if="preflight.missing.length > 1">
            <li v-for="field in preflight.missing.slice(1)" :key="field.id">Còn thiếu: <a :href="`#f-${field.id}`">{{ field.name }}</a></li>
          </ul>
          <p>{{ preflight.review }}</p>
          <ul v-if="preflight.nextSteps.length"><li v-for="step in preflight.nextSteps" :key="step">{{ step }}</li></ul>
          <small>Kết quả áp dụng cho bản nháp hiện tại. Hồ sơ được kiểm tra lại sau khi gửi và do cán bộ quyết định.</small>
        </aside>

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
          <p v-if="r.escalation" class="comment warn">Tự động chuyển cấp: {{ r.escalation }}</p>
          <p v-if="r.comment" class="comment">Ý kiến: {{ r.comment }}</p>
          <div v-if="r.guidance" class="guidance">
            <p>{{ r.guidance.summary }}</p>
            <button v-if="r.guidance.nextAction === 'supplement' && r.taskId" type="button" class="secondary" :disabled="!!busy" @click="openTask(r.taskId)">{{ r.guidance.label }}</button>
            <button v-else-if="r.guidance.nextAction === 'documents'" type="button" class="secondary" :disabled="!!busy" @click="tab = 'docs'; task = null">{{ r.guidance.label }}</button>
            <small v-else>{{ r.guidance.label }}</small>
          </div>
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
      <button v-for="t in tasks" :key="t.id" class="row as-button" :disabled="!!busy" @click="openTask(t.id)">
        <div>
          <p class="doc-meta">{{ t.name }} · từ {{ t.initiator }}</p>
          <h3>{{ t.title }}</h3>
          <p v-if="t.escalation" class="comment warn">Tự động chuyển cấp: {{ t.escalation }}</p>
        </div>
        <span v-if="t.aiVerdict" class="pill" :data-verdict="t.aiVerdict">AI: {{ VERDICT[t.aiVerdict] }}</span>
      </button>
      <section v-if="handled.length" aria-labelledby="h-handled">
        <h3 id="h-handled">Đã xử lý, đang chờ bước sau</h3>
        <article v-for="h in handled" :key="h.processInstanceId" class="row">
          <div>
            <p class="doc-meta">{{ h.process }}</p>
            <h3>{{ h.title }}</h3>
            <p v-if="h.escalation" class="comment warn">Tự động chuyển cấp: {{ h.escalation }}</p>
            <p v-if="h.issueError" class="comment warn">{{ h.issueError }}</p>
          </div>
          <span class="pending">Đang chờ<br /><b>{{ h.waitingFor }}</b></span>
        </article>
      </section>
    </section>

    <form v-if="tab === 'tasks' && task" class="sheet" @submit.prevent="decide">
      <p class="kicker">{{ task.process }} · người đề nghị: {{ task.initiator }}</p>
      <h2>{{ task.name }}</h2>

      <dl v-if="isReview" class="details">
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
      <p v-if="task.issueError" class="error">Chưa cấp được văn bản: {{ task.issueError }}</p>
      <p v-if="task.escalation" class="comment warn">Tự động chuyển cấp: {{ task.escalation }}</p>
      <p v-if="task.ruleReasons" class="comment">Luật kiểm tra điều kiện: {{ task.ruleReasons }}</p>
      <p v-if="task.lastComment" class="comment">Ý kiến trước: {{ task.lastComment }}</p>

      <section v-if="isReview && task.changes?.length" class="changes" aria-labelledby="h-changes">
        <h3 id="h-changes">Người gửi đã bổ sung</h3>
        <dl>
          <template v-for="change in task.changes" :key="change.id">
            <dt>{{ change.name }}</dt>
            <dd><span class="change-before">Trước: {{ change.before || '(trống)' }}</span><br />Sau: {{ change.after || '(trống)' }}</dd>
          </template>
        </dl>
      </section>
      <details v-if="task.revisions?.length" class="revisions">
        <summary>Lịch sử bổ sung ({{ task.revisions.length }} lượt)</summary>
        <article v-for="(revision, index) in task.revisions" :key="index">
          <p><b>Lượt {{ index + 1 }}</b><span v-if="revision.at"> · {{ new Date(revision.at).toLocaleString('vi-VN') }}</span></p>
          <p v-if="revision.question || revision.comment">Yêu cầu: {{ revision.question || revision.comment }}</p>
          <p v-for="change in revision.changes ?? []" :key="change.id">{{ change.name }}: {{ change.before || '(trống)' }} → {{ change.after || '(trống)' }}</p>
        </article>
      </details>

      <div v-if="isReview && task.form.some((f) => f.id === 'decision' && f.enumValues?.some((v) => v.id === 'bo-sung'))" class="clarification">
        <button type="button" class="secondary" :disabled="!!busy" @click="clarify">Soạn câu hỏi bổ sung</button>
        <small>Trợ lý điền ý kiến và chọn “Yêu cầu bổ sung”. Bạn chỉnh lại trước khi xác nhận.</small>
      </div>
      <div class="grid"><Fields v-model="taskValues" :fields="task.form" /></div>
      <p v-if="isReview && taskValues.decision === 'bo-sung'" class="comment">Nêu rõ thông tin người gửi cần bổ sung trong ô Ý kiến. Hồ sơ sẽ được trả về để người gửi cập nhật.</p>

      <div class="actions">
        <button type="button" class="link" @click="task = null">Quay lại</button>
        <button type="submit" class="primary" :disabled="!!busy">{{ isReview ? 'Xác nhận' : 'Gửi bổ sung' }}</button>
      </div>
    </form>

    <Documents v-if="tab === 'docs'" />
    <Admin v-if="tab === 'admin'" />

    <section v-if="tab === 'insights'" class="sheet" aria-labelledby="h-insights">
      <h2 id="h-insights">Vướng mắc trong xử lý hồ sơ</h2>
      <label for="insight-process">Quy trình</label>
      <select id="insight-process" v-model="insightKey" @change="loadInsights">
        <option v-for="p in insightProcesses" :key="p.key" :value="p.key">{{ p.name }}</option>
      </select>
      <p>Những điểm cần làm rõ thường gặp, kèm hồ sơ nguồn để cán bộ đối chiếu và cải thiện hướng dẫn.</p>
      <template v-if="insights">
        <p class="doc-meta">{{ insights.scope }}</p>
        <dl class="insight-counts">
          <div><dt>Hồ sơ được xem</dt><dd>{{ insights.total }}</dd></div>
          <div><dt>Cần bổ sung</dt><dd>{{ insights.needsSupplement }}</dd></div>
          <div><dt>Đã từ chối</dt><dd>{{ insights.rejected }}</dd></div>
        </dl>
        <p v-if="!insights.aiAvailable" class="status">Trợ lý AI chưa tổng hợp được nhóm vướng mắc. Các số đếm vẫn lấy từ hồ sơ thực tế.</p>
        <p v-else-if="!insights.groups.length">Chưa ghi nhận nhóm vướng mắc trong các hồ sơ được xem.</p>
        <article v-for="(group, index) in insights.groups" :key="index" class="obstacle">
          <h3>{{ group.title }} <small>({{ group.count }} hồ sơ)</small></h3>
          <p>{{ group.suggestion }}</p>
          <details>
            <summary>Xem minh chứng từ hồ sơ</summary>
            <div v-for="example in group.examples" :key="example.id" class="evidence">
              <blockquote>{{ example.excerpt }}</blockquote>
              <button v-if="example.taskId" type="button" class="link" :disabled="!!busy" @click="openTask(example.taskId)">Mở hồ sơ đang xử lý</button>
              <small v-else>Mã hồ sơ: {{ example.id }}</small>
            </div>
          </details>
        </article>
      </template>
    </section>
  </main>
</template>
