<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One open task: a review step (decision field), a staff step (a group member fills in data, no decision) or the
     initiator's supplement step. A review step shows the case, then
     the department data (impact of approving, rule result, linked cards, AI opinion), then the decision: in that order in the DOM and on a
     phone; from lg the data floats into a right column. -->
<script setup>
import { ref, computed, watch, inject, h, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { RUN, REFRESH } from '../../core/run.js'
import { VERDICT_LABEL, toneOf, ruleVerdict } from '../../ui/status.js'
import { dateTime } from '../../core/format.js'
import Fields from './Fields.vue'
import ImpactPanel from '../ekg/ImpactPanel.vue'
import { fetchImpact, fetchSimilar } from '../ekg/impact.js'
import LienThongPanel from '../ekg/LienThongPanel.vue'
import { isLienThong, fetchProposal, decisionValues } from '../ekg/lien-thong.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'

const props = defineProps({ task: { type: Object, required: true }, busy: String })
const emit = defineEmits(['back', 'done'])
const run = inject(RUN, null)
const refresh = inject(REFRESH, null)

const taskValues = ref({})
watch(() => props.task, (t) => {
  taskValues.value = Object.fromEntries(t.form.filter((f) => f.writable).map((f) => [f.id, f.value ?? '']))
}, { immediate: true })

// A review step is any task whose form has a writable `decision` field (the BPMN convention the BFF uses).
const isReview = computed(() => props.task.form.some((f) => f.id === 'decision' && f.writable))
// Reviewers get the department data, the rule result and the AI opinion beside the case; the requester's supplement
// step (linked [], rule null) keeps one column.
const linked = computed(() => props.task.linked ?? [])
const verdict = computed(() => ruleVerdict(props.task.rule))
const mode = computed(() => props.task.mode ?? (isReview.value ? 'review' : 'supplement'))
const isStaff = computed(() => mode.value === 'staff')
const isSupplement = computed(() => !isReview.value && !isStaff.value)
// A confirmation of the knowledge graph (spec 2): its proposal replaces the impact of approving.
const lienThong = computed(() => isLienThong(props.task))
const proposal = ref(null)
const proposalError = ref('')
const proposalLoading = ref(lienThong.value)
async function loadProposal() {
  const id = props.task.id
  proposal.value = null
  proposalError.value = ''
  proposalLoading.value = lienThong.value
  if (!proposalLoading.value) return
  const found = await fetchProposal(api, { id })
  if (props.task.id !== id) return
  proposal.value = found.proposal
  proposalError.value = found.error
  proposalLoading.value = false
}
onMounted(loadProposal)
watch(() => props.task.id, loadProposal)
// The impact of approving, first beside the case of a review or staff step. Loaded after the task itself; an answer for a
// task the reviewer has left meanwhile is dropped.
const impact = ref(null)
const impactError = ref('')
const impactLoading = ref(false)
const similar = ref(null)
async function loadImpact() {
  const id = props.task.id
  impact.value = null
  similar.value = null
  impactError.value = ''
  impactLoading.value = !lienThong.value && (mode.value === 'review' || mode.value === 'staff')
  if (!impactLoading.value) return
  const found = await fetchImpact(api, { id, mode: mode.value })
  if (props.task.id !== id) return
  impact.value = found.impact
  impactError.value = found.error
  impactLoading.value = false
  if (!found.impact) return
  const near = await fetchSimilar(api, id)
  if (props.task.id === id) similar.value = near
}
onMounted(loadImpact)
watch(() => props.task.id, loadImpact)
const showImpact = computed(() => impactLoading.value || !!impact.value || !!impactError.value)
const hasAside = computed(() => (isReview.value || isStaff.value) && !!(lienThong.value || verdict.value || linked.value.length || props.task.ai || showImpact.value))
// A list of outcomes or recent titles is unreadable in half a card at 390 px.
const isLong = (field) => String(field.value).length > 60

// The AI opinion: a card like the others beside the case for a reviewer. Inside the case card (`inset`, the requester's
// supplement step) it is a tinted block with the same heading and badge, so there is no card in a card.
const AiOpinion = (p) => {
  const title = 'Trợ lý AI thẩm định'
  const badge = () => h(UiBadge, { tone: toneOf('verdict', p.ai.verdict) }, () => VERDICT_LABEL[p.ai.verdict] ?? p.ai.verdict)
  const body = () => [h('p', p.ai.review), h('small', { class: 'mt-2 block text-micro text-fog' }, 'AI chỉ góp ý. Quyết định thuộc về bạn.')]
  if (!p.inset) return h(UiPanel, { title, class: stripe(toneOf('verdict', p.ai.verdict)) }, { actions: badge, default: body })
  return h('section', { class: 'rounded-card bg-paper-soft p-4', 'aria-labelledby': 'h-ai' }, [
    h('div', { class: 'mb-2 flex flex-wrap items-start justify-between gap-3' }, [h('h4', { id: 'h-ai', class: 'text-title font-semibold' }, title), badge()]),
    ...body(),
  ])
}
AiOpinion.props = { ai: { type: Object, required: true }, inset: Boolean }
// V2: each card beside the case carries a left stripe in the colour of its result.
const STRIPE = { good: 'border-l-green', wait: 'border-l-amber', bad: 'border-l-red', current: 'border-l-blue', system: 'border-l-smoke', neutral: 'border-l-smoke' }
const stripe = (tone) => `border-l-3 ${STRIPE[tone] ?? STRIPE.neutral}`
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
  await api(`/tasks/${props.task.id}`, { method: 'POST', body: { values: decisionValues(taskValues.value, lienThong.value) } })
  await refresh()
  emit('done')
})

