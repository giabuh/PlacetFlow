<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Chạy thử" on the canvas (spec 2026-11-11 §3): the scenarios generated from the graph, each run on the server, one by one
     (an animated run on the board) or all at once with a coverage summary. "Sửa giá trị" opens the old form on a scenario.
     `ask` / `askBatch` do the calls (api.ts cannot load in a test). A read key rides on one request only. An answer about a graph
     that changed meanwhile is dropped. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch, type PropType } from 'vue'
import TryInspector from './TryInspector.vue'
import type { TryTrace, CanvasTryBatchResponse, CanvasTryResponse } from '../../../../../server/canvas/types.ts'
import { t } from '../../../core/terms.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiBadge from '../../../ui/UiBadge.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDate from '../../../ui/UiDate.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UiField from '../../../ui/UiField.vue'
import Fields from '../../requests/Fields.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { input } from '../../../ui/classes.ts'
import { sameGraph } from '../model/graph-equal.ts'
import { PORT_LABEL, titleOf } from '../model/blocks.ts'
import { toFormFields } from '../model/form-fields.ts'
import { edgeText, nodeName as nameIn, runBatch, statusOfRun, wordOfRun, type RunWord, type ScenarioStatus } from '../model/dry-run.ts'
import { stepSentences } from '../model/step-view.ts'
import { generateScenarios, predictPath } from '../model/scenarios.ts'
import { answerAgainst, answeredEdges, emptyTry, lookedOf, matchOf, missingValues, pathView, tryBody, tryInputs } from '../model/try-state.ts'
import type { CanvasCatalog, CanvasDecision, CanvasFinding, CanvasGraph, Scenario, StartNode, TryApprovalInput, TryFieldInput, TryLookedEntry, TryLookupInput, TryState, UncoveredEdge } from '../model/types.ts'

type TryTimers = { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout }
type TryCoverage = { ran: number; odd: number; gaps: { edge: string; text: string; reason: string }[] }
type TryErrorLike = { message?: string; body?: { findings?: CanvasFinding[] } }
type TryFormState = Omit<TryState, 'values'> & { values: Record<string, string>; staffValues: Record<string, Record<string, string>> }

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  baseVersion: { type: Number as PropType<number | null>, default: null },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  errorCount: { type: Number, default: 0 },
  ask: { type: Function as PropType<(body: unknown) => Promise<CanvasTryResponse>>, required: true },
  testPlugin: { type: Function as PropType<(body: unknown) => Promise<unknown>> },
  askBatch: { type: Function as PropType<(body: unknown) => Promise<CanvasTryBatchResponse>>, required: true },
  timers: { type: Object as PropType<TryTimers | null>, default: null }, // setTimeout / clearTimeout stand-ins for tests
})
// `play`: a run to show on the board { name, answer, view, ok } (null: clear it). `coverage`: { uncovered: edge ids, note } after
// "Chạy hết" (null: clear). `focus-edge`: pan the board to an edge.
const emit = defineEmits(['play', 'coverage', 'focus-edge'])

const DEBOUNCE = 400
const inputs = computed(() => tryInputs(props.graph, props.catalog))
const generated = shallowRef<{ scenarios: Scenario[]; uncovered: UncoveredEdge[] } | null>(null)
const scenarios = shallowRef<Scenario[]>([])
const status = reactive<Record<string, ScenarioStatus>>({}) // scenario id -> { tone, text, tip }
const passed = reactive<Record<string, RunWord[]>>({}) // scenario id -> its way, step by step
const cases = ref<HTMLElement | null>(null)
const coverage = shallowRef<TryCoverage | null>(null) // { ran, odd: to look at again, gaps: [{ edge, text, reason }] }
const failure = ref('')
const findings = ref<string[]>([])
const trying = ref(false)
const inspector = ref(false)
const inspected = shallowRef<{ answer: CanvasTryResponse & { trace: TryTrace }; asked: CanvasGraph }>()
function clearTrace() {
  inspector.value = false
  inspected.value = undefined
}
watch(() => props.baseVersion, clearTrace)
const editing = ref<Scenario | null>(null) // the scenario open in the form
const state = ref<TryFormState>(emptyTry() as TryFormState) // the form's state
const typedKeys = ref<Record<string, string>>({})
let base: CanvasGraph | null = null // the graph the scenarios were made for

