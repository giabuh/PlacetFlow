// SPDX-License-Identifier: Apache-2.0
// The embedder talks to Ollama's /api/embed and refuses anything malformed; the indexer stores only what changed, embeds in
// batches, and degrades to texts without vectors when the model fails.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GwOptions } from '../../infra/platform.ts'
import { createEmbedder, foldText, indexRequests } from '../embed.ts'
import type { EmbedFetch, EmbedderOptions } from '../types.ts'

const ok = (embeddings: unknown) => ({ status: 200, json: async () => ({ embeddings }) })

test('disabled without a model; embed refuses', async () => {
  const e = createEmbedder({ model: '' })
  assert.equal(e.enabled, false)
  await assert.rejects(e.embed(['a']), /embeddings disabled/)
})

test('posts the prefixed inputs to /api/embed and returns the vectors', async () => {
  const calls: Array<[string, { model: string; input: string[] }]> = []
  const fetch: EmbedFetch = async (url, opts) => { calls.push([url, JSON.parse(opts!.body as string)]); return ok([[1], [2]]) }
  const e = createEmbedder({ model: 'embeddinggemma', url: 'http://x:1', fetch })
  assert.deepEqual(await e.embed(['a', 'b']), [[1], [2]])
  assert.deepEqual(calls[0], ['http://x:1/api/embed', { model: 'embeddinggemma', input: ['title: none | text: a', 'title: none | text: b'] }])
  await e.embed(['a', 'b'], { kind: 'query' })
  assert.equal(calls[1][1].input[0], 'task: search result | query: a')
  const other = createEmbedder({ model: 'bge-m3:latest', url: 'http://x:1', fetch })
  await other.embed(['a', 'b'])
  assert.deepEqual(calls[2][1].input, ['a', 'b'])
})

test('rejects bad answers and timeouts', async () => {
  const mk = (fetch: EmbedFetch, extra?: Partial<EmbedderOptions>) => createEmbedder({ model: 'm', fetch, ...extra })
  await assert.rejects(mk(async () => ({ status: 500, json: async () => ({}) })).embed(['a']), /500/)
  await assert.rejects(mk(async () => ok([[1]])).embed(['a', 'b']), /wrong number/)
  await assert.rejects(mk(async () => ok([[Infinity]])).embed(['a']), /invalid vector/)
  await assert.rejects(mk(async () => ok([[null]])).embed(['a']), /invalid vector/)
  // AbortSignal.timeout does not hold the event loop open (Node 22 then cancels the test); a real fetch holds its socket
  const hang = (_u: string, { signal }: { signal?: AbortSignal | null }) => new Promise<never>((_r, rej) => {
    const keep = setTimeout(() => {}, 5000)
    signal!.addEventListener('abort', () => { clearTimeout(keep); rej(signal!.reason) })
  })
  await assert.rejects(mk(hang as EmbedFetch, { timeoutMs: 20 }).embed(['a']))
})

test('foldText drops diacritics and legal forms', () => {
  assert.equal(foldText('Công ty TNHH In Ấn Đại Phát'), 'in an dai phat')
})

function harness({ enabled = true, fail = [], refuse = [], stored = 3, textsStored = false }: { enabled?: boolean; fail?: number[]; refuse?: number[]; stored?: number; textsStored?: boolean } = {}) {
  const rows = Array.from({ length: 70 }, (_, i) => ({ key: `Request:${i}`, noi_dung: `Văn bản ${i}`, bam: `h${i}`,
    bam_luu: i < stored || textsStored ? `h${i}` : null, model: i < stored ? 'embeddinggemma' : null }))
  const saves: Array<Array<Record<string, unknown>>> = []
  const seen: number[] = []
  const gw = async (_t: string, path: string, opts?: GwOptions) => {
    if (path === '/data/rpc/ekg_van_ban_nguon') return rows
    saves.push((opts!.body as { p: { items: Array<Record<string, unknown>> } }).p.items)
    if (refuse.includes(saves.length)) throw Object.assign(new Error('no'), { detail: 'refused' })
    return { saved: 1, removed: 0 }
  }
  const embedder = { enabled, model: 'embeddinggemma', embed: async (texts: string[]) => {
    seen.push(texts.length)
    if (fail.includes(seen.length)) throw new Error('down')
    return texts.map(() => [0.1])
  } }
  const warns: Array<string | undefined> = []
  return { run: () => indexRequests({ gw, svc: 's', embedder, log: { warn: (_o: unknown, m?: string) => warns.push(m) } }), saves, seen, warns }
}

test('indexRequests embeds only the changed rows in batches of 32', async () => {
  const h = harness()
  assert.deepEqual(await h.run(), { saved: 67, embedded: 67, failed: 0 })
  assert.deepEqual(h.seen, [32, 32, 3])
  assert.deepEqual(h.saves.map((s) => s.length), [32, 32, 3])
  assert.deepEqual(h.saves[0][0], { key: 'Request:3', noi_dung: 'Văn bản 3', tu_khoa: 'van ban 3', bam: 'h3', model: 'embeddinggemma', vec: [0.1] })
})

test('disabled: texts only, and an empty call still goes out when nothing changed', async () => {
  const h = harness({ enabled: false })
  assert.deepEqual(await h.run(), { saved: 67, embedded: 0, failed: 0 })
  assert.equal('vec' in h.saves[0][0] || 'model' in h.saves[0][0], false)
  const none = harness({ enabled: false, stored: 70 })
  assert.deepEqual(await none.run(), { saved: 0, embedded: 0, failed: 0 })
  assert.deepEqual(none.saves, [[]])
})

test('a failing batch and the later ones are saved without vectors', async () => {
  const h = harness({ fail: [2] })
  assert.deepEqual(await h.run(), { saved: 67, embedded: 32, failed: 35 })
  assert.equal(h.warns.length, 1)
  assert.ok(h.saves[1].every((i) => !('vec' in i) && !('model' in i)))
  assert.ok(h.saves[2].every((i) => !('vec' in i)))
})

test('a refused save is logged and the rest still runs', async () => {
  const h = harness({ refuse: [1] })
  assert.deepEqual(await h.run(), { saved: 35, embedded: 67, failed: 0 })
  assert.equal(h.saves.length, 3)
  assert.equal(h.warns.length, 1)
})

test('a broken embedder: texts already stored are not re-saved, and a changed one still is', async () => {
  const h = harness({ fail: [1], textsStored: true })
  assert.deepEqual(await h.run(), { saved: 32, embedded: 0, failed: 32 }, 'only the batch that met the failure')
  assert.deepEqual(h.saves.map((s) => s.length), [32])
})
