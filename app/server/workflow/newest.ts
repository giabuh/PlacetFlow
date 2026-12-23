// SPDX-License-Identifier: Apache-2.0
import type { FlowableProcessDefinition, GwCall } from './types.ts'

// Large enough that one call does: a public service and a webhook ask for this list again and again.
const FIRST = 1000

// The newest definition of every process, by name. open: without those whose newest version is suspended.
// All in one answer, not in pages: names can be equal, and the engine gives equal rows in any order, so pages could skip one.
export async function newestDefinitions<D = FlowableProcessDefinition>(gw: GwCall, svc: string, { open = false } = {}): Promise<D[]> {
  const read = (size: number) => gw(svc, `/workflow/repository/process-definitions?latest=true${open ? '&suspended=false' : ''}&size=${size}&sort=name`) as Promise<{ data: D[]; total?: number }>
  const { data, total = 0 } = await read(FIRST)
  // Room for what is deployed meanwhile.
  return total > FIRST ? (await read(total + FIRST)).data : data
}
