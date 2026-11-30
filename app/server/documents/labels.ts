// SPDX-License-Identifier: Apache-2.0
// What a document is called. Users read the list through RLS (holders: their own, issuing groups: what they issued);
// writes go through the ledger RPCs.
import { processName } from '../workflow/forms.ts'
import { docTypeNames } from '../requests/screening.ts'
import type { FlowablePage, FlowableProcessDefinition, GwCall } from '../workflow/types.ts'
import type { DocLabelsMap } from './types.ts'

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const enc = encodeURIComponent

export const labelOf = (labels: DocLabelsMap, doc: { process_key: string; doc_type: string }): string => labels[doc.process_key]?.types[doc.doc_type] ?? labels[doc.process_key]?.name ?? doc.doc_type

export function documentLabels(ctx: { gw: GwCall }) {
  // Label per document: the enum label of its process's docType field, else the process name.
  async function docLabels(svc: string, keys: readonly string[]): Promise<DocLabelsMap> {
    return Object.fromEntries(await Promise.all([...new Set(keys)].map(async (key) => {
      const def = (await ctx.gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`) as FlowablePage<FlowableProcessDefinition>).data[0]
      return [key, def ? { name: processName(def), types: await docTypeNames(svc, def.id) as Record<string, string> } : { name: key, types: {} }]
    })))
  }
  return { docLabels }
}
