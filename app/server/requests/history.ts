// SPDX-License-Identifier: Apache-2.0
import type { gw } from '../infra/platform.ts'
import type { FlowableHistoricInstance } from './types.ts'

// Use the batch only if the engine accounted for every requested instance exactly once.
// Older engines may ignore the ID filter or omit variables. Fall back to the original reads.
export async function requestHistory(gateway: typeof gw, service: string, ids: string[]) {
  if (ids.length < 2) return
  const pending = new Set(ids)
  const result = new Map<string, FlowableHistoricInstance>()
  const page = await gateway<{ data: FlowableHistoricInstance[], total: number }>(
    service, '/workflow/query/historic-process-instances', {
      method: 'POST', body: { processInstanceIds: ids, includeProcessVariables: true, size: ids.length },
    }).catch(() => null)
  if (!Array.isArray(page?.data) || page.total !== ids.length || page.data.length !== ids.length) return
  for (const h of page.data) {
    if (!h?.id || !pending.delete(h.id) || !h.processDefinitionId || !Object.hasOwn(h, 'endTime')) return
    if (!Array.isArray(h.variables) || !h.variables.some(v => v?.name === 'initiator')) return
    const names = new Set<string>()
    for (const v of h.variables) {
      if (!v?.name || names.has(v.name) || !Object.hasOwn(v, 'value')) return
      names.add(v.name)
    }
    result.set(h.id, h)
  }
  if (!pending.size) return result
}
