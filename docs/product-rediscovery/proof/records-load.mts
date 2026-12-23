// SPDX-License-Identifier: Apache-2.0
// How the lists and figures of an application grow with its cases. Synthetic: the engine is the in-memory one of the tests, and every call to
// it waits DELAY ms (20 by default). It counts calls and the size of the answer exactly; the time says nothing about how long a real engine needs per case.
// node docs/product-rediscovery/proof/records-load.mts
import type { TestContext } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { checking, engine, KEY, SECRETS, type FakeCase, type Person } from '../../../app/server/workspaces/__tests__/engine.ts'

const DELAY = Number(process.env.DELAY ?? 20)
const closers: (() => Promise<unknown>)[] = []
const { state, get } = await engine({ after: (f: () => Promise<unknown>) => { closers.push(f) } } as unknown as TestContext, { first: async () => { await wait(DELAY) } })
// Half are open at the first step, half are done. One sender in four; one person completed the first step of every finished case.
const caseOf = (i: number): FakeCase => {
  const at = new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString(), open = i % 2 === 0
  return { id: 'case-' + i, def: KEY + ':1:a', at, vars: { ...SECRETS, initiator: i % 4 === 0 ? 'an' : 'binh', title: 'Đề nghị số ' + i, item: 'Thiết bị ' + (i % 40), price: 100 + (i % 900), idCard: '***' + i, kind: 'm',
    ...(!open && { check_by: 'kho.cu', counted: i % 9 }) },
    ...(open ? { task: checking } : { end: at, endId: 'end-approved', done: [{ step: 'check', name: 'Kiểm kho', at, by: 'kho.cu' }] }) }
}
const people: [string, Person][] = [['manager', 'quan.ly'], ['sender', 'an'], ['holds open tasks', 'kho.moi'], ['past handler', 'kho.cu']]
const paths: [string, string][] = [['records, 50 rows', '/records'], ['records, 2000 rows', '/records?limit=2000'], ['measure by stage', '/measure?by=stage']]
console.log(`Synthetic engine, ${DELAY} ms per call. Median of 5.`)
console.log('| Cases | Viewer | Request | Seen | Calls | Time, ms | Answer, KB | Truncated |\n|---:|---|---|---:|---:|---:|---:|---|')
for (const size of [100, 1000, 2000, 2500]) {
  // Newest first, as the query asks: the fake engine keeps the order it is given.
  state.cases = Array.from({ length: size }, (_, i) => caseOf(size - 1 - i))
  for (const [viewer, person] of people) for (const [name, path] of paths) {
    await get(person, '/' + KEY + path)
    const times: number[] = []
    let calls = 0, answer = { text: '', body: {} as { total?: number; count?: number; truncated: boolean }, status: 0 }
    for (let i = 0; i < 5; i++) {
      state.calls.length = 0
      const start = performance.now()
      answer = await get(person, '/' + KEY + path)
      times.push(performance.now() - start)
      calls = state.calls.length
      if (answer.status !== 200) throw new Error(answer.text)
    }
    const kb = (n: number) => Math.round(n / 102.4) / 10
    console.log(`| ${size} | ${viewer} | ${name} | ${answer.body.total ?? answer.body.count} | ${calls} | ${Math.round(times.sort((a, b) => a - b)[2])} | ${kb(Buffer.byteLength(answer.text))} | ${answer.body.truncated ? 'yes' : 'no'} |`)
  }
}
// The last size is over the limit. A search runs on the cases that were read, so it cannot find one that was cut.
for (const i of [state.cases.length - 1, 0]) {
  const { body } = await get<{ total: number; truncated: boolean }>('quan.ly', '/' + KEY + '/records?q=' + encodeURIComponent('Đề nghị số ' + i))
  console.log(`Manager searches the ${i ? 'newest' : 'oldest'} of ${state.cases.length} cases by title: ${body.total} found, truncated ${body.truncated}`)
}
for (const close of closers) await close()
