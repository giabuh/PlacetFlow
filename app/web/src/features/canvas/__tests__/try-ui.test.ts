// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reactive } from 'vue'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { pick } from './pick.ts'
import { tryBody, tryInputs } from '../model/try-state.ts'
import { generateScenarios, predictPath } from '../model/scenarios.ts'
import { titleOf } from '../model/blocks.ts'
import type { CanvasGraph, Scenario } from '../model/types.ts'
import type { TryCoverageEvent, TryPlayEvent } from '../components/types.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/specs/duyet-to-trinh.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles((built as unknown as { key: string }).key, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
const catalog = { sources: Object.values(SOURCES).map((s) => ({ view: s.view, nhan: s.nhan, ca_nhan: s.ca_nhan, cot: s.cot })) }
const inputs = tryInputs(graph, catalog)
const keyable = inputs.lookups.find((l) => l.keyable)
const gen = generateScenarios(graph, inputs)
const auto = gen.scenarios.filter((s) => !s.hand)
const [first, , looped] = auto
// What the server would answer for a scenario if the prediction were exact.
const answerFor = (sc: Scenario) => {
  const p = predictPath(graph, sc.state, inputs)
  return { path: p.steps.map((x) => ({ node: x.node, port: x.port, edge: x.edge, why: '' })), reasons: [], outcome: p.end ? (graph.nodes.find((n) => n.id === p.end)!.props as { outcome: string }).outcome : 'stopped', stoppedAt: p.stoppedAt ? { node: p.stoppedAt, message: 'x' } : null, defaults: [] }
}
const WRONG = { path: [{ node: graph.nodes[0].id, port: null, edge: null, why: '' }], reasons: [], outcome: 'rejected', stoppedAt: null, defaults: [] }

type TryCallBody = { choices: Record<string, unknown>; readKeys?: Record<string, string>; useOwnRecord?: boolean; timeouts: string[]; issueFails: boolean; [k: string]: unknown }
type TryBatchBody = { baseVersion: number | null; runs: Record<string, unknown>[]; [k: string]: unknown }
type TryEvent = ['play', TryPlayEvent | null] | ['coverage', TryCoverageEvent | null] | ['focus-edge', string]

const fakeTimers = () => {
  const queue: ((() => void) | null)[] = []
  return { queue, setTimeout: (fn: () => void) => queue.push(fn) - 1, clearTimeout: (i: number) => { queue[i] = null }, tick: () => { const fn = queue.shift(); fn?.() } }
}
const mount = (extra: { graph?: CanvasGraph; answer?: unknown; props?: Record<string, unknown> } = {}) => {
  const calls: TryCallBody[] = []; const batches: TryBatchBody[] = []; const events: TryEvent[] = []
  const g = extra.graph ?? graph
  return mountSfc('features/canvas/components/TryPanel.vue', {
    graph: g, baseVersion: 4, catalog, errorCount: 0,
    ask: async (body: TryCallBody) => { calls.push(body); return extra.answer ?? answerFor(first) },
    askBatch: async (body: TryBatchBody) => { batches.push(body); return { results: body.runs.map((_, i) => answerFor(auto[i])) } },
    onPlay: (a: TryPlayEvent | null) => events.push(['play', a]), onCoverage: (c: TryCoverageEvent | null) => events.push(['coverage', c]), onFocusEdge: (e: string) => events.push(['focus-edge', e]),
    ...extra.props,
  }).then((page) => ({ page, calls, batches, events }))
}
// A native v-model has no listener in the fake tree; the handler Vue compiled for it is on the props.
const fill = async (page: MountedPage, id: string, v: unknown) => { (page.need(id).props['onUpdate:modelValue'] as (x: unknown) => void)(v); await page.settle() }
const plays = (events: TryEvent[]) => events.filter((e): e is ['play', TryPlayEvent | null] => e[0] === 'play')

test('header, the list with statuses and chips, the footer notes, and the blocked state', async () => {
  const { page } = await mount({ props: { errorCount: 2 } })
  assert.ok(page.text.includes(`${gen.scenarios.length} trường hợp thử cho`))
  assert.ok(page.text.includes(`Đã điền sẵn giá trị (${auto.length})`))
  assert.ok(page.text.includes(first.name))
  assert.equal((page.text.match(/Chưa chạy/g) ?? []).length, gen.scenarios.length)
  assert.ok(page.text.includes('Bước nhận xét không chạy thật khi chạy thử, kết quả là giả lập') && page.text.includes('thật của người khác'))
  assert.equal(page.need('try-all').props.disabled, true)
  assert.equal(page.need(`try-run-${first.id}`).props.disabled, true)
  assert.ok(page.text.includes('Sửa hết lỗi rồi mới chạy thử được.'))
})

