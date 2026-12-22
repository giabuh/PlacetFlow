// SPDX-License-Identifier: Apache-2.0
// A figure of the operations board or the overview opens the list behind it inside the application. For someone who manages the
// application both must count the same cases.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { engine, KEY } from '../../workspaces/__tests__/engine.ts'
import type { RecordPage } from '../../workspaces/types.ts'
import type { OperationsBoardResponse, OverviewResponse } from '../types.ts'

test('every figure an administrator can open counts exactly the cases of the list it opens', async (t) => {
  const { state, get } = await engine(t)
  state.deployed = state.deployed.filter((d) => d.id in state.xml)
  // This engine does not know the filter "finished", which keeps ended cases out of both figures.
  state.cases = state.cases.filter((c) => !c.end)
  // A case an automatic step holds has no task.
  state.cases.push({ id: 'c5', def: KEY + ':2:b', at: '2026-12-05T01:00:00Z', vars: { initiator: 'binh', title: 'Loa' } })
  // The helper asks under /api/workspaces.
  const board = (await get<OperationsBoardResponse>('quan.ly', '/../operations/' + KEY)).body
  const total = async (stages: string[]) => (await get<RecordPage>('quan.ly', `/${KEY}/records?stage=${stages.join(',')}`)).body.total
  assert.deepEqual(board.columns.map((c) => [c.id, c.cases.length]), [['check', 2], ['approve', 1], ['handover', 0], ['more', 0], ['auto', 1]])
  for (const c of board.columns) assert.equal(await total([c.id]), c.cases.length, c.id)
  const overview = (await get<OverviewResponse>('quan.ly', '/../overview')).body
  const row = overview.table!.find((r) => r.key === KEY)!
  assert.equal(row.running, 4)
  assert.equal(await total(board.columns.map((c) => c.id)), row.running)
})
