// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { convertOldDraft, oldDraftOf, oldWire, type ConvertOldDraftAnswer } from '../model/old-draft.ts'
import { draftKey } from '../model/session.ts'
import { goiYKey } from '../model/assistant.ts'
import type { CanvasGraph, StorageLike } from '../model/types.ts'

type AskBody = { spec: Record<string, unknown>; notes: unknown[]; aiCriteria: string[] }
const emptySpec = () => ({ specVersion: 1, name: '', description: '', department: '', managers: [], starterGroups: [], fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } })

const memory = (initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>(Object.entries(initial))
  return { data, getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
}
const GRAPH = { format: 'placetflow-canvas/1', nodes: [], edges: [], notes: [], tables: [], lookups: [], process: { name: 'Đã chuyển' } } as unknown as CanvasGraph
const OLD = draftKey('an', 'k', 'thietKe')
const CANVAS = draftKey('an', 'k', 'canvas')
const spec = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ ...emptySpec(), name: 'Tên', key: 'k', ...extra })
const oldDraft = (baseVersion: number | null, extra: Record<string, unknown> = {}) => JSON.stringify({ spec: spec(), baseVersion, ...extra })
const GOIY = { notes: [{ node: 'n1', code: 'cut', params: {} }], aiCriteria: ['c1'] }
const run = (storage: StorageLike | null, ask: (body: AskBody) => Promise<ConvertOldDraftAnswer>, key: string | null = 'k') => convertOldDraft({ storage, username: 'an', key, canvasKey: draftKey('an', key, 'canvas'), ask })
const answer = (): ConvertOldDraftAnswer => ({ graph: GRAPH, notes: [{ node: null, code: 'x', params: {} }], aiCriteria: ['a'] })

test('oldWire makes text NFC and drops the key only while creating', () => {
  const decomposed = 'Cá'
  assert.equal(oldWire(spec({ name: decomposed }), 2).name, 'Cá')
  assert.equal(oldWire(spec(), 2).key, 'k')
  assert.equal('key' in oldWire(spec(), null), false)
})

test('success writes the canvas draft and its notes, then removes both old keys; editing keeps the key', async () => {
  const storage = memory({ [OLD]: oldDraft(4, { overwrites: 3 }), [goiYKey(OLD)]: JSON.stringify(GOIY) })
  const sent: AskBody[] = []
  const result = await run(storage, async (b) => { sent.push(b); return answer() })
  assert.equal(result, 'converted')
  assert.equal(sent[0].spec.key, 'k')
  assert.deepEqual(sent[0].notes, GOIY.notes)
  assert.deepEqual(sent[0].aiCriteria, GOIY.aiCriteria)
  assert.deepEqual(JSON.parse(storage.getItem(CANVAS)!), { graph: GRAPH, baseVersion: 4, overwrites: 3 })
  assert.deepEqual(JSON.parse(storage.getItem(goiYKey(CANVAS))!), { notes: answer().notes, aiCriteria: ['a'] })
  assert.equal(storage.getItem(OLD), null)
  assert.equal(storage.getItem(goiYKey(OLD)), null)
})

test('creating sends no key, and a missing goiY sends empty lists', async () => {
  const old = draftKey('an', null, 'thietKe')
  const storage = memory({ [old]: oldDraft(null) })
  const sent: AskBody[] = []
  assert.equal(await run(storage, async (b) => { sent.push(b); return answer() }, null), 'converted')
  assert.equal('key' in sent[0].spec, false)
  assert.deepEqual([sent[0].notes, sent[0].aiCriteria], [[], []])
  assert.equal(JSON.parse(storage.getItem(draftKey('an', null, 'canvas'))!).baseVersion, null)
  assert.equal(storage.getItem(old), null)
})

test('a refused or failed call keeps both old keys and writes nothing', async () => {
  for (const status of [400, undefined]) {
    const storage = memory({ [OLD]: oldDraft(4), [goiYKey(OLD)]: JSON.stringify(GOIY) })
    const result = await run(storage, async () => { throw Object.assign(new Error('Không được'), { status }) })
    assert.deepEqual(result, { failed: 'Không được' })
    assert.ok(storage.getItem(OLD))
    assert.ok(storage.getItem(goiYKey(OLD)))
    assert.equal(storage.getItem(CANVAS), null)
  }
})

