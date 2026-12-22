// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkManifest } from '../app/server/plugins/manifest.ts'
import { checkCompletion } from '../app/server/plugins/broker.ts'
import { resolveOperation } from '../app/server/plugins/operations.ts'
import type * as core from '../app/server/plugins/types.ts'
import type * as sdk from './sdk/contract.mts'
import plugin from './sdk/plugin.json' with { type:'json' }

type Same<A,B> = [A,B] extends [B,A] ? true : false
const parity: [Same<sdk.PluginAcquireResponse,core.PluginAcquireResponse>,Same<sdk.PluginCompletion,core.PluginCompletion>] = [true,true]
test('portable SDK types, operation pins and examples match the installed broker contract', () => {
  assert.ok(parity.every(Boolean))
  const {manifest,problems} = checkManifest(plugin)
  assert.deepEqual(problems,[])
  assert.ok(manifest)
  for (const action of plugin.operations) {
    const op = resolveOperation(manifest,{operation:action.id,version:plugin.version})
    assert.ok(op)
    assert.equal(checkCompletion(op,action.tryResult).ok,true)
    assert.equal(checkCompletion(op,{...action.tryResult,port:'unknown'}).ok,false)
    assert.equal(checkCompletion(op,{...action.tryResult,writes:{...action.tryResult.writes,extra:1}}).ok,false)
  }
})
