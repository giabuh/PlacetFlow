// SPDX-License-Identifier: Apache-2.0
// What the sentences of a process are written with on the server: the organization's groups, data sources and words.
import { loadConfig } from '../org/config.ts'
import { wordsFrom } from '../org/terms.ts'
import { loadSources } from '../sources/lookup.ts'
import type { SentenceCtx } from './sentences.ts'
import type { CanvasRole } from './types.ts'
import type { GwCall } from '../workflow/types.ts'

type Log = Parameters<typeof loadConfig>[2]
// null when they cannot be read: a sentence with codes in it helps nobody.
export async function sentenceWords(gw: GwCall, svc: string, log: { warn: (o: object, m: string) => void }): Promise<SentenceCtx | null> {
  try {
    const [roles, sources, { terms }] = await Promise.all([gw(svc, '/data/vai_tro?select=ma,ten') as Promise<CanvasRole[]>, loadSources(gw as Parameters<typeof loadSources>[0], svc),
      loadConfig(gw as Parameters<typeof loadConfig>[0], svc, log as unknown as Log)])
    return { roles, sources: sources as SentenceCtx['sources'], words: wordsFrom(terms) }
  } catch (err) {
    log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'words for the process list unavailable')
    return null
  }
}
