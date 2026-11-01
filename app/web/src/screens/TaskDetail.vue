<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One open task: a review step (decision field) or the initiator's supplement step. -->
<script setup>
import { ref, computed, watch, inject } from 'vue'
import { api } from '../api.js'
import { RUN, REFRESH } from '../run.js'
import { VERDICT_LABEL, toneOf } from '../ui/status.js'
import Fields from '../Fields.vue'
import UiPanel from '../ui/UiPanel.vue'
import UiButton from '../ui/UiButton.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiAlert from '../ui/UiAlert.vue'

const props = defineProps({ task: { type: Object, required: true }, busy: String })
const emit = defineEmits(['back', 'done'])
const run = inject(RUN)
const refresh = inject(REFRESH)

const taskValues = ref({})
watch(() => props.task, (t) => {
  taskValues.value = Object.fromEntries(t.form.filter((f) => f.writable).map((f) => [f.id, f.value ?? '']))
}, { immediate: true })

// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => props.task.form.some((f) => f.id === 'decision' && f.writable))
// Reviewers get the department data, the rule result and the AI opinion in a right column; the requester's
// supplement step (linked [], rule null) keeps one column. A failed rule check without a reason is not a verdict yet.
const linked = computed(() => props.task.linked ?? [])
const rule = computed(() => props.task.rule ?? null)
const ruleState = computed(() => {
  if (!rule.value) return null
  if (rule.value.ok) return 'ok'
  return rule.value.reasons?.length ? 'failed' : 'pending'
})
const hasAside = computed(() => isReview.value && !!(rule.value || linked.value.length || props.task.ai))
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
  await refresh()
  emit('done')
})

const download = (key) => run('Đang tải…', async () => {
  const blob = await api(`/files/${key}`)
  window.open(URL.createObjectURL(blob), '_blank', 'noopener')
})
</script>

