<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tasks waiting for the user, bulk approval of the AI-valid ones, and requests they already passed on. -->
<script setup>
import { ref, computed, inject } from 'vue'
import { api } from '../api.js'
import { RUN } from '../run.js'
import { VERDICT_LABEL } from '../ui/status.js'

const props = defineProps({ tasks: { type: Array, required: true }, handled: { type: Array, required: true }, busy: String })
const emit = defineEmits(['open-task', 'changed'])
const run = inject(RUN)

// The BFF skips anything that is not a review step.
const validTasks = computed(() => props.tasks.filter((t) => t.aiVerdict === 'hop-le'))
const batchResult = ref('')

const approveValid = () => run('Đang duyệt…', async () => {
  const { done, skipped } = await api('/tasks/batch', { method: 'POST', body: { ids: validTasks.value.map((t) => t.id), values: { decision: 'duyet' } } })
  batchResult.value = `Đã duyệt ${done.length}, bỏ qua ${skipped.length}`
  emit('changed')
})
</script>

<template>
  <section aria-labelledby="h-tasks">
    <h2 id="h-tasks" class="sr-only">Việc cần xử lý</h2>
    <p v-if="!tasks.length && !busy">Không có việc nào đang chờ bạn.</p>
    <button v-if="validTasks.length" type="button" class="primary" :disabled="!!busy" @click="approveValid">Duyệt {{ validTasks.length }} hồ sơ hợp lệ</button>
    <p aria-live="polite">{{ batchResult }}</p>
    <button v-for="t in tasks" :key="t.id" class="row as-button" :disabled="!!busy" @click="emit('open-task', t.id)">
      <div>
        <p class="doc-meta">{{ t.name }} · từ {{ t.initiator }}</p>
        <h3>{{ t.title }}</h3>
        <p v-if="t.escalation" class="comment warn">Tự động chuyển cấp: {{ t.escalation }}</p>
      </div>
      <span v-if="t.aiVerdict" class="pill" :data-verdict="t.aiVerdict">AI: {{ VERDICT_LABEL[t.aiVerdict] }}</span>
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
</template>