const formFields = computed(() => toFormFields(props.graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields?.filter((f) => f.type !== 'file') ?? []))
const hasOwnRecord = computed(() => inputs.value.lookups.some((l: TryLookupInput) => l.ownRecord))
const blocked = computed(() => props.errorCount > 0 || trying.value)
const auto = computed(() => scenarios.value.filter((s) => !s.hand))
// A batch never reads a row, so a scenario that asks for the own record runs on its own.
const batchable = computed(() => auto.value.filter((s) => !s.state.useOwnRecord))
const byHand = computed(() => scenarios.value.filter((s) => s.hand))
const unitless = (label: string) => label.replace(/\s*\([^)]*\)/g, '')
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const nodeName = (id: string | null | undefined) => nameIn(props.graph, id)

function generate() {
  base = clone(props.graph)
  generated.value = generateScenarios(base, tryInputs(base, props.catalog))
  scenarios.value = generated.value!.scenarios
  for (const k of Object.keys(status)) delete status[k]
  for (const k of Object.keys(passed)) delete passed[k]
  coverage.value = null
}
generate()

let timer: ReturnType<typeof setTimeout> | null = null
const clearTimer = () => { if (timer !== null) (props.timers ?? globalThis).clearTimeout(timer); timer = null }
// A change to the design (a moved block does not count) clears what was answered about the old one and makes the scenarios again.
watch(() => props.graph, (next) => {
  if (sameGraph(next, base!)) return
  clearTrace()
  emit('play', null)
  emit('coverage', null)
  clearTimer()
  timer = (props.timers ?? globalThis).setTimeout(() => { timer = null; generate() }, DEBOUNCE)
}, { deep: true })
onBeforeUnmount(clearTimer)

const RAN: Record<string, ScenarioStatus> = { idle: { tone: 'neutral', text: 'Chưa chạy' }, running: { tone: 'current', text: 'Đang chạy…' } }
const statusOf = (sc: Scenario) => status[sc.id] ?? RAN.idle
const describe = (sc: Scenario, answer: CanvasTryResponse) => statusOfRun(props.graph, sc, answer, props.catalog)
const said = computed(() => stepSentences(props.graph, props.catalog))
// The sender's own step is where every case begins: it tells nothing.
const wayOf = (answer: CanvasTryResponse) => answer.path.map((s) => wordOfRun(props.graph, said.value, s)).slice(1)
// With more cases than that only the one just run is told in full.
const FEW = 4
const latest = ref('')
const TONE: Record<string, string> = { duyet: 'good', 'tu-choi': 'bad', 'bo-sung': 'wait', timer: 'wait', failed: 'bad', issued: 'good' }

// One try on the single route. Null on failure (the reason is in `failure`).
async function single(st: TryState) {
  clearTrace()
  failure.value = ''
  findings.value = []
  const missing = missingValues(inputs.value, st)
  if (missing.length) {
    failure.value = `Hãy điền: ${missing.join(', ')}`
    return null
  }
  trying.value = true
  try {
    const snapshot = clone(props.graph)
    const version = props.baseVersion
    const body = tryBody(snapshot, props.baseVersion, inputs.value, st)
    const reply = await props.ask(body.useOwnRecord || body.readKeys ? body : { ...body, inspect: true })
    // Edited while the question was out: this answer is about a design no longer on screen.
    if (version === props.baseVersion && sameGraph(snapshot, props.graph)) return { answer: reply, asked: snapshot }
    failure.value = 'Bản thiết kế vừa đổi. Hãy chạy thử lại.'
  } catch (e) {
    failure.value = (e as TryErrorLike)?.message || 'Lỗi không rõ'
    findings.value = ((e as TryErrorLike)?.body?.findings ?? []).map((f) => f.message).filter(Boolean)
  } finally {
    trying.value = false
  }
  return null
}
function show(name: string, res: { answer: CanvasTryResponse; asked: CanvasGraph }, ok: boolean | null | undefined) {
  emit('coverage', null)
  coverage.value = null
  const { trace } = res.answer
  if (trace?.frames.length) inspected.value = { asked: res.asked, answer: { ...res.answer, trace } }
  emit('play', { name, answer: res.answer, view: pathView(res.asked, res.answer), ok })
}

