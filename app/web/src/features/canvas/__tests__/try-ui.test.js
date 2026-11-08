// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reactive } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { pick } from './pick.js'
import { tryInputs } from '../model/try-state.js'
import { KIND_TITLE } from '../model/blocks.js'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.js'
import { build, packageFiles } from '../../../../../server/builder/build.js'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.js'
import { availableTemplates } from '../../../../../server/workflow/templates.js'
import { SOURCES } from '../../../../../test/support/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/specs/duyet-to-trinh.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles(built.key, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
const catalog = { sources: Object.values(SOURCES).map((s) => ({ view: s.view, nhan: s.nhan, ca_nhan: s.ca_nhan, cot: s.cot })) }
const inputs = tryInputs(graph, catalog)
const keyable = inputs.lookups.find((l) => l.keyable)
const ANSWER = { path: [{ node: graph.nodes[0].id, port: null, why: '' }], reasons: ['Thiếu số tiền'], outcome: 'rejected', stoppedAt: null, defaults: [] }

const mount = (extra = {}) => {
  const calls = []; const events = []
  const g = extra.graph ?? graph
  return mountSfc('features/canvas/components/TryPanel.vue', {
    graph: g, baseVersion: 4, catalog, errorCount: 0,
    ask: async (body) => { calls.push(body); return extra.answer ?? ANSWER },
    onResult: (a) => events.push(['result', a]), onStep: (k) => events.push(['step', k]), play: false, ...extra.props,
  }).then((page) => ({ page, calls, events }))
}
// A native v-model has no listener in the fake tree; the handler Vue compiled for it is on the props.
const fill = async (page, id, v) => { page.need(id).props['onUpdate:modelValue'](v); await page.settle() }
const fillRequired = async (page) => { for (const f of inputs.fields.filter((x) => x.required)) await (f.values || f.kind === 'boolean' ? pick(page, `f-${f.id}`, f.values ? (f.values[0].name ?? f.values[0]) : 'Có') : fill(page, `f-${f.id}`, '5')) }

test('header, blocked state and missing values', async () => {
  const blocked = await mount({ props: { errorCount: 2 } })
  assert.ok(blocked.page.text.includes('Không gửi') && blocked.page.text.includes('AI không chạy.'))
  assert.equal(blocked.page.need('try-run').props.disabled, true)
  assert.ok(blocked.page.text.includes('Sửa hết lỗi rồi mới chạy thử được.'))
  const { page, calls } = await mount()
  await page.click('try-run')
  assert.ok(page.text.includes('Hãy điền: '))
  assert.equal(calls.length, 0)
})

test('a filled form sends its body, the read key once', async () => {
  const { page, calls, events } = await mount()
  await fillRequired(page)
  await page.click('try-run')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].baseVersion, 4)
  assert.ok(!('readKeys' in calls[0]))
  assert.deepEqual(events.at(-1), ['result', ANSWER])
  const b = calls[0]
  assert.deepEqual(b.values, { title: '5', hangMuc: 'thiet-bi', soTien: 5 })
  assert.deepEqual(b.looked, { cb: { found: true }, dm: { found: true } })
  assert.deepEqual(b.choices, { bgdReview: 'duyet', tpReview: 'duyet' })
  assert.deepEqual([b.timeouts, b.issueFails, 'useOwnRecord' in b], [[], false, false])
  assert.ok(keyable, 'the fixture has a non-personal source')
  await page.click(`try-read-${keyable.name}`)
  assert.ok(page.text.includes('Hãy điền: Mã để tra'))
  await page.input(`try-key-${keyable.name}`, ' K1 ')
  await page.click(`try-read-${keyable.name}`)
  assert.deepEqual(calls.at(-1).readKeys, { [keyable.name]: 'K1' })
  await page.click('try-run')
  assert.ok(!('readKeys' in calls.at(-1)))
})

test('result lines and step-through', async () => {
  const { page, events } = await mount()
  await fillRequired(page)
  await page.click('try-run')
  for (const s of ['Kết quả: bị từ chối', 'sẽ thấy các lý do:', 'Thiếu số tiền', 'Các bước sẽ đi qua:', 'Khi có dữ liệu mới lúc kiểm tra lại, đường đi có thể khác.']) assert.ok(page.text.includes(s), s)
  await page.check('try-stepping')
  assert.ok(page.text.includes('1 / 1'))
  assert.deepEqual(events.at(-1), ['step', 0])
  await page.check('try-stepping', false)
  assert.deepEqual(events.at(-1), ['step', null])
})

test('stopped outcome and no reasons', async () => {
  const { page } = await mount({ answer: { ...ANSWER, reasons: [], outcome: 'stopped', stoppedAt: { node: graph.nodes[0].id, message: 'Cổng chưa nối' } } })
  await fillRequired(page)
  await page.click('try-run')
  assert.ok(page.text.includes(`Dừng ở bước "${graph.nodes[0].name || KIND_TITLE[graph.nodes[0].kind]}": Cổng chưa nối`))
  assert.ok(page.text.includes('Không có lý do nào được báo.'))
})

