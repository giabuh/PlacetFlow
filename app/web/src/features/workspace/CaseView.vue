<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One case: its page to read it, or the page of its open step when the viewer works on it. -->
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import type { RecordDetail, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { TaskDetailResponse, VerdictBy } from '../../../../server/requests/types.ts'
import type { ApiError } from '../../core/api-error.ts'
import { dateTime } from '../../core/format.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import ClosedStep from '../requests/ClosedStep.vue'
import KeptAnswers from '../requests/KeptAnswers.vue'
import TaskDetail from '../requests/TaskDetail.vue'
import { closedStep, closedText, lostAnswers, loseOthers, settle } from '../requests/step-answers.ts'
import type { FormFieldView } from '../requests/Fields.vue'
import StepBadge from './blocks/StepBadge.vue'
import Gone from './Gone.vue'
import PageView from './PageView.vue'
import type { BlockAct } from './data.ts'
import { liveData, workspacePath, type CallApi } from './live.ts'
import { shapeStep, typedValues } from './shape.ts'
import { inline } from './view.ts'

type Task = Omit<TaskDetailResponse, 'form' | 'ai' | 'process' | 'initiator' | 'staffData'> & {
  form: FormFieldView[]
  ai: { verdict: string; review: string; by: VerdictBy; aiNgoai?: boolean } | null
  process?: string
  initiator?: string
  title?: string
  staffData?: Array<{ step: string | null; fields: Array<{ id: string; name: string | null; value: unknown }> }>
}
// surface: where the case is drawn. version: a new number reads the case again.
const props = defineProps<{ app: WorkspaceView; id: string; work: boolean; surface: 'page' | 'panel' | 'dialog'; version: number; busy: string; error?: string; back: string; callApi: CallApi; mayStart: (workflow: string) => boolean }>()
const emit = defineEmits<{ close: []; work: []; left: []; lost: []; done: []; act: [action: BlockAct, record?: RecordDetail]; title: [title: string]; passkey: [needed: boolean] }>()

const record = shallowRef<RecordDetail | null>(null)
const task = shallowRef<Task | null>(null)
const failed = ref<{ gone: boolean; message: string; told?: boolean } | null>(null)
// The step was asked for, and it no longer waits for this person.
const late = ref(false)
const loading = ref(false)
const heading = ref<HTMLElement | null>(null)
const section = ref<HTMLElement | null>(null)
// A step that opens starts at its top, below the bar of the shell, whatever was scrolled before.
async function toTop() {
  await nextTick()
  section.value?.scrollIntoView?.({ block: 'start' })
}
let asked = false // the open step found itself closed
let turn = 0
async function load() {
  const mine = ++turn
  loading.value = true
  let opened: Task | null = null
  try {
    const found = await props.callApi<RecordDetail>(`${workspacePath(props.app.key)}/records/${encodeURIComponent(props.id)}`)
    if (mine !== turn) return
    const wanted = found.row.taskId
    if (props.work && wanted) {
      try {
        opened = await props.callApi<Task>('/tasks/' + encodeURIComponent(wanted))
      } catch (e) {
        if (![403, 404].includes((e as ApiError)?.status)) throw e
      }
    }
    if (mine !== turn) return
    failed.value = null
    late.value = props.work && !opened
    const before = new Set(lostAnswers(props.id).map(([id]) => id)), was = task.value
    loseOthers(props.id, props.work ? opened?.id : wanted ?? undefined)
    // The step that closed under this person: on screen until now, or typed on before the page was loaded again.
    const [typedOn] = lostAnswers(props.id).filter(([id]) => !before.has(id))
    const gone = was ? was.id !== opened?.id && was : typedOn && { id: typedOn[0], name: typedOn[1].step }
    const closed = props.work && gone
    if (closed) closedStep.value = closedText(closed.name, settle(closed.id, found), found, inline(props.app.subject), opened?.name)
    for (const [id] of lostAnswers(props.id)) settle(id, found)
    record.value = found
    // The same open step keeps its form object, so a refresh never clears what was typed.
    if (!opened || opened.id !== task.value?.id) task.value = opened
    emit('title', found.row.title)
    emit('passkey', !!opened?.needsPasskey)
    if (closed) toTop()
  } catch (e) {
    if (mine !== turn) return
    const gone = [403, 404].includes((e as ApiError)?.status)
    // Whoever was on a step of a case its sender took back loses sight of the case with it.
    failed.value = { gone, message: (gone && closedStep.value) || (e as Error)?.message || 'Lỗi không rõ', told: gone && !!closedStep.value }
    // Access that was taken away also takes the case off the screen. Any other failure leaves it, with the form being filled.
    if (gone) { record.value = task.value = null; loseOthers(props.id, undefined) }
    if (asked) toTop()
  } finally {
    if (mine === turn) loading.value = asked = false
  }
}
// One getter each: an array made by a single getter is new on every refresh, and would take the form away.
watch([() => props.app.key, () => props.id, () => props.work] as const, async (now, before) => {
  if (!before || now[0] !== before[0] || now[1] !== before[1]) record.value = null
  task.value = failed.value = null
  closedStep.value = ''
  await load()
  await nextTick()
  if (props.surface === 'page') toTop()
  if (props.surface !== 'dialog' && !closedStep.value) heading.value?.focus?.({ preventScroll: true })
}, { immediate: true })
watch(() => props.version, load)

const row = computed(() => record.value?.row)
const step = computed(() => task.value && row.value?.step ? shapeStep(props.app, row.value.step, task.value) : null)
const page = computed(() => step.value?.page ?? props.app.pages.find((p) => p.kind === 'record')
  // The viewer may read the case but was given no page for it: show what the server sent.
  ?? { id: 'record', kind: 'record' as const, title: '', audience: [], nav: false, generated: true, blocks: [{ id: 'history', type: 'history' as const }] })
const data = computed(() => liveData(props.app.key, props.callApi, (a) => emit('act', a, record.value ?? undefined), props.mayStart, record.value ?? undefined))
const typed = shallowRef<Record<string, RecordValue> | undefined>()
watch(() => step.value?.task.id, (now) => { if (!now) typed.value = undefined })
</script>

<template>
  <section ref="section" aria-labelledby="case-heading" class="scroll-mt-below-topbar" :aria-busy="loading">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div class="min-w-0">
        <h2 id="case-heading" ref="heading" tabindex="-1" class="font-display wrap-anywhere" :class="surface === 'page' ? 'text-page font-extrabold tracking-page' : 'text-heading font-bold'">{{ row?.title ?? app.subject }}</h2>
        <p v-if="row" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-steel"><StepBadge :row="row" /><span v-if="surface === 'page'" class="wrap-anywhere sm:hidden">{{ app.name }}</span><span>Tạo lúc {{ dateTime(row.startedAt) }}</span></p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <UiButton v-if="row?.taskId && !work" variant="primary" :disabled="!!busy" @click="emit('work')">Xử lý</UiButton>
        <UiButton data-autofocus :disabled="!!busy" @click="emit('close')">{{ back }}</UiButton>
      </div>
    </div>
    <UiAlert v-if="error && surface === 'dialog'" tone="error" class="mb-4">{{ error }}</UiAlert>
    <template v-if="failed?.gone">
      <Gone :title="`Không mở được ${inline(app.subject)} này`" :text="failed.told ? failed.message : 'Đường dẫn đã cũ, hoặc bạn không còn quyền xem.'" :back="back" @back="emit('close')" />
      <KeptAnswers :record="id" class="mt-4" />
    </template>
    <Gone v-else-if="failed && !record" title="Chưa tải được" :text="failed.message" :back="back" retry :busy="loading" @retry="load" @back="emit('close')" />
    <p v-else-if="!record || (work && !task && !late && !failed)" role="status" class="rounded-card border border-ash bg-canvas p-4.5 text-body text-fog">Đang mở…</p>
    <template v-else>
      <UiAlert v-if="failed" tone="error" class="mb-4">
        <p>Chưa cập nhật được nội dung mới: {{ failed.message }}</p>
        <p v-if="step">Những gì bạn đang điền vẫn còn.</p>
        <UiButton size="sm" class="mt-2" :disabled="loading" @click="load">Thử lại</UiButton>
      </UiAlert>
      <ClosedStep class="mb-4" />
      <KeptAnswers :record="id" class="mb-4" />
      <UiAlert v-if="late && !closedStep && !lostAnswers(id).length" tone="wait" class="mb-4">
        <p>Bước này không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành.</p>
      </UiAlert>
      <PageView :page="page" :app="app" :data="data" :device="surface === 'panel' ? 'phone' : undefined" :typed="typed">
        <template v-if="step" #form>
          <TaskDetail :key="step.task.id" :task="step.task" :busy="busy" :presentation="surface === 'page' ? undefined : surface" :facts-last="step.factsLast" :record="record.row" :call-api="callApi" @values="typed = typedValues(step.task.form, $event)" @back="$event ? (asked = true, emit('lost')) : emit('left')" @done="emit('done')" />
        </template>
      </PageView>
    </template>
  </section>
</template>