<template>
  <div :class="hasAside ? 'grid items-start gap-4 lg:grid-cols-3' : ''">
    <form :class="hasAside ? 'order-2 min-w-0 lg:order-1 lg:col-span-2' : ''" @submit.prevent="decide">
      <UiPanel :title="task.name" :description="`${task.process} · người đề nghị: ${task.initiator}`">
        <div class="flex flex-col gap-4">
          <dl v-if="isReview" class="grid gap-x-6 gap-y-1 sm:grid-cols-4 sm:gap-y-2.5">
            <template v-for="d in task.details" :key="d.id">
              <dt class="text-small text-fog">{{ d.name }}</dt>
              <dd class="mb-2 font-medium wrap-anywhere sm:col-span-3 sm:mb-0">
                <UiButton v-if="d.id === 'attachment'" variant="link" @click="download(d.value)">{{ d.value.split('/').pop() }}</UiButton>
                <template v-else>{{ d.value }}</template>
              </dd>
            </template>
          </dl>

          <aside v-if="task.ai && !hasAside" class="flex flex-col gap-2 rounded-lg bg-paper-soft p-4" aria-label="Ý kiến trợ lý AI">
            <p class="flex flex-wrap items-center gap-2">
              <span class="text-micro uppercase text-fog">Trợ lý AI thẩm định</span> <UiBadge :tone="toneOf('verdict', task.ai.verdict)">{{ VERDICT_LABEL[task.ai.verdict] }}</UiBadge>
            </p>
            <p>{{ task.ai.review }}</p>
            <small class="text-micro text-fog">AI chỉ góp ý. Quyết định thuộc về bạn.</small>
          </aside>
          <UiAlert v-if="task.issueError" tone="error">Chưa cấp được văn bản: {{ task.issueError }}</UiAlert>
          <p v-if="task.escalation" class="text-amber">Tự động chuyển cấp: {{ task.escalation }}</p>
          <p v-if="task.ruleReasons && !rule" class="text-steel">Luật kiểm tra điều kiện: {{ task.ruleReasons }}</p>
          <p v-if="task.lastComment" class="text-steel">Ý kiến trước: {{ task.lastComment }}</p>

          <section v-if="isReview && task.changes?.length" class="rounded-card border border-ash p-4" aria-labelledby="h-changes">
            <h4 id="h-changes" class="text-title font-semibold">Người gửi đã bổ sung</h4>
            <dl class="mt-2 flex flex-col gap-2">
              <div v-for="change in task.changes" :key="change.id">
                <dt class="font-medium">{{ change.name }}</dt>
                <dd class="wrap-anywhere"><span class="text-fog">Trước: {{ change.before || '(trống)' }}</span><br />Sau: {{ change.after || '(trống)' }}</dd>
              </div>
            </dl>
          </section>
          <details v-if="task.revisions?.length" class="rounded-card border border-ash p-4">
            <summary class="cursor-pointer font-medium">Lịch sử bổ sung ({{ task.revisions.length }} lượt)</summary>
            <article v-for="(revision, index) in task.revisions" :key="index" class="mt-3 border-l-2 border-ash pl-3 wrap-anywhere">
              <p><b class="font-medium">Lượt {{ index + 1 }}</b><span v-if="revision.at" class="text-fog"> · {{ new Date(revision.at).toLocaleString('vi-VN') }}</span></p>
              <p v-if="revision.question || revision.comment">Yêu cầu: {{ revision.question || revision.comment }}</p>
              <p v-for="change in revision.changes ?? []" :key="change.id">{{ change.name }}: {{ change.before || '(trống)' }} → {{ change.after || '(trống)' }}</p>
            </article>
          </details>

          <div v-if="canAskBack" class="flex flex-wrap items-center gap-3">
            <UiButton :disabled="!!busy" @click="clarify">Soạn câu hỏi bổ sung</UiButton>
            <small class="text-small text-fog">Trợ lý điền ý kiến và chọn “Yêu cầu bổ sung”. Bạn chỉnh lại trước khi xác nhận.</small>
          </div>
          <div class="grid gap-4 md:grid-cols-2"><Fields v-model="taskValues" :fields="task.form" /></div>
          <p v-if="isReview && taskValues.decision === 'bo-sung'" class="text-steel">Nêu rõ thông tin người gửi cần bổ sung trong ô Ý kiến. Hồ sơ sẽ được trả về để người gửi cập nhật.</p>
        </div>

        <template #footer>
          <UiButton variant="link" @click="emit('back')">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy">{{ isReview ? 'Xác nhận' : 'Gửi bổ sung' }}</UiButton>
        </template>
      </UiPanel>
    </form>
    <aside v-if="hasAside" class="order-1 flex min-w-0 flex-col gap-4 lg:order-2" aria-label="Dữ liệu liên thông">
      <UiPanel v-if="ruleState" title="Kiểm tra theo luật">
        <UiBadge v-if="ruleState === 'ok'" tone="good">Đạt</UiBadge>
        <div v-else-if="ruleState === 'failed'" class="flex flex-col gap-2">
          <UiBadge tone="bad">Không đạt</UiBadge>
          <ul class="flex list-disc flex-col gap-1 pl-5">
            <li v-for="(reason, index) in rule.reasons" :key="index">{{ reason }}</li>
          </ul>
        </div>
        <UiBadge v-else tone="neutral">Chưa có kết quả</UiBadge>
      </UiPanel>
      <UiPanel v-for="card in linked" :key="card.name" :title="`${card.department} · ${card.source}`">
        <p v-if="!card.found" class="text-steel">Không tìm thấy dữ liệu</p>
        <dl v-else class="grid grid-cols-2 gap-x-3 gap-y-2">
          <template v-for="(field, index) in card.fields ?? []" :key="index">
            <dt class="text-small text-fog">{{ field.label }}</dt>
            <dd class="font-medium wrap-anywhere">{{ field.value }}</dd>
          </template>
        </dl>
      </UiPanel>
      <aside v-if="task.ai" class="flex flex-col gap-2 rounded-lg bg-paper-soft p-4" aria-label="Ý kiến trợ lý AI">
        <p class="flex flex-wrap items-center gap-2">
          <span class="text-micro uppercase text-fog">Trợ lý AI thẩm định</span> <UiBadge :tone="toneOf('verdict', task.ai.verdict)">{{ VERDICT_LABEL[task.ai.verdict] }}</UiBadge>
        </p>
        <p>{{ task.ai.review }}</p>
        <small class="text-micro text-fog">AI chỉ góp ý. Quyết định thuộc về bạn.</small>
      </aside>
    </aside>
  </div>
</template>
