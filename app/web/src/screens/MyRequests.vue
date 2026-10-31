<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Requests the signed-in user started, with what happens next. -->
<script setup>
import { VERDICT_LABEL } from '../ui/status.js'

defineProps({ requests: { type: Array, required: true }, busy: String })
const emit = defineEmits(['open-task', 'go-docs'])
</script>

<template>
  <section aria-labelledby="h-mine">
    <h2 id="h-mine" class="sr-only">Đề nghị của tôi</h2>
    <p v-if="!requests.length && !busy">Bạn chưa gửi đề nghị nào.</p>
    <article v-for="r in requests" :key="r.id" class="row" :class="{ done: r.done }">
      <div>
        <p class="doc-meta">{{ r.process }} · {{ new Date(r.created_at).toLocaleString('vi-VN') }}</p>
        <h3>{{ r.title }}</h3>
        <p v-if="r.aiReview" class="ai" :data-verdict="r.aiVerdict"><b>AI · {{ VERDICT_LABEL[r.aiVerdict] }}:</b> {{ r.aiReview }}</p>
        <p v-if="r.escalation" class="comment warn">Tự động chuyển cấp: {{ r.escalation }}</p>
        <p v-if="r.comment" class="comment">Ý kiến: {{ r.comment }}</p>
        <div v-if="r.guidance" class="guidance">
          <p>{{ r.guidance.summary }}</p>
          <button v-if="r.guidance.nextAction === 'supplement' && r.taskId" type="button" class="secondary" :disabled="!!busy" @click="emit('open-task', r.taskId)">{{ r.guidance.label }}</button>
          <button v-else-if="r.guidance.nextAction === 'documents'" type="button" class="secondary" :disabled="!!busy" @click="emit('go-docs')">{{ r.guidance.label }}</button>
          <small v-else>{{ r.guidance.label }}</small>
        </div>
      </div>
      <span v-if="r.done" class="stamp" :data-status="r.status">{{ r.status }}</span>
      <span v-else class="pending">Đang chờ<br /><b>{{ r.status }}</b></span>
    </article>
  </section>
</template>
