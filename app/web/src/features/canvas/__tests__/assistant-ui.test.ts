// SPDX-License-Identifier: Apache-2.0
// The canvas assistant pieces: step-free note text, the panel run, the notes card and the AI-criteria button.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { canvasNoteText, noteText, NOTE_TEXT_CODES, STEP_FREE_CODES, type AssistantSendInput } from '../model/assistant.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import type { GraphOp } from '../model/types.ts'
import type { HandoffPayload } from '../components/types.ts'

const PARAMS = { name: 'A', level: 'b', label: 'C', group: 'D', view: 'v', reason: 'r', steps: [1, 2], part: 2, max: 3 }
const ok = (part: number) => ({ part, status: 'ok', spec: { name: `sau-${part}` }, notes: [{ node: null, code: 'no_approvals', params: {} }], aiCriteria: part === 3 ? ['Giá cao'] : undefined })
const http = (status: number, body?: { message?: string }) => Object.assign(new Error(body?.message ?? 'x'), { status, body })
const mountAssistant = (send: (b: AssistantSendInput) => Promise<unknown>, more: Record<string, unknown> = {}) => mountSfc('features/canvas/components/CanvasAssistant.vue', { spec: null, send, ...more })
const write = (page: MountedPage, text: string) => page.input('c-assistant-text', text)
const LONG = 'Một mô tả đủ dài để vượt qua hai mươi ký tự'

test('STEP_FREE covers the step-bound codes, none says "bước <n>", the rest fall back to noteText', () => {
  for (const code of STEP_FREE_CODES) {
    assert.ok(canvasNoteText({ code, params: PARAMS }), code)
    assert.doesNotMatch(canvasNoteText({ code, params: PARAMS }), /bước \d/, code)
  }
  assert.equal(canvasNoteText({ code: 'part_failed', params: PARAMS }), 'Trợ lý chưa gợi ý được phần này. Hãy tự vẽ phần Nguồn dữ liệu và quy tắc.')
  assert.match(canvasNoteText({ code: 'source_repeated', params: PARAMS }), /ở khối Tra dữ liệu\.$/)
  for (const code of NOTE_TEXT_CODES) assert.doesNotMatch(canvasNoteText({ code, params: PARAMS }), /bước \d/, code)
  assert.equal(canvasNoteText({ code: 'part_failed', params: { steps: [1] } }), 'Trợ lý chưa gợi ý được phần này. Hãy tự vẽ phần này.')
  for (const code of NOTE_TEXT_CODES.filter((c) => !STEP_FREE_CODES.includes(c))) assert.equal(canvasNoteText({ code, params: PARAMS }), noteText({ code, params: PARAMS }))
  assert.doesNotMatch(canvasNoteText({ code: 'both_run', params: PARAMS }), /Duyệt xong là đủ/)
  assert.match(noteText({ code: 'both_run', params: PARAMS }), /Duyệt xong là đủ/)
  assert.equal(canvasNoteText({ code: 'nope' }), '')
})

test('the panel runs the three parts through send and hands off the spec, notes, criteria and writes', async () => {
  const seen: number[] = []
  const handoffs: HandoffPayload[] = []
  const page = await mountAssistant(async (b) => { seen.push(b.part); return ok(b.part) }, { hasContent: false, onHandoff: (h: HandoffPayload) => handoffs.push(h) })
  assert.equal(page.need('c-assistant-go').props.disabled, true)
  await write(page, 'ngắn')
  assert.match(page.text, /Hãy mô tả trong khoảng 20 đến 4000 ký tự/)
  await write(page, LONG)
  assert.equal(page.need('c-assistant-go').props.disabled, false)
  await page.click('c-assistant-go')
  await page.settle()
  assert.deepEqual(seen, [1, 2, 3])
  assert.equal(handoffs.length, 1)
  assert.deepEqual(handoffs[0], { spec: { name: 'sau-3' }, notes: [1, 2, 3].map(() => ({ node: null, code: 'no_approvals', params: {} })), aiCriteria: ['Giá cao'], ghi: [] })
})

