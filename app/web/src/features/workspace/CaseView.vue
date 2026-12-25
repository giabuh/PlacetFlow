<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One case, the same page for its sender, whoever handles it and whoever manages the application: where it stands, the form or the
     decision when it waits for the reader, what it holds, its steps beside that. work: the reader came for the step. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { RecordDetail, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { RequestTimelineResponse, TaskDetailResponse, VerdictBy } from '../../../../server/requests/types.ts'
import type { ApiError } from '../../core/api-error.ts'
import { money, shortDateTime } from '../../core/format.ts'
import { SEEN } from '../../core/run.ts'
import { whileSeen } from '../../core/shared-list.ts'
import { capitalize } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiIconButton from '../../ui/UiIconButton.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiStepCards from '../../ui/UiStepCards.vue'
import CaseState from '../requests/CaseState.vue'
import RequestState, { type Startable } from '../requests/RequestState.vue'
import PaperButtons from '../documents/PaperButtons.vue'
import { senderName } from '../requests/inbox.ts'
import { caseState, justSent, stateOf } from '../requests/state.ts'
import ClosedStep from '../requests/ClosedStep.vue'
import KeptAnswers from '../requests/KeptAnswers.vue'
import TaskDetail from '../requests/TaskDetail.vue'
import { closedStep, closedText, lostAnswers, loseOthers, settle } from '../requests/step-answers.ts'
import type { FormFieldView } from '../requests/Fields.vue'
import Gone from './Gone.vue'
import PageView from './PageView.vue'
import ToldNote from './ToldNote.vue'
import type { BlockAct } from './data.ts'
import { liveData, workspacePath, type CallApi } from './live.ts'
import { shapeStep, typedValues, without } from './shape.ts'
import { AUTO, inline } from './view.ts'

type Task = Omit<TaskDetailResponse, 'form' | 'ai' | 'process' | 'initiator' | 'staffData'> & {
  form: FormFieldView[]
  ai: { verdict: string; review: string; by: VerdictBy; aiNgoai?: boolean } | null
  process?: string
  initiator?: string
  initiatorName?: string | null
  title?: string
  staffData?: Array<{ step: string | null; fields: Array<{ id: string; name: string | null; value: unknown }> }>
}
// surface: where the case is drawn. version: a new number reads the case again. back: the place the page leads back to. processes: those the person may start.
const props = defineProps<{ app: WorkspaceView; id: string; work: boolean; surface: 'page' | 'panel' | 'dialog'; version: number; busy: string; error?: string; back: { label: string; href: string }; processes: Startable[]; callApi: CallApi; mayStart: (workflow: string) => boolean }>()
// changed: the case stands elsewhere now, so the application reads itself and this case again.
const emit = defineEmits<{ close: []; left: []; changed: []; done: []; act: [action: BlockAct, record?: RecordDetail]; title: [title: string]; passkey: [needed: boolean] }>()

const record = shallowRef<RecordDetail | null>(null)
const task = shallowRef<Task | null>(null)
// What only the sender has: why it was refused, the paper, sending again, taking back.
const own = shallowRef<RequestTimelineResponse | null>(null)
const ownProblem = ref('')
const failed = ref<{ gone: boolean; message: string; told?: boolean } | null>(null)
// The step was asked for, and it no longer waits for this person.
const late = ref(false)
const loading = ref(false)
const heading = ref<{ focus: (o?: FocusOptions) => void } | null>(null)
const section = ref<HTMLElement | null>(null)
// A step that opens starts at its top, below the bar of the shell, whatever was scrolled before.
async function toTop() {
  await nextTick()
  section.value?.scrollIntoView?.({ block: 'start' })
}
// What the person did last on this page, said until they leave it.
const news = ref('')
const seen = inject(SEEN, null)
let asked = false // the open step found itself closed
let turn = 0
async function load(quiet = false) {
  const mine = ++turn
  loading.value = true
  let opened: Task | null = null, sent: RequestTimelineResponse | null = null, problem = ''
  try {
    const found = await props.callApi<RecordDetail>(`${workspacePath(props.app.key)}/records/${encodeURIComponent(props.id)}`)
    if (mine !== turn) return
    const wanted = found.row.taskId
    await Promise.all([
      wanted && props.callApi<Task>('/tasks/' + encodeURIComponent(wanted)).then((t) => { opened = t }, (e: ApiError) => { if (![403, 404].includes(e?.status)) throw e }),
      found.row.mine && props.callApi<RequestTimelineResponse>(`/requests/${encodeURIComponent(props.id)}/timeline`).then((x) => { sent = x }, (e: Error) => { problem = e?.message || 'Lỗi không rõ' }),
    ])
    opened = opened as Task | null // written by the promises above
    if (mine !== turn) return
    failed.value = null
    own.value = sent
    if (sent) seen?.(sent)
    ownProblem.value = problem
    late.value = !opened && (props.work || !!wanted)
    const before = new Set(lostAnswers(props.id).map(([id]) => id)), was = task.value
    loseOthers(props.id, opened?.id)
    // The step that closed under this person: on screen until now, or typed on before the page was loaded again.
    const [typedOn] = lostAnswers(props.id).filter(([id]) => !before.has(id))
    const closed = was ? was.id !== opened?.id && was : typedOn && { id: typedOn[0], name: typedOn[1].step }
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
    if (quiet && !gone) return
    // Whoever was on a step of a case its sender took back loses sight of the case with it.
    failed.value = { gone, message: (gone && closedStep.value) || (e as Error)?.message || 'Lỗi không rõ', told: gone && !!closedStep.value }
    // Access that was taken away also takes the case off the screen. Any other failure leaves it, with the form being filled.
    if (gone) { record.value = task.value = own.value = null; loseOthers(props.id, undefined) }
    if (asked) toTop()
  } finally {
    if (mine === turn) loading.value = asked = false
  }
}
// One getter each: an array made by a single getter is new on every refresh, and would take the form away.
watch([() => props.app.key, () => props.id] as const, async () => {
  record.value = task.value = own.value = failed.value = null
  news.value = justSent.value === props.id ? 'Đã gửi. Kết quả, hoặc điều cần bổ sung, sẽ hiện ở trang này và ở Trang chính.' : ''
  justSent.value = closedStep.value = ''
  await load()
  await nextTick()
  if (props.surface === 'page') toTop()
  if (props.surface !== 'dialog' && !closedStep.value) heading.value?.focus?.({ preventScroll: true })
}, { immediate: true })
watch(() => props.version, () => load())

const row = computed(() => record.value?.row)
const step = computed(() => task.value && row.value?.step ? shapeStep(props.app, row.value.step, task.value) : null)
const about = computed(() => props.app.pages.find((p) => p.kind === 'record')
  // The viewer may read the case but was given no page for it: show what the server sent.
  ?? { id: 'record', kind: 'record' as const, title: '', audience: [], nav: false, generated: true, blocks: [{ id: 'history', type: 'history' as const }] })
// Beside an open step the page of the case adds what the step does not show: its facts are there already.
const rest = computed(() => step.value ? { ...about.value, blocks: without(about.value.blocks, 'summary') } : about.value)
const data = computed(() => liveData(props.app.key, props.callApi, (a) => emit('act', a, record.value ?? undefined), props.mayStart, record.value ?? undefined))
const typed = shallowRef<Record<string, RecordValue> | undefined>()
watch(() => step.value?.task.id, (now) => { if (!now) typed.value = undefined })

const noun = computed(() => inline(props.app.subject))
// While no step is open the system works on it.
const automatic = computed(() => row.value?.outcome === 'open' && (!row.value.step || row.value.step.id === AUTO))
// The sender's own words for it, except on a step that waits for them as for anybody of its group.
const state = computed(() => {
  const r = row.value!
  return own.value && (own.value.taskId || !r.taskId) ? stateOf(own.value, noun.value) : caseState(r, automatic.value, record.value?.steps)
})
const sender = computed(() => (task.value?.initiator ? senderName(task.value) : record.value?.sender ?? record.value?.told?.sender ?? undefined))
// Who comes next is told to the sender.
const ahead = (s: { id: string; state: string }) => { const { who, when } = (s.state === 'maybe' || s.state === 'next') && own.value?.steps.find((x) => x.id === s.id && x.state === s.state) || {}; return { who, when } }
const steps = computed(() => [{ id: 'start', name: props.app.create, state: 'done' as const, at: row.value!.startedAt, byName: row.value!.mine ? 'Bạn' : sender.value },
  ...(record.value?.steps ?? []).map((s) => ({ ...s, decision: s.decision as 'duyet' | undefined, comment: own.value?.steps.find((x) => x.state === 'done' && x.name === s.name && x.at === s.at)?.comment ?? s.comment, ...ahead(s) }))])
const sentBy = computed(() => row.value && `${row.value.mine ? 'Bạn gửi' : sender.value ? `${sender.value} gửi` : 'Gửi'} lúc ${shortDateTime(row.value.startedAt)}`)
const panel = ref<{ arrive: () => void } | null>(null)
async function stays(text: string) {
  task.value = null // sent, so it did not close under them
  news.value = text
  emit('changed')
  await nextTick()
  panel.value?.arrive()
}
const answers = computed(() => step.value?.task.mode === 'supplement' && !!own.value)

// While the system works on it the page asks again every few seconds, for a minute; then once a minute, and when the person comes back to the window.
let timer: ReturnType<typeof setInterval> | undefined
watch(automatic, (now, before) => {
  clearInterval(timer)
  let left = 12
  if (now) timer = setInterval(() => { if (left-- > 0) load(true); else clearInterval(timer) }, 5000)
  // A review that only its sender could decide goes to the next level a moment after it opened.
  else if (before) timer = setTimeout(() => { if (row.value?.outcome === 'open' && !task.value) load(true) }, 8000)
}, { immediate: true })
let stopLooking = () => {}
onMounted(() => { stopLooking = whileSeen(() => { if (row.value?.outcome === 'open' && !task.value) load(true) }) })
onBeforeUnmount(() => { clearInterval(timer); stopLooking() })
</script>

<template>
  <section ref="section" :aria-labelledby="surface === 'page' ? undefined : 'case-heading'" :aria-label="surface === 'page' ? row?.title ?? app.subject : undefined" class="scroll-mt-below-topbar" :aria-busy="loading">
    <UiPageHeader v-if="surface === 'page'" ref="heading" class="mb-5" :title="row?.title ?? app.subject" :description="sentBy" :back="back">
      <template v-if="task?.amount" #actions><b id="so-tien" class="font-display text-page font-bold tabular-nums">{{ money(task.amount) }}</b></template>
    </UiPageHeader>
    <div v-else class="mb-4 flex items-start justify-between gap-4">
      <div class="min-w-0">
        <h2 id="case-heading" ref="heading" tabindex="-1" class="font-display text-heading font-bold wrap-anywhere focus:outline-none">{{ row?.title ?? app.subject }}</h2>
        <p v-if="sentBy" class="mt-0.5 text-small text-fog wrap-anywhere">{{ sentBy }}</p>
      </div>
      <UiIconButton icon="x" label="Đóng" data-autofocus :disabled="!!busy" @click="emit('close')" />
    </div>
    <UiAlert v-if="error && surface === 'dialog'" tone="error" class="mb-4">{{ error }}</UiAlert>
    <template v-if="failed?.gone">
      <Gone :title="`Không mở được ${inline(app.subject)} này`" :text="failed.told ? failed.message : 'Đường dẫn đã cũ, hoặc bạn không còn quyền xem.'" back="Về danh sách" @back="emit('close')" />
      <KeptAnswers :record="id" class="mt-4" />
    </template>
    <Gone v-else-if="failed && !record" title="Chưa tải được" :text="failed.message" back="Về danh sách" retry :busy="loading" @retry="load()" @back="emit('close')" />
    <p v-else-if="!record" role="status" class="rounded-card border border-ash bg-canvas p-4.5 text-body text-fog">Đang mở…</p>
    <template v-else>
      <UiAlert v-if="failed" tone="error" class="mb-4">
        <p>Chưa cập nhật được nội dung mới: {{ failed.message }}</p>
        <p v-if="step">Những gì bạn đang điền vẫn còn.</p>
        <UiButton size="sm" class="mt-2" :disabled="loading" @click="load()">Thử lại</UiButton>
      </UiAlert>
      <ClosedStep class="mb-4" />
      <KeptAnswers :record="id" class="mb-4" />
      <UiAlert v-if="late && !closedStep && !lostAnswers(id).length" tone="wait" class="mb-4">
        <p>Bước này không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành.</p>
      </UiAlert>
      <UiAlert v-if="news" id="request-news" tone="good" class="mb-4">{{ news }}</UiAlert>
      <UiAlert v-if="ownProblem" tone="error" class="mb-4">Chưa tải được phần dành cho bạn, như kết quả và việc rút lại: {{ ownProblem }}<template #action><UiButton size="sm" :disabled="loading" @click="load()">Thử lại</UiButton></template></UiAlert>
      <div class="flex flex-col gap-4" :class="surface === 'page' && 'lg:grid lg:grid-cols-3 lg:grid-rows-content-last lg:items-start'">
        <RequestState v-if="own" :id="id" ref="panel" class="lg:col-span-2" :timeline="own" :state="state" :processes="processes" :busy="busy" :call-api="callApi" @withdrawn="stays('')" />
        <CaseState v-else ref="panel" class="lg:col-span-2" :state="state">
          <template v-if="record.paper" #footer><PaperButtons :id="record.paper.id" :kind="processes.find((p) => p.key === app.key)?.document" :issued-at="record.paper.issuedAt" :revoked="record.paper.revoked" :busy="busy" :call-api="callApi" /></template>
        </CaseState>
        <!-- On a phone the form comes before the steps. -->
        <ToldNote v-if="record.told" :id="id" :key="id" class="lg:col-start-3 lg:row-span-2 lg:row-start-1" :read="record.told.read" :call-api="callApi" />
        <UiPanel v-else title="Các bước" class="lg:col-start-3 lg:row-span-2 lg:row-start-1" :class="step && (surface === 'page' ? 'max-lg:order-last' : 'order-last')"><UiStepCards :steps="steps" :mine="!!row!.taskId" :holder="row!.holder" class="-mb-5" /></UiPanel>
        <div class="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <PageView v-if="step" :page="step.page" :app="app" :data="data" :device="surface === 'panel' ? 'phone' : undefined" :typed="typed">
            <template #form>
              <TaskDetail :key="step.task.id" :task="step.task" :busy="busy" :presentation="surface === 'page' ? undefined : surface" :facts-last="step.factsLast" :in-request="answers" :record="record.row" :call-api="callApi" @values="typed = typedValues(step.task.form, $event)"
                @back="$event ? (asked = true, emit('changed')) : emit('left')" @done="answers ? stays(`Đã gửi bổ sung. ${capitalize(noun)} sẽ được xem lại.`) : emit('done')" />
            </template>
          </PageView>
          <PageView v-if="rest.blocks.length" :page="rest" :app="app" :data="data" :device="surface === 'panel' ? 'phone' : undefined" />
        </div>
      </div>
    </template>
  </section>
</template>
