// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import test from 'node:test'
import { requestHistory } from '../history.ts'
import type { GwOptions } from '../../infra/platform.ts'

const a = { id: 'a', processDefinitionId: 'p', endTime: null, variables: [{ name: 'initiator', value: 'alice' }] }
const b = { ...a, id: 'b', variables: [{ name: 'initiator', value: 'bob' }] }

test('request history matches the exact requested set by ID regardless of response order', async () => {
  const gateway = async <T>(token: string, path: string, options?: GwOptions) => {
    assert.equal(token, 'service')
    assert.equal(path, '/workflow/query/historic-process-instances')
    assert.deepEqual(options, { method: 'POST', body: { processInstanceIds: ['a', 'b'], size: 2, includeProcessVariables: true } })
    return { total: 2, data: [b, a] } as T
  }
  const batch = await requestHistory(gateway, 'service', ['a', 'b'])
  assert.equal(batch?.get('b'), b)
  assert.equal(batch?.get('a'), a)
})

test('skip empty or single requests and discard unreliable batches in full', async () => {
  let calls = 0
  const offline = async () => { calls++; throw Error('unavailable') }
  for (const ids of [[], ['a'], ['a', 'b']]) assert.equal(await requestHistory(offline, 's', ids), undefined)
  assert.equal(calls, 1)
  for (const data of [[a], [a, a], [a, { ...b, id: 'extra' }], [a, { ...b, variables: null }],
    [a, { ...b, variables: [...a.variables, ...b.variables] }], [a, { ...b, variables: [{ name: 'initiator' }] }]]) {
    const gateway = async <T>() => ({ data, total: 2 }) as T
    assert.equal(await requestHistory(gateway, 's', ['a', 'b']), undefined)
  }
})