test('Chạy sends that scenario once, says how it ended and who did each step, and plays the answer', async () => {
  const { page, calls, events } = await mount()
  await page.click(`try-run-${first.id}`)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], { ...tryBody(graph, 4, inputs, first.state), inspect: true })
  assert.ok(!('useOwnRecord' in calls[0]) && !('readKeys' in calls[0]))
  const play = plays(events).at(-1)![1]!
  assert.equal(play.name, first.name)
  assert.equal(play.ok, true)
  assert.equal(play.view.steps.length, answerFor(first).path.length)
  assert.match(page.text, /Trưởng phòng duyệt: Trưởng đơn vị của người gửi duyệt\s*Duyệt/)
  assert.match(page.text, /Kết thúc, được duyệt/)
  assert.doesNotMatch(page.text, /Trường hợp \d|Khớp|kịch bản|đường nối/i)
})

test('a different path is told apart and says where; an unexpected stop reads Dừng', async () => {
  const wrong = await mount({ answer: WRONG })
  await wrong.page.click(`try-run-${first.id}`)
  assert.ok(wrong.page.text.includes('Khác các bước bạn đặt'))
  assert.equal(plays(wrong.events).at(-1)![1]!.ok, false)
  const stop = await mount({ answer: { ...WRONG, outcome: 'stopped', stoppedAt: { node: graph.nodes[0].id, message: 'Cổng chưa nối' } } })
  await stop.page.click(`try-run-${first.id}`)
  assert.ok(stop.page.text.includes('Dừng: Cổng chưa nối'))
})

test('a refusal that ends approved is never counted as expected, though the way is the one that was drawn', async () => {
  const wrong = structuredClone(graph)
  for (const n of wrong.nodes) if (n.kind === 'end') n.props.outcome = 'approved'
  const refused = auto.find((s) => answerFor(s).outcome === 'rejected')!
  const { page, events } = await mount({ graph: wrong, answer: { ...answerFor(refused), outcome: 'approved' } })
  await page.click(`try-run-${refused.id}`)
  assert.ok(page.text.includes('Từ chối nhưng được duyệt'), page.text)
  assert.equal(plays(events).at(-1)![1]!.ok, false)
})

test('Chạy hết sends one batch without own record or keys, then marks what was not walked', async () => {
  const { page, batches, calls, events } = await mount()
  await page.click('try-all')
  assert.match(page.text, /đi đúng các bước bạn đặt/)
  assert.equal(batches.length, 1)
  assert.equal(calls.length, 0)
  assert.equal(batches[0].runs.length, auto.length)
  assert.equal(batches[0].baseVersion, 4)
  for (const r of batches[0].runs) {
    for (const k of ['useOwnRecord', 'readKeys', 'graph', 'baseVersion']) assert.ok(!(k in r), k)
    assert.deepEqual(Object.keys(r).sort(), ['choices', 'issueFails', 'looked', 'staffValues', 'timeouts', 'values'])
  }
  assert.ok(!page.text.includes('Chưa chạy'))
  const walked = new Set(auto.flatMap((s) => s.expected.edges))
  const gaps = graph.edges.filter((e) => !walked.has(e.id)).map((e) => e.id)
  assert.ok(gaps.length > 0, 'the fixture has an edge no scenario walks')
  assert.ok(page.text.includes(`Còn ${gaps.length} đường chưa được thử:`))
  assert.ok(page.text.includes('chỉ xảy ra khi dữ liệu thay đổi giữa hai lần tra — chạy thử không giả lập được'))
  assert.deepEqual(events.filter((e): e is ['coverage', TryCoverageEvent | null] => e[0] === 'coverage').at(-1)![1]!.uncovered, gaps)
  await page.click('try-gap-0')
  assert.deepEqual(events.at(-1), ['focus-edge', gaps[0]])
  assert.equal(plays(events).filter((e) => e[1]).length, 0, 'no animation for the whole batch')
})

test('a run the batch answered with an error reads Lỗi and the others keep their status', async () => {
  const { page } = await mount({ props: { askBatch: async (b: TryBatchBody) => ({ results: b.runs.map((_, i) => (i === 0 ? { error: { message: 'Thiếu dữ liệu', findings: [] } } : answerFor(auto[i]))) }) } })
  await page.click('try-all')
  assert.ok(page.text.includes('Lỗi'))
  assert.equal((page.text.match(/Kết thúc, |cần xem lại\./g) ?? []).length > 1, true)
  assert.ok(!page.text.includes('Chưa chạy'))
})