async function revisit(index: number, mode: 'step' | 'continue' | 'send', port?: string) {
  const current = inspected.value
  if (blocked.value || !current) return
  const { answer, asked } = current
  const target = { graph: asked, baseVersion: props.baseVersion, id: answer.trace.id, index }
  trying.value = true
  failure.value = ''
  try {
    if (mode === 'send') {
      const test = answer.trace.frames[index].test
      if (!test || test.status || !props.testPlugin) return
      try {
        await props.testPlugin({ ...target, confirm: true })
        test.status = 'sent'
      } catch (error) {
        test.status = 'uncertain'
        throw error
      } finally {
        if (current === inspected.value) inspected.value = { ...current, answer: clone(answer) }
      }
    } else {
      const reply = await props.ask({ ...target, mode, port })
      if (current !== inspected.value || !sameGraph(asked, props.graph)) return
      if (!reply.trace?.frames[index]) throw new Error('Không tìm thấy bước này. Hãy chạy lại trường hợp này.')
      show((mode === 'step' ? 'Chạy riêng · ' : 'Chạy lại từ · ') + nodeName(answer.trace.frames[index].node), { asked, answer: reply }, null)
    }
  } catch (e) {
    if (current === inspected.value || mode === 'send') failure.value = (e as Error).message
  } finally { trying.value = false }
}
async function runOne(sc: Scenario) {
  if (sc.hand) return openForm(sc)
  emit('play', null)
  status[sc.id] = RAN.running
  delete passed[sc.id]
  const res = await single(sc.state)
  if (!res) { status[sc.id] = { tone: 'bad', text: 'Lỗi', tip: failure.value }; return }
  const d = describe(sc, res.answer)
  status[sc.id] = d
  passed[sc.id] = wayOf(res.answer)
  latest.value = sc.id
  show(sc.name, res, d.ok)
}

const REASON: Record<string, string> = {
  'needs-hand': 'cần điền giá trị bằng tay',
  unreachable: 'các điều kiện chặn mọi đường tới đây',
  capped: 'vượt giới hạn số trường hợp chạy một lượt',
  'data-change': 'chỉ xảy ra khi dữ liệu thay đổi giữa hai lần tra — chạy thử không giả lập được',
}
async function runAll() {
  clearTrace()
  emit('play', null)
  failure.value = ''
  findings.value = []
  const list = batchable.value
  trying.value = true
  try {
    const snapshot = clone(props.graph)
    const results = await runBatch(snapshot, props.baseVersion, inputs.value, list, props.askBatch, (part) => part.forEach((s) => { status[s.id] = RAN.running; delete passed[s.id] }))
    if (!sameGraph(snapshot, props.graph)) {
      for (const s of list) delete status[s.id]
      failure.value = 'Bản thiết kế vừa đổi. Hãy chạy thử lại.'
      return
    }
    const covered = new Set<string>()
    list.forEach((s, i) => {
      const r = results[i] as (CanvasTryResponse & { error?: { message: string } }) | undefined
      if (!r || r.error) { status[s.id] = { tone: 'bad', text: 'Lỗi', tip: r?.error?.message ?? '' }; return }
      answeredEdges(r).forEach((e: string) => covered.add(e))
      status[s.id] = describe(s, r)
      passed[s.id] = wayOf(r)
    })
    const why = Object.fromEntries((generated.value?.uncovered ?? []).map((u) => [u.edge, u.reason]))
    const gaps = props.graph.edges.filter((e) => !covered.has(e.id)).map((e) => ({ edge: e.id, text: edgeText(props.graph, e.id, props.catalog), reason: REASON[why[e.id]] ?? '' }))
    coverage.value = { ran: list.length, odd: list.filter((s) => !status[s.id]?.ok || status[s.id]!.tone === 'wait').length, gaps }
    const byHandN = byHand.value.length
    const own = auto.value.length - list.length
    const skipped = [byHandN && `${byHandN} cần điền tay nên bỏ qua`, own && `${own} tra ${t('hoSo')} thật nên chạy riêng`].filter(Boolean).join('; ')
    cases.value?.scrollTo?.({ top: 0 }) // what came out stands above the cases
    emit('coverage', {
      uncovered: gaps.map((g) => g.edge),
      note: `Đã thử ${list.length}/${scenarios.value.length} trường hợp${skipped ? ` (${skipped})` : ''}. Bấm “Chạy” ở một trường hợp để xem lại trên sơ đồ.`,
    })
  } catch (e) {
    for (const s of list) delete status[s.id]
    failure.value = (e as TryErrorLike)?.message || 'Lỗi không rõ'
    findings.value = ((e as TryErrorLike)?.body?.findings ?? []).map((f) => f.message).filter(Boolean)
  } finally {
    trying.value = false
  }
}

