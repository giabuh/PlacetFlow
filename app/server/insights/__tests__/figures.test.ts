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

test('an approver who also sends reads the same number of refused cases on the overview and in the application', async (t) => {
  const { state, get } = await engine(t)
  state.deployed = state.deployed.filter((d) => d.id in state.xml)
  const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString()
  const refused = (id: string, initiator: string, approvers: string) => ({ id, def: KEY + ':1:a', at: ago(3), end: ago(2), endId: 'end-rejected', vars: { initiator, title: id, approvers } })
  // Two they refused, one of their own that somebody else refused, one they took back, and one that is no business of theirs.
  state.cases = [refused('x1', 'an', ',sep.cu,'), refused('x2', 'binh', ',sep.cu,'), refused('x3', 'sep.cu', ',sep,'), { ...refused('x4', 'sep.cu', ''), endId: undefined, deleteReason: 'rut-lai' }, refused('x5', 'an', ',sep,')]
  const row = (await get<OverviewResponse>('sep.cu', '/../overview')).body.table!.find((r) => r.key === KEY)!
  const list = (await get<RecordPage>('sep.cu', `/${KEY}/records?stage=rejected`)).body
  assert.deepEqual([row.rejected, list.total], [3, 3])
})