test('an answer for a graph that changed meanwhile is dropped', async () => {
  const g = reactive(JSON.parse(JSON.stringify(graph)))
  const { page, events } = await mount({ graph: g, props: { ask: async () => { g.process.name = 'Đổi tên'; return ANSWER } } })
  await fillRequired(page)
  await page.click('try-run')
  assert.ok(page.text.includes('Bản thiết kế vừa đổi. Hãy chạy thử lại.'))
  assert.ok(!page.text.includes('Kết quả'))
  assert.ok(!events.some((e) => e[0] === 'result' && e[1]))
})

test('a graph change clears the answer and emits result(null)', async () => {
  const g = reactive(JSON.parse(JSON.stringify(graph)))
  const { page, events } = await mount({ graph: g })
  await fillRequired(page)
  await page.click('try-run')
  assert.ok(page.text.includes('Kết quả'))
  g.process.name = 'Khác'
  await page.settle()
  assert.ok(!page.text.includes('Kết quả'))
  assert.deepEqual(events.at(-1), ['result', null])
})

test('a 400 lists its findings', async () => {
  const { page } = await mount({ props: { ask: async () => { throw Object.assign(new Error('Sai'), { status: 400, body: { findings: [{ message: 'Lỗi một' }, { message: 'Lỗi hai' }] } }) } } })
  await fillRequired(page)
  await page.click('try-run')
  assert.ok(page.text.includes('Lỗi một') && page.text.includes('Lỗi hai'))
})

test('own record, a timeout, the issue toggle and a decision reach the body', async () => {
  const { page, calls } = await mount()
  await fillRequired(page)
  await page.check('try-own')
  await page.check('try-timeout-screen')
  await page.check('try-issue')
  await pick(page, 'try-choice-tpReview', 'Từ chối')
  await page.click('try-run')
  const b = calls[0]
  assert.equal(b.useOwnRecord, true)
  assert.deepEqual(b.timeouts, ['screen'])
  assert.equal(b.issueFails, true)
  assert.deepEqual(b.choices, { bgdReview: 'duyet', tpReview: 'tu-choi' })
})

test('a nameless start block shows its kind title in the steps and the stop line', async () => {
  const nameless = { ...graph, nodes: graph.nodes.map((n, i) => (i === 0 ? { ...n, name: ' ' } : n)) }
  const title = KIND_TITLE[nameless.nodes[0].kind]
  const { page } = await mount({ graph: nameless, answer: { ...ANSWER, outcome: 'stopped', stoppedAt: { node: nameless.nodes[0].id, message: 'x' } } })
  await fillRequired(page)
  await page.click('try-run')
  assert.ok(page.text.includes(`Dừng ở bước "${title}": x`))
  assert.ok(page.text.includes(`Các bước sẽ đi qua:${title}`))
})

const fakeTimers = () => {
  const queue = []
  return { queue, setTimeout: (fn) => queue.push(fn) - 1, clearTimeout: (i) => { queue[i] = null }, tick: () => { const fn = queue.shift(); fn?.() } }
}

test('the start form is the form preview and the answer plays on its own, replay restarts it', async () => {
  const timers = fakeTimers()
  const two = { ...ANSWER, path: [{ node: graph.nodes[0].id, port: null, why: '' }, { node: graph.nodes[1].id, port: null, why: 'Số tiền lớn' }] }
  const { page, events } = await mount({ answer: two, props: { play: true, timers } })
  assert.ok(page.text.includes(inputs.fields[0].label))
  await fillRequired(page)
  await page.click('try-run')
  const steps = () => events.filter((e) => e[0] === 'step').map((e) => e[1])
  assert.equal(steps().at(-1), 0)
  timers.tick(); await page.settle()
  assert.equal(steps().at(-1), 1)
  assert.ok(page.text.includes('2 / 2'))
  await page.click('try-replay')
  assert.equal(steps().at(-1), 0)
})

test('playback halts when a stepper control is used and when the panel goes away', async () => {
  const two = { ...ANSWER, path: [{ node: graph.nodes[0].id, port: null, why: '' }, { node: graph.nodes[1].id, port: null, why: '' }, { node: graph.nodes[0].id, port: null, why: '' }] }
  for (const stop of [(page) => page.click('try-next'), (page) => page.check('try-stepping', false), (page) => page.unmount()]) {
    const timers = fakeTimers()
    const { page, events } = await mount({ answer: two, props: { play: true, timers } })
    await fillRequired(page)
    await page.click('try-run')
    await stop(page)
    const before = events.length
    timers.queue.forEach((fn) => fn?.())
    await page.settle()
    assert.equal(events.length, before, 'no step after the stop')
  }
})

test('"Chạy lại" asks again with the inputs as they are now', async () => {
  const { page, calls } = await mount()
  await fillRequired(page)
  await page.click('try-run')
  const f = inputs.fields.find((x) => x.required && !x.values && x.kind !== 'boolean')
  await fill(page, `f-${f.id}`, '7')
  await page.click('try-replay')
  assert.equal(calls.length, 2)
  assert.equal(String(calls[1].values[f.id]), '7')
})