function reset() {
  clearTrace()
  emit('play', null)
  emit('coverage', null)
  failure.value = ''
  findings.value = []
  editing.value = null
  generate()
}

// ---- the form (the old "Chạy thử", on one scenario) ----
const foundOf = (l: TryLookupInput) => lookedOf(state.value, l.name).found
const typedCounts = (l: TryLookupInput) => !(l.ownRecord && state.value.useOwnRecord)
const YES_NO = [{ id: 'true', name: 'Có' }, { id: 'false', name: 'Không' }]
const setPort = (id: string, v: string) => { const { [id]: _, ...rest } = state.value.pluginPorts ?? {}; state.value.pluginPorts = v ? { ...rest, [id]: v } : rest }
const choicesOf = (f: TryFieldInput) => f.values ?? (f.kind === 'boolean' ? YES_NO : null)
const pickOptions = (f: TryFieldInput) => [{ value: '', label: 'Chọn…' }, ...choicesOf(f)!.map((v) => ({ value: v.id ?? v as unknown as string, label: v.name ?? v as unknown as string }))]
const DECISION: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
// An approval met again in a loop has one choice per visit.
const visits = (a: TryApprovalInput) => {
  const c = state.value.choices[a.id]
  return Array.isArray(c)
    ? c.map((d, i) => ({ id: `try-choice-${a.id}-${i}`, label: `${a.name} · Lần ${i + 1}`, value: d }))
    : [{ id: `try-choice-${a.id}`, label: a.name, value: c ?? 'duyet' }]
}
const setChoice = (a: TryApprovalInput, i: number, v: CanvasDecision) => {
  const c = state.value.choices[a.id]
  state.value.choices[a.id] = Array.isArray(c) ? c.map((d, k) => (k === i ? v : d)) : v
}
const setLooked = (name: string, patch: Partial<TryLookedEntry>) => { state.value.looked[name] = { ...lookedOf(state.value, name), ...patch } }
const setColumn = (name: string, col: string, v: string) => setLooked(name, { columns: { ...lookedOf(state.value, name).columns, [col]: v } })
const setStaff = (id: string, f: string, v: string) => { state.value.staffValues[id] = { ...state.value.staffValues[id], [f]: v } }
const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id))

