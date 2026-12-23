// SPDX-License-Identifier: Apache-2.0
// A date field in the records of an application: stored and sorted as YYYY-MM-DD, found and grouped as people read it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine, KEY, V2, xmlOf } from './engine.ts'

test('records keep the ISO day, the search takes it as shown, and a group carries the shown name', async (t) => {
  const { app, state } = await engine(t)
  const day = '<flowable:formProperty id="due" name="Cần trước ngày" type="string"/>'
  state.xml[KEY + ':2:b'] = xmlOf({ ...V2, start: [...V2.start, day], rules: { check: { read: ['title', 'due'], write: ['counted'] } },
    extra: '<dataObject id="dateFields"><extensionElements><flowable:value>["due"]</flowable:value></extensionElements></dataObject>' })
  state.cases.find((c) => c.id === 'c4')!.vars.due = '2026-12-23'
  state.as = 'binh'
  const get = async (url: string) => { const r = await app.inject({ url: '/api/workspaces/' + KEY + url, headers: { authorization: 'Bearer x' } }); assert.equal(r.statusCode, 200, r.body); return r.json() }
  const detail = await get('')
  assert.equal(detail.fields?.find((f: { id: string }) => f.id === 'due')?.type ?? JSON.stringify(detail).match(/"id":"due"[^}]*"type":"(\w+)"/)?.[1], 'date')
  for (const q of ['23/12/2026', '2026-12-23']) {
    const found = await get('/records?q=' + encodeURIComponent(q))
    assert.deepEqual(found.rows.map((r: { values: { due: string } }) => r.values.due), ['2026-12-23'], q)
  }
  const { groups } = await get('/measure?by=field&field=due')
  assert.ok(groups.some((g: { key: string; name: string }) => g.key === '2026-12-23' && g.name === '23/12/2026'), JSON.stringify(groups))
})
