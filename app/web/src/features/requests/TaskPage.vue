<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- #/viec/:id: reads one step and shows it; meanwhile the shape of the page, and when it cannot be shown, why and where to go on. -->
<script setup lang="ts">
import { computed, inject, ref, watch, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { routeOf } from '../../core/router.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPanel from '../../ui/UiPanel.vue'
import KeptAnswers from './KeptAnswers.vue'
import { answersOf, finishedHere, readCase, settle } from './step-answers.ts'
import TaskDetail from './TaskDetail.vue'
import type { TaskDetailView } from './task-view.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ id: { type: String, required: true }, title: String, next: String, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits<{ back: []; done: [destination?: unknown]; request: [id: string] }>()
const task = defineModel<TaskDetailView | null>('task', { required: true })
const run = inject(RUN)!

const shown = computed(() => (task.value?.id === props.id ? task.value : null))
// gone: it no longer waits for this person, which is no fault of theirs. Anything else can be tried again.
const problem = ref<{ gone: boolean; mine?: boolean; text: string } | null>(null)
// Read inside a run, so the busy lock holds; an answer for a step the address has already left is dropped.
const load = () => run('Đang mở…', async () => {
  const { id } = props
  task.value = null
  problem.value = null
  try {
    const found = await props.callApi<TaskDetailView>(`/tasks/${encodeURIComponent(id)}`)
    if (props.id !== id) return
    // The sender answers on the page of their request, whichever link brought them to the step.
    if (found.mode === 'supplement' && found.processInstanceId) return emit('request', found.processInstanceId)
    task.value = found
  } catch (e) {
    const { status, body } = e as ApiError, gone = [403, 404].includes(status), mine = gone && finishedHere.has(id)
    if (gone) settle(id, await readCase(props.callApi, answersOf(id)?.from))
    if (props.id === id) problem.value = { gone, mine, text: mine ? 'Việc này đã được ghi nhận, bạn không cần làm gì thêm.' : gone && body?.code !== 'CASE_WITHDRAWN' ? 'Có thể người khác trong nhóm vừa hoàn thành, hoặc việc này không còn giao cho bạn.' : (e as Error)?.message || 'Lỗi không rõ' }
  }
})
watch(() => props.id, load, { immediate: true })
</script>

<template>
  <TaskDetail v-if="shown" :key="shown.id" :task="shown" :listed="title" :busy="busy" :call-api="callApi" @back="emit('back')" @done="emit('done', $event)" />
  <div v-else-if="problem" class="flex flex-col gap-4">
    <UiPanel v-if="problem.gone" flush>
      <UiEmpty icon="circle-check" :title="problem.mine ? 'Bạn vừa xong việc này' : 'Việc này không còn chờ bạn'" :text="problem.text">
        <template #action>
          <UiButton :href="routeOf('tasks')">Về {{ t('hopViec') }}</UiButton>
          <UiButton v-if="next" id="viec-tiep" variant="primary" :href="next">Mở việc tiếp theo</UiButton>
        </template>
      </UiEmpty>
    </UiPanel>
    <UiAlert v-else tone="error">Chưa mở được {{ t('hoSo') }} này: {{ problem.text }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
    <KeptAnswers />
  </div>
  <div v-else role="status" class="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start">
    <span class="sr-only">Đang mở {{ T('hoSo') }}…</span>
    <div class="flex flex-col gap-4 lg:col-span-2"><div v-for="n in 2" :key="n" class="flex flex-col gap-3 rounded-card border border-ash bg-canvas p-4.5"><div v-for="k in 3" :key="k" class="h-5 rounded-input bg-paper" :class="k === 3 && 'w-1/2'"></div></div></div>
    <div class="h-24 rounded-card border border-ash bg-canvas max-lg:hidden"></div>
  </div>
</template>
