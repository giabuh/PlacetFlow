// SPDX-License-Identifier: Apache-2.0
// Semantic search of requests (spec 9, D2): turns the text of each open request into a vector with an embedding model on the
// organization's own Ollama, so the text never leaves the server, and stores it next to the text in the graph database. The
// prefix strings below are the ones documented for EmbeddingGemma (opt-in; bge-m3, the default, needs none); other models get the text as it is. With no EMBED_MODEL
// the texts are still stored (for keyword search) and only the vectors are left out.
import { foldName } from './concepts.ts'
import { reaching } from '../ai/reach.ts'
import type { EmbedKind, Embedder, EmbedderOptions, GwClient, IndexRequestsResult, LogFnLike, LogLike } from './types.ts'

const PREFIX: Record<string, { doc: (t: string) => string; query: (t: string) => string }> = {
  embeddinggemma: { doc: (t) => `title: none | text: ${t}`, query: (t) => `task: search result | query: ${t}` },
}

export function foldText(text: unknown): string {
  return foldName(text).join(' ')
}

export function createEmbedder({ url = process.env.EMBED_URL || 'http://ollama:11434', model = process.env.EMBED_MODEL ?? '',
  fetch = globalThis.fetch, timeoutMs = 20_000, log }: EmbedderOptions = {}): Embedder {
  const enabled = model !== ''
  const base = url.replace(/\/+$/, '')
  const prefix = PREFIX[model.split(':')[0]] ?? { doc: (t: string) => t, query: (t: string) => t }

  async function embed(texts: string[], { kind = 'doc' }: { kind?: EmbedKind } = {}): Promise<number[][]> {
    if (!enabled) throw new Error('embeddings disabled')
    const input = texts.map((t) => prefix[kind](t))
    const res = await reaching(base, () => fetch(`${base}/api/embed`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input }), signal: AbortSignal.timeout(timeoutMs),
    }), fetch)
    if (res.status !== 200) throw new Error(`embedding service answered ${res.status}`)
    const { embeddings } = await res.json() as { embeddings?: unknown }
    if (!Array.isArray(embeddings) || embeddings.length !== texts.length) throw new Error('embedding service returned the wrong number of vectors')
    for (const v of embeddings) {
      if (!Array.isArray(v) || !v.length || !v.every(Number.isFinite)) throw new Error('embedding service returned an invalid vector')
    }
    log?.debug?.({ model, count: texts.length }, 'embedded')
    return embeddings as number[][]
  }

  return { model, enabled, embed }
}

type IndexSourceRow = {
  key: string
  noi_dung: string
  bam: string
  bam_luu?: string | null
  model?: string | null
}

type IndexSaveItem = {
  key: string
  noi_dung: string
  tu_khoa: string
  bam: string
  model?: string
  vec?: number[]
}

// Stores the text of every open request, and its vector when the embedder is on; only what changed since the last run.
// A failing embedder costs the vectors, never the texts (keyword search still works); the next sync retries them.
export async function indexRequests({ gw, svc, embedder, log, batch = 32 }: {
  gw: GwClient
  svc: string
  embedder: Embedder
  log: LogLike & { warn: LogFnLike }
  batch?: number
}): Promise<IndexRequestsResult> {
  const rows = await gw(svc, '/data/rpc/ekg_van_ban_nguon', { method: 'POST', body: { p: {} } }) as IndexSourceRow[]
  const todo = rows.filter((r) => r.bam !== r.bam_luu || (embedder.enabled && r.model !== embedder.model))
  const out: IndexRequestsResult = { saved: 0, embedded: 0, failed: 0 }
  let broken = !embedder.enabled
  const save = async (items: IndexSaveItem[]): Promise<boolean> => {
    try {
      await gw(svc, '/data/rpc/ekg_van_ban_luu', { method: 'POST', body: { p: { items } } })
      out.saved += items.length
      return true
    } catch (err) {
      log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'ekg index not saved')
      return false
    }
  }
  if (!todo.length) await save([])
  for (let i = 0; i < todo.length; i += batch) {
    // With the embedder known broken, only a changed text is worth saving: the rest would be re-saved without a vector, every sync.
    const part = todo.slice(i, i + batch).filter((r) => !(broken && embedder.enabled) || r.bam !== r.bam_luu)
    if (!part.length) continue
    const items: IndexSaveItem[] = part.map((r) => ({ key: r.key, noi_dung: r.noi_dung, tu_khoa: foldText(r.noi_dung), bam: r.bam }))
    if (!broken) {
      try {
        const vecs = await embedder.embed(part.map((r) => r.noi_dung), { kind: 'doc' })
        items.forEach((it, j) => { it.model = embedder.model; it.vec = vecs[j] })
        out.embedded += items.length
      } catch (err) {
        broken = true
        log.warn({ err }, 'ekg embedding failed')
      }
    }
    if (broken && embedder.enabled) out.failed += items.length
    await save(items)
  }
  return out
}
