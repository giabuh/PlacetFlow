// SPDX-License-Identifier: Apache-2.0
import type { PluginRow } from './types.ts'

// Last successful acquire, scoped to this BFF instance and installation revision.
// A manifest or enablement change invalidates an old poll even at the same version.
const instances = new WeakMap<object,Map<string,{version:string;updated?:string;at:number;exact:boolean}>>()
export function observed(instance:object,row:PluginRow,reported:unknown,now=Date.now()) {
  let polls = instances.get(instance)
  if (!polls) instances.set(instance,polls=new Map())
  polls.set(row.id,{version:row.version,updated:row.updated_at,at:now,exact:reported===row.version})
}
export function readiness(instance:object,row:PluginRow,now=Date.now()) {
  const poll = instances.get(instance)?.get(row.id)
  if (!row.enabled || row.removed_at || !poll || poll.version !== row.version || poll.updated !== row.updated_at ||
      now < poll.at || now-poll.at > 90_000) return 'offline'
  return poll.exact ? 'ready' : 'unverified'
}