test('Sửa giá trị opens the form on the scenario; saving updates, renames, re-predicts and runs it', async () => {
  const { page, calls, events } = await mount()
  await page.click(`try-edit-${first.id}`)
  assert.ok(page.text.includes('Sửa giá trị chạy thử'))
  await page.press('Lưu và chạy')
  assert.deepEqual(calls[0], { ...tryBody(graph, 4, inputs, first.state), inspect: true }, 'the form was prefilled from the scenario')
  assert.ok(page.text.includes('Giá trị đã sửa'))
  assert.ok(!page.text.includes(first.name))
  assert.equal(plays(events).at(-1)![1]!.name.startsWith('Giá trị đã sửa'), true)
})

test('an approval with a sequence shows one select per visit', async () => {
  const { page, calls } = await mount()
  await page.click(`try-edit-${looped.id}`)
  assert.ok(page.text.includes('Lần 1') && page.text.includes('Lần 2'))
  assert.ok(page.el('try-choice-bgdReview-0') && page.el('try-choice-bgdReview-1'))
  assert.ok(page.el('try-choice-tpReview') && !page.el('try-choice-tpReview-0'))
  await pick(page, 'try-choice-bgdReview-1', 'Từ chối')
  await page.press('Lưu và chạy')
  assert.deepEqual(calls[0].choices.bgdReview, ['bo-sung', 'tu-choi'])
})

test('the form keeps own record, a typed key sent once, a timeout, the issue toggle and a decision', async () => {
  const { page, calls } = await mount()
  await page.click(`try-edit-${first.id}`)
  assert.ok(keyable, 'the fixture has a non-personal source')
  await page.click(`try-read-${keyable.name}`)
  assert.ok(page.text.includes('Hãy điền: Mã cần tra'))
  await page.input(`try-key-${keyable.name}`, ' K1 ')
  await page.click(`try-read-${keyable.name}`)
  assert.equal(calls.at(-1)!.inspect, undefined)
  assert.deepEqual(calls.at(-1)!.readKeys, { [keyable.name]: 'K1' })
  await page.click(`try-edit-${first.id}`)
  await page.check('try-own')
  await page.check('try-timeout-screen')
  await page.check('try-issue')
  await pick(page, 'try-choice-tpReview', 'Từ chối')
  await page.press('Lưu và chạy')
  const b = calls.at(-1)!
  assert.ok(!('readKeys' in b))
  assert.equal(b.useOwnRecord, true)
  assert.equal(b.inspect, undefined)
  assert.deepEqual(b.timeouts, ['screen'])
  assert.equal(b.issueFails, true)
  assert.equal(b.choices.tpReview, 'tu-choi')
})

test('a scenario saved with the own record is left out of the batch', async () => {
  const { page, batches } = await mount()
  await page.click(`try-edit-${first.id}`)
  await page.check('try-own')
  await page.press('Lưu và chạy')
  await page.click('try-all')
  assert.equal(batches[0].runs.length, auto.length - 1)
  assert.ok(batches[0].runs.every((r) => !('useOwnRecord' in r)))
})

test('a 400 lists its findings and the scenario reads Lỗi', async () => {
  const { page } = await mount({ props: { ask: async () => { throw Object.assign(new Error('Sai'), { status: 400, body: { findings: [{ message: 'Lỗi một' }, { message: 'Lỗi hai' }] } }) } } })
  await page.click(`try-run-${first.id}`)
  assert.ok(page.text.includes('Lỗi một') && page.text.includes('Lỗi hai'))
  assert.ok(page.text.includes('Lỗi'))
})

test('an answer for a graph that changed meanwhile is dropped', async () => {
  const g = reactive(JSON.parse(JSON.stringify(graph)))
  const { page, events } = await mount({ graph: g, props: { ask: async () => { g.process.name = 'Đổi tên'; return answerFor(first) } } })
  await page.click(`try-run-${first.id}`)
  assert.ok(page.text.includes('Bản thiết kế vừa đổi. Hãy chạy thử lại.'))
  assert.equal(plays(events).filter((e) => e[1]).length, 0)
})

test('a graph change clears the run and the coverage, and makes the scenarios again after a pause', async () => {
  const g = reactive(JSON.parse(JSON.stringify(graph)))
  const timers = fakeTimers()
  const { page, events } = await mount({ graph: g, props: { timers } })
  await page.click('try-all')
  assert.ok(page.text.includes('chưa được thử'))
  g.process.name = 'Khác'
  await page.settle()
  assert.deepEqual(events.at(-2), ['play', null])
  assert.deepEqual(events.at(-1), ['coverage', null])
  timers.tick(); await page.settle()
  assert.ok(!page.text.includes('chưa được thử'))
  assert.equal((page.text.match(/Chưa chạy/g) ?? []).length, gen.scenarios.length)
  assert.ok(page.text.includes('“Khác”'))
})