test('the card glows only while a part runs, tells its phase, and keeps the parts after the hand-off', async () => {
  let release!: () => void
  const phases: string[] = []
  const send = (b: AssistantSendInput) => (b.part === 2 ? new Promise((resolve) => { release = () => resolve(ok(2)) }) : Promise.resolve(ok(b.part)))
  const page = await mountAssistant(send, { hasContent: false, onPhase: (p: string) => phases.push(p), onHandoff: () => {} })
  const glows = () => /\bai-vien\b/.test((page.need('c-assistant-card').props.class as string | undefined) ?? '')
  assert.equal(glows(), false)
  await write(page, LONG)
  await page.click('c-assistant-go')
  await page.settle()
  assert.equal(glows(), true)
  assert.match(page.text, /AI đang vẽ quy trình/)
  release()
  await page.settle()
  await page.settle()
  assert.equal(glows(), false)
  assert.deepEqual(phases, ['idle', 'working', 'result'])
  assert.ok(!page.el('c-assistant-text'), 'no flash of the description form while the parent places the draft')
  assert.match(page.text, /Cấp duyệt, chia trường hợp và tiêu chí AI: Xong/)
})

test('hasContent asks first: nothing is sent before the confirm, then Vẽ runs it', async () => {
  let calls = 0
  const page = await mountAssistant(async (b) => { calls++; return ok(b.part) }, { hasContent: true })
  await write(page, LONG)
  await page.click('c-assistant-go')
  assert.equal(calls, 0)
  assert.ok(page.text.includes('Khi bản vẽ xong, nội dung đang có trên khung vẽ sẽ được thay.'))
  await page.press('Vẽ')
  await page.settle()
  assert.equal(calls, 3)
})

test('a start text sends the first request with it at once on an empty board, and asks first over content', async () => {
  const kept: AssistantSendInput[] = []
  const asking = await mountAssistant(async (b) => { kept.push(b); return ok(b.part) }, { hasContent: true, start: LONG })
  await asking.settle()
  assert.ok(asking.text.includes('Thay nội dung đang có?'))
  assert.equal(kept.length, 0)
  const sent: AssistantSendInput[] = []
  const page = await mountAssistant(async (b) => { sent.push(b); return ok(b.part) }, { hasContent: false, start: LONG })
  await page.settle()
  assert.equal(sent[0].part, 1)
  assert.ok(JSON.stringify(sent[0]).includes(LONG), 'the start text is what is sent')
  assert.ok(!page.text.includes('Thay nội dung đang có?'))
})

test('a failing part shows its message, Thử lại bước này and Mở phần đã có; retry reruns it', async () => {
  let down = true
  const send = async (b: AssistantSendInput) => {
    if (b.part === 2 && down) throw http(503, {})
    return ok(b.part)
  }
  const page = await mountAssistant(send, { hasContent: false })
  await write(page, LONG)
  await page.click('c-assistant-go')
  await page.settle()
  for (const text of ['Trợ lý AI đang không khả dụng', 'Thử lại bước này', 'Mở phần đã có', 'Chưa gợi ý được']) assert.ok(page.text.includes(text), text)
  down = false
  await page.click('c-assistant-retry')
  await page.settle()
  assert.ok(!page.el('c-assistant-retry'))
})

test('Dừng stops a running call and offers the retry', async () => {
  let release!: (v: unknown) => void
  const page = await mountAssistant(() => new Promise((r) => { release = r }), { hasContent: false })
  await write(page, LONG)
  await page.click('c-assistant-go')
  assert.ok(page.text.includes('Đang làm'))
  await page.click('c-assistant-stop')
  assert.ok(page.text.includes('Đã dừng'))
  assert.ok(page.el('c-assistant-retry'))
  release(ok(1))
})