function openForm(sc: Scenario) {
  failure.value = ''
  findings.value = []
  typedKeys.value = {}
  state.value = { ...emptyTry(), ...clone(sc.state) } as TryFormState
  editing.value = sc
}
// Saving updates the scenario: its state, the prediction and the name; its status starts over.
function saveForm() {
  const sc = editing.value!
  const expected = predictPath(props.graph, state.value, inputs.value)
  const where = expected.end ? `dẫn tới ${nodeName(expected.end)}` : expected.stoppedAt ? `dừng ở ${nodeName(expected.stoppedAt)}` : 'chưa rõ kết quả'
  const next: Scenario = { ...sc, state: clone(state.value), expected: { edges: expected.edges, end: expected.end, stoppedAt: expected.stoppedAt }, name: `Giá trị đã sửa · ${where}`, chips: [], hand: false }
  scenarios.value = scenarios.value.map((s) => (s.id === sc.id ? next : s))
  delete status[sc.id]
  return next
}
async function saveAndRun() {
  const next = saveForm()
  const missing = missingValues(inputs.value, next.state)
  if (missing.length) { failure.value = `Hãy điền: ${missing.join(', ')}`; return }
  editing.value = null
  await runOne(next)
}
// A key is read only from its own button, once, and nothing is saved: a plain run afterwards never reads it by surprise.
async function readReal(name: string) {
  const key = String(typedKeys.value[name] ?? '').trim()
  if (!key) {
    findings.value = []
    failure.value = 'Hãy điền: Mã cần tra'
    return
  }
  const res = await single({ ...state.value, readKeys: { [name]: key } })
  if (res) { editing.value = null; show('Giá trị tự điền', res, null) }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <header class="flex shrink-0 flex-col gap-2 border-b border-ash px-4 py-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="font-display text-title font-bold">Chạy thử</h3>
          <p class="mt-0.5 text-small text-fog wrap-anywhere">{{ `${scenarios.length} trường hợp thử cho “${graph.process.name}”, giá trị là ví dụ. Không ai nhận được việc, không lưu gì.` }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <UiButton id="try-all" icon="play" size="sm" variant="primary" :disabled="blocked || !batchable.length" @click="runAll">Chạy hết</UiButton>
          <UiButton id="try-reset" size="sm" :disabled="trying" @click="reset">Đặt lại</UiButton>
        </div>
      </div>
      <UiButton v-if="inspected" id="try-inspect" :disabled="blocked" @click="inspector = true">Xem dữ liệu từng bước ({{ inspected.answer.trace.frames.length }})</UiButton>
      <p v-if="errorCount > 0" class="text-small text-fog">Sửa hết lỗi rồi mới chạy thử được.</p>
      <p v-else-if="!batchable.length && scenarios.length" class="text-small text-fog">{{ `Không có trường hợp nào chạy một lượt được: mỗi trường hợp cần điền tay hoặc tra ${t('hoSo')} thật.` }}</p>
      <UiAlert v-if="failure && !editing && !inspector" tone="error">
        {{ failure }}
        <ul v-if="findings.length" class="list-disc pl-5"><li v-for="(m, i) in findings" :key="i">{{ m }}</li></ul>
      </UiAlert>
    </header>

    <div ref="cases" class="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3">
      <section v-if="coverage" id="try-coverage" aria-live="polite" class="flex shrink-0 flex-col gap-2 rounded-card border p-3 text-small" :class="coverage.odd || coverage.gaps.length ? 'border-amber-tint bg-amber-tint' : 'border-green-tint bg-green-tint'">
        <p class="text-body font-semibold">{{ coverage.odd ? `Đã thử ${coverage.ran} trường hợp: ${coverage.ran - coverage.odd} đi đúng các bước bạn đặt, ${coverage.odd} cần xem lại.` : `Đã thử ${coverage.ran} trường hợp: tất cả đi đúng các bước bạn đặt.` }}</p>
        <p>{{ coverage.gaps.length ? `Còn ${coverage.gaps.length} đường chưa được thử:` : 'Mọi đường các bước dẫn tới đều đã được thử.' }}</p>
        <ul v-if="coverage.gaps.length" class="flex flex-col gap-1">
          <li v-for="(g, i) in coverage.gaps" :key="g.edge">
            <UiButton :id="`try-gap-${i}`" variant="quiet" wrap @click="emit('focus-edge', g.edge)">{{ g.text }}<template v-if="g.reason"> · {{ g.reason }}</template></UiButton>
          </li>
        </ul>
      </section>
      <template v-for="grp in [{ id: 'auto', title: 'Đã điền sẵn giá trị', list: auto, run: 'Chạy', hand: false }, { id: 'hand', title: 'Cần bạn điền giá trị', list: byHand, run: 'Điền giá trị', hand: true }]" :key="grp.id">
        <section v-if="grp.list.length" :aria-label="grp.title" class="flex flex-col gap-2">
          <h4 class="text-small font-semibold text-slate">{{ `${grp.title} (${grp.list.length})` }}</h4>
          <article v-for="sc in grp.list" :id="`try-sc-${sc.id}`" :key="sc.id" class="flex flex-col gap-1.5 rounded-card border border-ash px-2.5 py-2">
            <div class="flex items-start justify-between gap-2">
              <p class="min-w-0 text-body font-semibold">{{ sc.name }}</p>
              <span class="shrink-0 whitespace-nowrap" :title="statusOf(sc).tip"><UiBadge :tone="statusOf(sc).tone">{{ statusOf(sc).text }}</UiBadge></span>
            </div>
            <p v-if="sc.chips.length" class="flex flex-wrap gap-1.5 text-small">
              <span v-for="c in sc.chips" :key="c.label" class="inline-flex max-w-full gap-1.5 rounded-pill bg-paper px-2 py-0.5"><span class="min-w-0 truncate text-fog" :title="c.label">{{ unitless(c.label) }}</span><strong class="shrink-0 font-semibold whitespace-nowrap">{{ c.value }}</strong></span>
            </p>
            <UiDisclosure v-if="passed[sc.id]" :summary="'Các bước đã qua'" :open="scenarios.length <= FEW || latest === sc.id" class="border-t border-ash">
            <ol :aria-label="`${sc.name}: các bước đã qua`" class="flex list-decimal flex-col gap-1.5 pl-5 text-body">
              <li v-for="(l, i) in passed[sc.id]" :key="i" class="wrap-anywhere"><strong class="font-semibold">{{ l.name }}</strong><template v-if="l.text">: {{ l.text }}</template> <UiBadge v-if="l.result" :tone="TONE[l.port!] ?? 'neutral'">{{ l.result }}</UiBadge></li>
            </ol>
            </UiDisclosure>
            <div class="flex items-center justify-end gap-3">
              <UiButton v-if="!grp.hand" :id="`try-edit-${sc.id}`" size="sm" variant="quiet" :disabled="trying" @click="openForm(sc)">Sửa giá trị</UiButton>
              <UiButton v-else :id="`try-edit-${sc.id}`" size="sm" variant="primary" :disabled="trying" @click="openForm(sc)">{{ grp.run }}</UiButton>
              <UiButton v-if="!grp.hand" :id="`try-run-${sc.id}`" icon="play" :aria-label="`Chạy trường hợp ${sc.name}`" size="sm" :disabled="blocked" @click="runOne(sc)">Chạy</UiButton>
            </div>
          </article>
        </section>
      </template>
      <footer class="flex shrink-0 flex-col gap-1 text-small text-fog">
        <p v-if="graph.nodes.some((n) => n.kind === 'screening')">Bước nhận xét không chạy thật khi chạy thử, kết quả là giả lập</p>
        <p>{{ `Không dùng ${t('hoSo')} thật của người khác` }}</p>
      </footer>
    </div>

    <TryInspector v-if="inspector && inspected" :graph="inspected.asked" :answer="inspected.answer" :busy="trying" :failure="failure"
      @close="inspector = false; failure = ''" @replay="revisit" @send="revisit($event, 'send')" />
    <UiDialog v-if="editing" open title="Sửa giá trị chạy thử" :description="editing.name" confirm-label="Lưu và chạy" :confirm-disabled="blocked" wide @close="editing = null" @confirm="saveAndRun">
      <div class="flex flex-col gap-4">
        <Fields :fields="formFields" v-model="state.values" />

        <section v-for="l in inputs.lookups" :key="l.name" class="flex flex-col gap-3 rounded-card border border-ash p-4" :aria-label="l.label">
          <h4 class="text-body font-semibold">{{ l.label }}</h4>
          <template v-if="typedCounts(l)">
            <fieldset class="flex flex-col gap-2">
              <legend class="sr-only">{{ l.label }}</legend>
              <label class="flex items-center gap-2 text-body">
                <input :id="`try-found-${l.name}`" type="radio" :name="`try-found-${l.name}`" :checked="foundOf(l)" @change="setLooked(l.name, { found: true })" />
                Tìm thấy
              </label>
              <label class="flex items-center gap-2 text-body">
                <input :id="`try-missing-${l.name}`" type="radio" :name="`try-found-${l.name}`" :checked="!foundOf(l)" @change="setLooked(l.name, { found: false })" />
                Không tìm thấy
              </label>
            </fieldset>
            <template v-if="foundOf(l)">
              <UiField v-for="(c, i) in l.columns" :id="`try-${l.name}-${c.id}`" :key="c.id" :label="c.label" :hint="i === 0 ? 'Để trống thì dùng giá trị mặc định.' : undefined">
                <input :id="`try-${l.name}-${c.id}`" type="text" :class="input" :value="lookedOf(state, l.name).columns[c.id] ?? ''" @input="setColumn(l.name, c.id, ($event.target as HTMLInputElement).value)" />
              </UiField>
            </template>
          </template>
          <template v-if="l.keyable">
            <UiField :id="`try-key-${l.name}`" label="Mã cần tra">
              <input :id="`try-key-${l.name}`" type="text" :class="input" :value="typedKeys[l.name] ?? ''" @input="typedKeys[l.name] = ($event.target as HTMLInputElement).value" />
            </UiField>
            <div><UiButton :id="`try-read-${l.name}`" size="sm" :disabled="blocked" @click="readReal(l.name)">Đọc dữ liệu thật</UiButton></div>
          </template>
        </section>

        <div v-if="hasOwnRecord" class="flex flex-col gap-1.5">
          <label class="flex items-center gap-2 text-body">
            <input id="try-own" type="checkbox" :checked="state.useOwnRecord" @change="state.useOwnRecord = ($event.target as HTMLInputElement).checked" />
            {{ `Tra ${t('hoSo')} thật của chính tôi` }}
          </label>
          <small class="text-micro text-fog">Chỉ đọc đúng dữ liệu của chính bạn.</small>
        </div>

        <template v-for="a in inputs.approvals" :key="a.id">
          <UiField v-for="(v, i) in visits(a)" :id="v.id" :key="v.id" :label="v.label">
            <UiSelect :id="v.id" :options="a.decisions.map((d) => ({ value: d, label: DECISION[d] ?? 'Một lựa chọn khác' }))" :model-value="v.value" @update:model-value="setChoice(a, i, $event)" />
          </UiField>
        </template>

        <section v-for="s in inputs.staff" :key="s.id" class="flex flex-col gap-3" :aria-label="s.name">
          <h4 class="text-body font-semibold">{{ s.name }}</h4>
          <UiField v-for="f in s.fields" :id="`try-staff-${s.id}-${f.id}`" :key="f.id" :label="f.label" required>
            <UiSelect v-if="choicesOf(f)" :id="`try-staff-${s.id}-${f.id}`" :options="pickOptions(f)" :model-value="state.staffValues[s.id]?.[f.id] ?? ''" @update:model-value="setStaff(s.id, f.id, $event)" />
            <UiDate v-else-if="f.kind === 'date'" :id="`try-staff-${s.id}-${f.id}`" :model-value="state.staffValues[s.id]?.[f.id] ?? ''" @update:model-value="setStaff(s.id, f.id, $event)" />
            <input v-else :id="`try-staff-${s.id}-${f.id}`" type="text" :class="input" :value="state.staffValues[s.id]?.[f.id] ?? ''" @input="setStaff(s.id, f.id, ($event.target as HTMLInputElement).value)" />
          </UiField>
        </section>

        <label v-for="n in inputs.timed" :key="n.id" class="flex items-center gap-2 text-body">
          <input :id="`try-timeout-${n.id}`" type="checkbox" :checked="state.timeouts.includes(n.id)" @change="state.timeouts = toggle(state.timeouts, n.id, ($event.target as HTMLInputElement).checked)" />
          {{ `Giả lập quá hạn: ${n.name}` }}
        </label>
        <UiField v-for="n in inputs.plugins" :id="`try-plugin-${n.id}`" :key="n.id" :label="`Kết quả của ${n.name}`" hint="Chạy thử không gọi tiện ích thật: chọn trường hợp bạn muốn thử.">
          <UiSelect :id="`try-plugin-${n.id}`" :options="[{ value: '', label: 'Theo kết quả mẫu của tiện ích' }, ...n.ports]" :model-value="state.pluginPorts?.[n.id] ?? ''" @update:model-value="setPort(n.id, $event)" />
        </UiField>
        <label v-if="inputs.hasIssue" class="flex items-center gap-2 text-body">
          <input id="try-issue" type="checkbox" :checked="state.issueFails" @change="state.issueFails = ($event.target as HTMLInputElement).checked" />
          {{ `Giả lập cấp ${t('vanBan')} thất bại` }}
        </label>

        <UiAlert v-if="failure" tone="error">
          {{ failure }}
          <ul v-if="findings.length" class="list-disc pl-5"><li v-for="(m, i) in findings" :key="i">{{ m }}</li></ul>
        </UiAlert>
      </div>
    </UiDialog>
  </div>
</template>