test('an answer that is not a canvas graph, or a canvas draft that cannot be written, keeps the old draft', async () => {
  const bad = memory({ [OLD]: oldDraft(4) })
  assert.ok(typeof (await run(bad, async () => ({ graph: { format: 'x' } } as unknown as ConvertOldDraftAnswer)) as { failed: string }).failed === 'string')
  assert.ok(bad.getItem(OLD))
  const full = memory({ [OLD]: oldDraft(4) })
  full.setItem = (k) => { if (k === CANVAS) throw new Error('đầy') }
  assert.deepEqual(await run(full, async () => answer()), { failed: 'đầy' })
  assert.ok(full.getItem(OLD))
  const noNotes = memory({ [OLD]: oldDraft(4) })
  const set = noNotes.setItem
  noNotes.setItem = (k, v) => { if (k === goiYKey(CANVAS)) throw new Error('đầy'); set(k, v) }
  assert.deepEqual(await run(noNotes, async () => answer()), { failed: 'đầy' })
  assert.ok(noNotes.getItem(OLD))
  assert.equal(noNotes.getItem(CANVAS), null, 'the half-written canvas draft is taken back')
})

test('an existing canvas draft leaves the old draft unconverted and unasked', async () => {
  const storage = memory({ [OLD]: oldDraft(4), [CANVAS]: JSON.stringify({ graph: GRAPH, baseVersion: 1 }) })
  let asked = 0
  assert.equal(await run(storage, async () => { asked++; return answer() }), 'none')
  assert.equal(asked, 0)
  assert.ok(storage.getItem(OLD))
})

test('no old draft, or a corrupt or non-form one, is none and asks nothing', async () => {
  let asked = 0
  const ask = async () => { asked++; return answer() }
  assert.equal(await run(memory(), ask), 'none')
  const corrupt = memory({ [OLD]: '{nope' })
  assert.equal(await run(corrupt, ask), 'none')
  assert.equal(corrupt.getItem(OLD), null, 'readDraft removed it')
  const shape = memory({ [OLD]: JSON.stringify({ spec: { fields: 1 }, baseVersion: 1 }) })
  assert.equal(await run(shape, ask), 'none')
  assert.equal(await run(null, ask), 'none')
  assert.equal(asked, 0)
  assert.equal(oldDraftOf(memory({ [OLD]: oldDraft(2) }), 'an', 'k')!.draft.baseVersion, 2)
})

test('a canvas draft written by another tab while the answer was awaited is kept, and the old draft stays', async () => {
  const storage = memory({ [OLD]: oldDraft(4) })
  const other = JSON.stringify({ graph: GRAPH, baseVersion: 9 })
  assert.equal(await run(storage, async () => { storage.setItem(CANVAS, other); return answer() }), 'none')
  assert.equal(storage.getItem(CANVAS), other)
  assert.ok(storage.getItem(OLD))
  assert.equal(storage.getItem(goiYKey(CANVAS)), null)
})

test('an answer with no notes and no criteria leaves no canvas goiY key', async () => {
  const storage = memory({ [OLD]: oldDraft(4) })
  assert.equal(await run(storage, async () => ({ graph: GRAPH, notes: [], aiCriteria: [] })), 'converted')
  assert.ok(storage.getItem(CANVAS))
  assert.equal(storage.getItem(goiYKey(CANVAS)), null)
})

test('a stale canvas goiY is cleared when the converted draft has none', async () => {
  const storage = memory({ [OLD]: oldDraft(4), [goiYKey(CANVAS)]: JSON.stringify(GOIY) })
  assert.equal(await run(storage, async () => ({ graph: GRAPH, notes: [], aiCriteria: [] })), 'converted')
  assert.equal(storage.getItem(goiYKey(CANVAS)), null)
})
