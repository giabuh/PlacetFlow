<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Recurring obstacles in the processes the user reviews: counts from the records, groups from the AI. -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../api.js'
import { RUN, RELOAD } from '../run.js'

const props = defineProps({ processes: { type: Array, required: true }, busy: String })
const emit = defineEmits(['open-task'])
const run = inject(RUN)

const key = ref(props.processes[0]?.key ?? '')
const insights = ref(null)

const load = () => run('Đang tổng hợp vướng mắc…', async () => {
  insights.value = null
  insights.value = await api(`/insights?processKey=${encodeURIComponent(key.value)}`)
})

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <section class="sheet" aria-labelledby="h-insights">
    <h2 id="h-insights">Vướng mắc trong xử lý hồ sơ</h2>
    <label for="insight-process">Quy trình</label>
    <select id="insight-process" v-model="key" :disabled="!!busy" @change="load">
      <option v-for="p in processes" :key="p.key" :value="p.key">{{ p.name }}</option>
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
            <button v-if="example.taskId" type="button" class="link" :disabled="!!busy" @click="emit('open-task', example.taskId)">Mở hồ sơ đang xử lý</button>
            <small v-else>Mã hồ sơ: {{ example.id }}</small>
          </div>
        </details>
      </article>
    </template>
  </section>
</template>
