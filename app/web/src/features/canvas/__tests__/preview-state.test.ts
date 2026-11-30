// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPreview } from '../model/preview-state.ts'

type TestWire = { name: string; id?: string }
type TestAnswer = { spec: TestWire; of?: string; from?: string }
type PendingAsk = { wire: TestWire; resolve: (a: TestAnswer) => void; reject: (e: Error) => void }

// A form whose every question is answered by hand, in whatever order a test wants.
function harness() {
  const form: { current: TestWire; applied: TestAnswer[]; failed: number; alive: boolean; asks: PendingAsk[] } = { current: { name: 'a' }, applied: [], failed: 0, alive: true, asks: [] }
  const preview = createPreview<TestWire, TestAnswer>({
    wireOf: () => form.current,
    ask: (wire) => new Promise((resolve, reject) => form.asks.push({ wire, resolve, reject })),
    onAnswer: (answer) => {
      form.applied.push(answer)
      form.current = answer.spec
    },
    onFail: () => { form.failed++ },
    alive: () => form.alive,
  })
  return { form, preview }
}
const tick = () => new Promise((r) => setImmediate(r))
const answerOf = (wire: TestWire): TestAnswer => ({ spec: { ...wire, id: 'muc1' }, of: wire.name })

test('an older answer arriving after a newer one changes nothing', async () => {
  const { form, preview } = harness()
  const older = preview()
  form.current = { name: 'b' }
  const newer = preview()
  form.asks[1].resolve(answerOf(form.asks[1].wire))
  await newer
  form.asks[0].resolve(answerOf(form.asks[0].wire))
  await older
  assert.deepEqual(form.applied.map((a) => a.of), ['b'])
  assert.deepEqual(form.current, { name: 'b', id: 'muc1' })
})

test('an older question failing says nothing about the newer one, and whoever waits on it waits for the newer answer', async () => {
  const { form, preview } = harness()
  let olderDone = false
  const older = preview().then(() => { olderDone = true })
  form.current = { name: 'b' }
  const newer = preview()
  form.asks[0].reject(new Error('mất mạng'))
  await tick()
  assert.equal(form.failed, 0)
  assert.equal(olderDone, false)
  form.asks[1].resolve(answerOf(form.asks[1].wire))
  await Promise.all([older, newer])
  assert.deepEqual(form.applied.map((a) => a.of), ['b'])
})

test('what was typed while waiting is never overwritten: nothing of the old answer applies and the new text is asked', async () => {
  const { form, preview } = harness()
  const asked = preview()
  form.current = { name: 'gõ thêm' }
  form.asks[0].resolve(answerOf(form.asks[0].wire))
  await tick()
  assert.deepEqual(form.applied, [])
  assert.deepEqual(form.current, { name: 'gõ thêm' })
  assert.equal(form.asks.length, 2)
  form.asks[1].resolve(answerOf(form.asks[1].wire))
  await asked
  assert.deepEqual((form.applied as TestAnswer[]).map((a) => a.of), ['gõ thêm'])
})

test('asking the same thing again sends nothing and waits for the answer already on its way', async () => {
  const { form, preview } = harness()
  preview()
  let waited = false
  const again = preview().then(() => { waited = true })
  await tick()
  assert.equal(form.asks.length, 1)
  assert.equal(waited, false, 'returned before the answer')
  form.asks[0].resolve(answerOf(form.asks[0].wire))
  await again
  assert.deepEqual(form.applied.map((a) => a.of), ['a'])
})

test('once answered, the normalized spec is not asked again', async () => {
  const { form, preview } = harness()
  const first = preview()
  form.asks[0].resolve(answerOf(form.asks[0].wire))
  await first
  await preview()
  assert.equal(form.asks.length, 1)
})

test('a failure is reported and the same question may be asked again', async () => {
  const { form, preview } = harness()
  const first = preview()
  form.asks[0].reject(new Error('mất mạng'))
  await first
  assert.equal(form.failed, 1)
  const second = preview()
  assert.equal(form.asks.length, 2)
  form.asks[1].resolve(answerOf(form.asks[1].wire))
  await second
  assert.deepEqual(form.applied.map((a) => a.of), ['a'])
})

test('nothing to ask without a spec, and nothing happens after the screen has gone', async () => {
  const none = createPreview({ wireOf: () => null, ask: () => assert.fail('asked'), onAnswer: () => assert.fail('applied'), onFail: () => assert.fail('failed') })
  await none()
  const { form, preview } = harness()
  const ok = preview()
  form.alive = false
  form.asks[0].resolve(answerOf(form.asks[0].wire))
  await ok
  const { form: other, preview: failing } = harness()
  const bad = failing()
  other.alive = false
  other.asks[0].reject(new Error('mất mạng'))
  await bad
  assert.deepEqual([form.applied, other.failed], [[], 0])
})

test('forget: after the form is replaced wholesale an answer already on its way is dropped, and the same text is asked again', async () => {
  const { form, preview } = harness()
  const old = preview()
  preview.forget()
  form.current = { name: 'a' }
  const fresh = preview()
  assert.equal(form.asks.length, 2, 'the same wire is asked again, not taken as answered')
  form.asks[0].resolve({ spec: { name: 'a' }, from: 'old' })
  form.asks[1].resolve({ spec: { name: 'a' }, from: 'new' })
  await Promise.all([old, fresh])
  assert.deepEqual(form.applied.map((a) => a.from), ['new'])
})