test('Đặt lại clears the statuses, the coverage and the run', async () => {
  const { page, events } = await mount()
  await page.click('try-all')
  await page.click('try-reset')
  assert.ok(!page.text.includes('chưa được thử') && !page.text.includes('Kết thúc, '))
  assert.deepEqual(events.at(-1), ['coverage', null])
})

test('the batch note counts hand-fill and own-record skips apart, and Chạy hết says why it is off when nothing can run in a batch', async () => {
  const { page, events } = await mount()
  await page.click(`try-edit-${first.id}`)
  await page.check('try-own')
  await page.press('Lưu và chạy')
  await page.click('try-all')
  const note = events.filter((e): e is ['coverage', TryCoverageEvent | null] => e[0] === 'coverage').at(-1)![1]!.note
  assert.ok(note.includes(`Đã thử ${auto.length - 1}/${gen.scenarios.length} trường hợp (1 tra`) && note.includes('thật nên chạy riêng'), note)
  assert.ok(!note.includes('cần điền tay'))
})

test('a graph that changes while the batch is out leaves no scenario saying Đang chạy…', async () => {
  const g = reactive(JSON.parse(JSON.stringify(graph)))
  const { page } = await mount({ graph: g, props: { askBatch: async (b: TryBatchBody) => { g.process.name = 'Đổi tên'; return { results: b.runs.map((_, i) => answerFor(auto[i])) } } } })
  await page.click('try-all')
  assert.ok(page.text.includes('Bản thiết kế vừa đổi. Hãy chạy thử lại.'))
  assert.ok(!page.text.includes('Đang chạy…'))
})

test('replaying a visit uses the checkpoint, the selected port and the original graph, then reset hides the inspector', async () => {
  const frame = { node: 'tpReview', visit: 1, input: [{ label: 'Nội dung', value: 'Mẫu' }], output: [{ label: 'Kết quả', value: 'duyet' }],
    options: [{ id: 'duyet', label: 'Duyệt' }, { id: 'tu-choi', label: 'Từ chối' }], port: 'duyet', why: '' }
  const { page, calls } = await mount({ answer: { ...answerFor(first), trace: { id: 'a', frames: [frame] } } })
  await page.click('try-run-' + first.id)
  await page.click('try-inspect')
  assert.match(page.text, /Bước này đọc.*Mẫu.*Bước này ghi thêm/s)
  await page.change('try-option', 'tu-choi')
  await page.click('try-step')
  assert.deepEqual(calls[1], { graph, baseVersion: 4, id: 'a', index: 0, mode: 'step', port: 'tu-choi' })
  await page.press('Về bản nháp')
  await page.click('try-reset')
  assert.ok(!page.text.includes('Xem từng bước'))
})

test('the dedicated test receiver needs a second explicit action and the browser supplies no delivery data', async () => {
  const g = JSON.parse(JSON.stringify(graph))
  g.nodes.push({ id: 'samplePlugin', kind: 'plugin', name: 'Gửi thử', parts: { ports: ['sent'] },
    props: { plugin: 'notify', major: 1, inputs: {}, config: {} }, timer: null })
  const deliveries: unknown[] = []
  const frame = { node: 'samplePlugin', visit: 1, input: [], output: [], port: 'sent', why: '',
    test: { label: 'Hộp thư mẫu', inputs: [{ label: 'Nội dung', value: 'Thử nghiệm' }] } }
  const { page } = await mount({ graph: g, answer: { ...answerFor(first), trace: { id: 'a', frames: [frame] } },
    props: { testPlugin: async (payload: unknown) => { deliveries.push(payload) } } })
  await page.click('try-run-' + first.id)
  await page.click('try-inspect')
  await page.click('try-test')
  assert.match(page.text, /Hộp thư mẫu.*Thử nghiệm/s)
  assert.deepEqual(deliveries, [])
  await page.press('Hủy')
  assert.equal(page.el('try-send'), null)
  await page.click('try-test')
  await page.click('try-send')
  assert.deepEqual(deliveries, [{ graph: g, baseVersion: 4, id: 'a', index: 0, confirm: true }])
  assert.equal(page.el('try-test'), null)
  assert.match(page.text, /Đã gửi đến Hộp thư mẫu/)
})