test('AssistantNotes lists the step-free texts and Đã đọc emits read', async () => {
  let read = 0
  const page = await mountSfc('features/canvas/components/AssistantNotes.vue', { spec: null, notes: [{ node: null, code: 'source_repeated', params: { label: 'x' } }], onRead: () => { read++ } })
  for (const text of ['Trợ lý ghi chú', 'Trợ lý đã vẽ bản nháp. Hãy xem lại từng bước, chạy thử rồi mới đưa vào sử dụng.', 'ở khối Tra dữ liệu']) assert.ok(page.text.includes(text), text)
  assert.ok(!page.text.includes('Dùng AI ngoài'))
  await page.click('c-notes-read')
  assert.equal(read, 1)
})

test('CanvasAssistant and AssistantNotes surface Dùng AI ngoài when any part fell back to Claude', async () => {
  const handoffs: HandoffPayload[] = []
  let release3!: (v: unknown) => void
  const p3 = new Promise((r) => { release3 = r })
  const send = async (b: AssistantSendInput) => {
    if (b.part === 2) return { ...ok(2), aiNgoai: true }
    if (b.part === 3) return p3
    return ok(b.part)
  }
  const page = await mountAssistant(send, { hasContent: false, onHandoff: (h: HandoffPayload) => handoffs.push(h) })
  await write(page, LONG)
  await page.click('c-assistant-go')
  await page.settle()
  assert.ok(page.text.includes('Dùng AI ngoài'), 'shown next to the part that used external AI while running')
  release3(ok(3))
  await page.settle()
  assert.equal(handoffs.length, 1)
  assert.equal(handoffs[0].aiNgoai, true)

  const notesPage = await mountSfc('features/canvas/components/AssistantNotes.vue', { spec: null, notes: [], aiNgoai: true })
  assert.ok(notesPage.text.includes('Dùng AI ngoài'), 'shown on AssistantNotes even when notes list is empty')
})

function screeningGraph(criteria: string[] = []) {
  let g = newGraph({ managers: [] })
  const { id, ops } = newBlockOps(g, 'screening', { x: 300, y: 0 })
  g = applyOps(g, ops)
  if (criteria.length) g = applyOps(g, [{ op: 'setProcess', path: 'screening.criteria', value: criteria }])
  return { g, node: g.nodes.find((n) => n.id === id)! }
}
test('ScreeningForm offers the criteria only while there are none, and the button writes them', async () => {
  const { g, node } = screeningGraph()
  const lists: GraphOp[][] = []
  const page = await mountSfc('features/canvas/forms/ScreeningForm.vue', { spec: null, graph: g, node, aiCriteria: ['Giá cao', 'Thiếu ${x}'], onOps: (o: GraphOp[]) => lists.push(o) })
  assert.ok(page.text.includes('Trợ lý gợi ý các tiêu chí này. AI vẫn đang tắt.'))
  assert.ok(page.text.includes('Bật AI với 2 tiêu chí gợi ý'))
  await page.click('i-sc-accept')
  assert.equal(lists.length, 1)
  assert.deepEqual(lists[0], [{ op: 'setProcess', path: 'screening.criteria', value: ['Giá cao', 'Thiếu $ {x}'] }])
  assert.deepEqual(checkGraphShape(applyOps(g, lists[0])).findings, [])
  const had = screeningGraph(['đã có'])
  const again = await mountSfc('features/canvas/forms/ScreeningForm.vue', { spec: null, graph: had.g, node: had.node, aiCriteria: ['Giá cao'] })
  assert.ok(!again.el('i-sc-accept'))
  // an imported graph may have no screening object: the whole object is written, and the shape check accepts it
  const bare = { ...g, screening: null }
  const nullLists: GraphOp[][] = []
  const nullPage = await mountSfc('features/canvas/forms/ScreeningForm.vue', { spec: null, graph: bare, node, aiCriteria: ['Giá cao'], onOps: (o: GraphOp[]) => nullLists.push(o) })
  await nullPage.click('i-sc-accept')
  assert.equal((nullLists[0][0] as { path: string }).path, 'screening')
  assert.deepEqual(checkGraphShape(applyOps(bare, nullLists[0])).findings, [])
  const none = await mountSfc('features/canvas/forms/ScreeningForm.vue', { spec: null, graph: g, node })
  assert.ok(!none.el('i-sc-accept'))
})
