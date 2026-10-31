<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One open task: a review step (decision field) or the initiator's supplement step. -->
<script setup>
import { ref, computed, watch, inject } from 'vue'
import { api } from '../api.js'
import { RUN } from '../run.js'
import { VERDICT_LABEL } from '../ui/status.js'
import Fields from '../Fields.vue'

const props = defineProps({ task: { type: Object, required: true }, busy: String })
const emit = defineEmits(['back', 'done'])
const run = inject(RUN)

const taskValues = ref({})
watch(() => props.task, (t) => {
  taskValues.value = Object.fromEntries(t.form.filter((f) => f.writable).map((f) => [f.id, f.value ?? '']))
}, { immediate: true })

// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => props.task.form.some((f) => f.id === 'decision' && f.writable))
const canAskBack = computed(() => isReview.value && props.task.form.some((f) => f.id === 'decision' && f.enumValues?.some((v) => v.id === 'bo-sung')))

const clarify = () => run('Đang soạn câu hỏi…', async () => {
  const id = props.task.id
  const snapshot = JSON.stringify(taskValues.value)
  const { comment } = await api(`/tasks/${id}/clarification`, { method: 'POST', body: {} })
  if (props.task.id !== id) return
  if (JSON.stringify(taskValues.value) !== snapshot) throw new Error('Bạn vừa sửa biểu mẫu. Hãy bấm soạn lại nếu vẫn cần câu hỏi gợi ý.')
  taskValues.value = { ...taskValues.value, decision: 'bo-sung', comment }
})

const decide = () => run('Đang lưu…', async () => {
  await api(`/tasks/${props.task.id}`, { method: 'POST', body: { values: taskValues.value } })
  emit('done')
})

const download = (key) => run('Đang tải…', async () => {
  const blob = await api(`/files/${key}`)
  window.open(URL.createObjectURL(blob), '_blank', 'noopener')
})
</script>

<template>
  <form class="sheet" @submit.prevent="decide">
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
      <p class="kicker">Trợ lý AI thẩm định · {{ VERDICT_LABEL[task.ai.verdict] }}</p>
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

    <div v-if="canAskBack" class="clarification">
      <button type="button" class="secondary" :disabled="!!busy" @click="clarify">Soạn câu hỏi bổ sung</button>
      <small>Trợ lý điền ý kiến và chọn “Yêu cầu bổ sung”. Bạn chỉnh lại trước khi xác nhận.</small>
    </div>
    <div class="grid"><Fields v-model="taskValues" :fields="task.form" /></div>
    <p v-if="isReview && taskValues.decision === 'bo-sung'" class="comment">Nêu rõ thông tin người gửi cần bổ sung trong ô Ý kiến. Hồ sơ sẽ được trả về để người gửi cập nhật.</p>

    <div class="actions">
      <button type="button" class="link" @click="emit('back')">Quay lại</button>
      <button type="submit" class="primary" :disabled="!!busy">{{ isReview ? 'Xác nhận' : 'Gửi bổ sung' }}</button>
    </div>
  </form>
</template>