const download = (key) => run('Đang tải…', async () => {
  const blob = await api(`/files/${key}`)
  window.open(URL.createObjectURL(blob), '_blank', 'noopener')
})
</script>

<template>
  <!-- From lg the case and the decision float left (two thirds) and the data floats right: a grid would stretch the
       case row to the data column's height (grid-rows auto/1fr needs an arbitrary value) and open a gap above the decision. -->
  <form class="flex flex-col gap-4 max-md:pb-20" :class="hasAside ? 'lg:flow-root' : ''" @submit.prevent="decide">
    <UiAlert v-if="isSupplement && task.lastComment" tone="wait">
      <p class="font-semibold text-amber">Yêu cầu bổ sung</p>
      <p class="mt-0.5 wrap-anywhere">{{ task.lastComment }}</p>
    </UiAlert>
    <UiPanel :title="task.name" :description="lienThong ? task.process : `${task.process} · ${t('nguoiGui')}: ${task.initiator}`" :class="hasAside ? 'lg:float-left lg:w-2/3' : ''">
      <div class="flex flex-col gap-4">
        <dl v-if="isReview || isStaff" class="grid gap-2.5 sm:grid-cols-2">
          <div v-for="d in task.details" :key="d.id" class="min-w-0 rounded-button border border-ash bg-paper-soft px-3.5 py-2.5"
            :class="isLong(d) && 'sm:col-span-2'">
            <dt class="text-small text-fog">{{ d.name }}</dt>
            <dd class="mt-0.5 font-medium wrap-anywhere">
              <UiButton v-if="d.id === 'attachment'" variant="link" @click="download(d.value)">{{ d.value.split('/').pop() }}</UiButton>
              <template v-else>{{ d.value }}</template>
            </dd>
          </div>
        </dl>

        <section v-for="(entry, index) in task.staffData ?? []" :key="index" class="rounded-card border border-ash p-4" :aria-labelledby="`h-staff-${index}`">
          <h4 :id="`h-staff-${index}`" class="text-title font-semibold">Thông tin đã nhập ở bước “{{ entry.step }}”</h4>
          <dl class="mt-2 grid gap-2 sm:grid-cols-2">
            <div v-for="f in entry.fields" :key="f.id"><dt class="text-small text-fog">{{ f.name }}</dt><dd class="font-medium wrap-anywhere">{{ f.value }}</dd></div>
          </dl>
        </section>

        <AiOpinion v-if="!isSupplement && task.ai && !hasAside" :ai="task.ai" inset />
        <UiAlert v-if="task.issueError" tone="error">Chưa cấp được {{ t('vanBan') }}: {{ task.issueError }}</UiAlert>
        <p v-if="task.escalation" class="text-amber">Tự động chuyển cấp: {{ task.escalation }}</p>
        <p v-if="task.ruleReasons && !verdict" class="text-steel">Luật kiểm tra điều kiện: {{ task.ruleReasons }}</p>
        <p v-if="!isSupplement && task.lastComment" class="text-steel">Ý kiến trước: {{ task.lastComment }}</p>

        <section v-if="isReview && task.changes?.length" class="rounded-card border border-amber-tint bg-amber-tint p-4" aria-labelledby="h-changes">
          <h4 id="h-changes" class="text-title font-semibold text-amber">{{ T('nguoiGui') }} đã bổ sung</h4>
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
            <p><b class="font-medium">Lượt {{ index + 1 }}</b><span v-if="revision.at" class="text-fog"> · {{ dateTime(revision.at) }}</span></p>
            <p v-if="revision.question || revision.comment">Yêu cầu: {{ revision.question || revision.comment }}</p>
            <p v-for="change in revision.changes ?? []" :key="change.id">{{ change.name }}: {{ change.before || '(trống)' }} → {{ change.after || '(trống)' }}</p>
          </article>
        </details>
      </div>
    </UiPanel>

    <aside v-if="hasAside" class="flex min-w-0 flex-col gap-4 lg:float-right lg:w-1/3 lg:pl-4" aria-label="Dữ liệu liên thông">
      <LienThongPanel v-if="lienThong" v-model:choice="taskValues.ungVien" :proposal="proposal" :error="proposalError" :loading="proposalLoading" />
      <ImpactPanel v-if="showImpact && !lienThong" :impact="impact" :error="impactError" :loading="impactLoading" :similar="similar" />
      <UiPanel v-if="verdict" title="Kiểm tra theo luật" :class="stripe(verdict.tone)">
        <template #actions><UiBadge :tone="verdict.tone">{{ verdict.label }}</UiBadge></template>
        <ul v-if="verdict.reasons.length" class="flex list-disc flex-col gap-1 pl-5">
          <li v-for="(reason, index) in verdict.reasons" :key="index">{{ reason }}</li>
        </ul>
        <p v-else-if="verdict.tone === 'good'" class="text-steel">{{ T('hoSo') }} thỏa các điều kiện của {{ t('quyTrinh') }}.</p>
        <p v-else class="text-steel">Bước kiểm tra chưa trả về kết quả.</p>
      </UiPanel>
      <UiPanel v-for="card in linked" :key="card.name" :title="`${card.department} · ${card.source}`" :class="stripe(toneOf('lookup', card.found))">
        <template #actions><UiBadge :tone="toneOf('lookup', card.found)">{{ card.found ? 'Đã đối chiếu' : 'Không tìm thấy' }}</UiBadge></template>
        <p v-if="!card.found" class="text-steel">Không tìm thấy dữ liệu</p>
        <p v-else-if="!card.fields?.length" class="text-steel">Có dữ liệu nhưng nguồn chưa khai báo cột nào để hiển thị.</p>
        <dl v-else class="grid grid-cols-2 gap-x-3 gap-y-2">
          <template v-for="(field, index) in card.fields" :key="index">
            <dt class="text-small text-fog" :class="isLong(field) && 'col-span-2'">{{ field.label }}</dt>
            <dd class="font-medium wrap-anywhere" :class="isLong(field) && 'col-span-2'">{{ field.value }}</dd>
          </template>
        </dl>
      </UiPanel>
      <AiOpinion v-if="task.ai" :ai="task.ai" />
    </aside>

    <div :class="hasAside ? 'lg:float-left lg:clear-left lg:w-2/3 lg:pt-4' : ''">
      <UiPanel :title="isReview ? 'Quyết định' : isStaff ? 'Thông tin cần điền' : 'Nội dung cần bổ sung'" sticky-footer>
        <div class="flex flex-col gap-4">
          <div v-if="canAskBack" class="flex flex-wrap items-center gap-3">
            <UiButton :disabled="!!busy" @click="clarify">Soạn câu hỏi bổ sung</UiButton>
            <small class="text-small text-fog">Trợ lý điền ý kiến và chọn “Yêu cầu bổ sung”. Bạn chỉnh lại trước khi xác nhận.</small>
          </div>
          <div class="grid gap-4 md:grid-cols-2"><Fields v-model="taskValues" :fields="lienThong ? task.form.filter((f) => f.id !== 'ungVien') : task.form" /></div>
          <p v-if="isReview && taskValues.decision === 'bo-sung'" class="text-steel">Nêu rõ thông tin {{ t('nguoiGui') }} cần bổ sung trong ô Ý kiến. {{ T('hoSo') }} sẽ được trả về để {{ t('nguoiGui') }} cập nhật.</p>
        </div>

        <!-- Below 760px the decision bar stays at the bottom of the screen while the case scrolls (the form keeps room for it). -->
        <template #footer>
          <UiButton variant="link" @click="emit('back')">Quay lại</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy">{{ isReview ? 'Xác nhận' : isStaff ? 'Hoàn thành' : 'Gửi bổ sung' }}</UiButton>
        </template>
      </UiPanel>
    </div>
  </form>
</template>
