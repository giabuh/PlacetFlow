<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Recurring obstacles in the processes the user reviews: counts from the records, groups from the AI. -->
<script>
// The chosen process outlives the screen, so coming back shows the same process.
let lastKey = ''
</script>

<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { t, T } from '../../core/terms.js'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { control } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({ processes: { type: Array, required: true }, busy: String })
const emit = defineEmits(['open-task'])
const run = inject(RUN)

const key = ref(props.processes.some((p) => p.key === lastKey) ? lastKey : props.processes[0]?.key ?? '')
watch(key, (k) => { lastKey = k })
const insights = ref(null)

const load = () => run('Đang tổng hợp vướng mắc…', async () => {
  insights.value = null
  insights.value = await api(`/insights?processKey=${encodeURIComponent(key.value)}`)
})

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <p class="min-w-0 text-small text-fog wrap-anywhere">Mỗi nhóm kèm {{ t('hoSo') }} nguồn để {{ t('nguoiDuyet') }} đối chiếu và cải thiện hướng dẫn.</p>
      <div class="flex w-full flex-col gap-1.5 sm:w-72">
        <label for="insight-process" class="text-small font-medium wrap-anywhere">{{ T('quyTrinh') }}</label>
        <select id="insight-process" v-model="key" :disabled="!!busy" :class="control" @change="load">
          <option v-for="p in processes" :key="p.key" :value="p.key">{{ p.name }}</option>
        </select>
      </div>
    </div>

    <template v-if="insights">
      <p class="text-small text-fog">{{ insights.scope }}</p>
      <div class="grid gap-3 md:grid-cols-3">
        <UiStatCard :label="`${T('hoSo')} được xem`" :value="insights.total" />
        <UiStatCard label="Cần bổ sung" :value="insights.needsSupplement" />
        <UiStatCard label="Đã từ chối" :value="insights.rejected" />
      </div>
      <UiAlert v-if="!insights.aiAvailable">Trợ lý AI chưa tổng hợp được nhóm vướng mắc. Các số đếm vẫn lấy từ {{ t('hoSo') }} thực tế.</UiAlert>
      <p v-else-if="!insights.groups.length" class="text-fog wrap-anywhere">Chưa ghi nhận nhóm vướng mắc trong các {{ t('hoSo') }} được xem.</p>
      <UiPanel v-for="(group, index) in insights.groups" :key="index" :title="group.title">
        <template #actions><UiBadge :tone="group.count >= 5 ? 'wait' : 'neutral'">{{ group.count }} {{ t('hoSo') }}</UiBadge></template>
        <p>{{ group.suggestion }}</p>
        <details class="mt-3">
          <summary class="cursor-pointer font-medium text-blue">Xem minh chứng từ {{ t('hoSo') }}</summary>
          <div v-for="example in group.examples" :key="example.id" class="mt-3 flex flex-col items-start gap-1 wrap-anywhere">
            <blockquote class="whitespace-pre-line border-l-3 border-ash pl-3">{{ example.excerpt }}</blockquote>
            <UiButton v-if="example.taskId" variant="link" :disabled="!!busy" @click="emit('open-task', example.taskId)">Mở {{ t('hoSo') }} đang xử lý</UiButton>
            <small v-else class="text-micro text-fog">Mã {{ t('hoSo') }}: {{ example.id }}</small>
          </div>
        </details>
      </UiPanel>
    </template>
  </div>
</template>
