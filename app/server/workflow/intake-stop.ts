// SPDX-License-Identifier: Apache-2.0
// Stops a process from taking new cases, and lets it take them again (D51). The engine itself holds the state: a suspended definition
// starts nothing, whoever asks and whatever asks for it, while the cases already open run on.
import type { FlowableProcessDefinition, GwCall } from './types.ts'

const enc = encodeURIComponent
const repository = '/workflow/repository/process-definitions'

async function set(gw: GwCall, svc: string, id: string, open: boolean): Promise<void> {
  const at = `${repository}/${enc(id)}`
  const done = async () => (await gw(svc, at) as FlowableProcessDefinition).suspended === !open
  if (await done()) return
  // The answer may be lost, or somebody else pressed first: what the engine now says counts.
  // Only new cases: includeProcessInstances would freeze the open ones.
  await gw(svc, at, { method: 'PUT', body: { action: open ? 'activate' : 'suspend', includeProcessInstances: false } }).catch(async (e) => { if (!await done().catch(() => false)) throw e })
}
export const openAgain = (gw: GwCall, svc: string, id: string): Promise<void> => set(gw, svc, id, true)
export const stopTaking = (gw: GwCall, svc: string, id: string): Promise<void> => set(gw, svc, id, false)

// Every version of an ordinary process: an older one that is left open could still be started by its id. The newest is the first to
// stop and the last to open, so a run cut short never leaves the process looking open while it is not, and doing it again finishes it.
export async function setVersions(gw: GwCall, svc: string, key: string, open: boolean): Promise<void> {
  const { data } = await gw(svc, `${repository}?key=${enc(key)}&suspended=${open}&sort=version&order=desc&size=1000`) as { data: FlowableProcessDefinition[] }
  for (const d of open ? [...data].reverse() : data) await set(gw, svc, d.id, open)
}
