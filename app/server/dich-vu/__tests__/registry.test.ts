// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRegistry, moCua } from '../registry.ts'

const CK = { ma: 'ho-tich', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }
const xml = (objects: string) => `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">${objects}</process></definitions>`
const obj = (id: string, text: string) => `<dataObject id="${id}" name="${id}"><extensionElements><flowable:value>${text.replaceAll('"', '&quot;')}</flowable:value></extensionElements></dataObject>`

function fake() {
  const calls: string[] = []
  const defs = [{ id: 'ho-tich:1:a', key: 'ho-tich', name: 'Hộ tịch' }, { id: 'nghi-phep:3:b', key: 'nghi-phep', name: 'Nghỉ phép' }]
  const gw = async (_t: string | null, path: string, opts: { raw?: boolean } = {}) => {
    calls.push(path)
    if (path.startsWith('/workflow/repository/process-definitions?')) return { data: defs }
    if (opts.raw && path.includes('ho-tich')) return xml(obj('congKhai', JSON.stringify(CK)))
    if (opts.raw) return xml('')
    throw new Error(`unexpected ${path}`)
  }
  return { gw, calls, defs }
}

test('the registry lists public processes only, finds one by its code, and caches', async () => {
  let t = 0
  const f = fake()
  const r = createRegistry({ gw: f.gw as never, bffToken: async () => 'svc', now: () => t, ttlMs: 30_000 })
  assert.deepEqual((await r.list()).map((d) => [d.ma, d.key, d.ten, d.definitionId]), [['ho-tich', 'ho-tich', 'Hộ tịch', 'ho-tich:1:a']])
  assert.equal((await r.byMa('ho-tich'))?.cfg.tienTo, 'A')
  assert.equal(await r.byMa('khong-co'), null)
  const after = f.calls.length
  await r.list(); await r.byMa('ho-tich')
  assert.equal(f.calls.length, after, 'within the lifetime nothing is fetched again')
  t = 30_001
  await r.list()
  assert.equal(f.calls.filter((p) => p.startsWith('/workflow/repository/process-definitions?')).length, 2, 'the list is refreshed')
  assert.equal(f.calls.filter((p) => p.includes('resourcedata')).length, 2, 'a definition is read once: its XML never changes')
  r.reset(); await r.list()
  assert.equal(f.calls.filter((p) => p.startsWith('/workflow/repository/process-definitions?')).length, 3)
})

test('a definition whose config read fails is left out of the load, not the whole list, and is read again next time', async () => {
  const f = fake()
  let broken = true
  const gw = async (t: string | null, path: string, opts: { raw?: boolean } = {}) => {
    if (broken && opts.raw && path.includes('nghi-phep')) throw new Error('flowable down')
    return f.gw(t, path, opts)
  }
  const r = createRegistry({ gw: gw as never, bffToken: async () => 'svc' })
  assert.deepEqual((await r.list()).map((d) => d.ma), ['ho-tich'])
  broken = false; r.reset()
  assert.deepEqual((await r.list()).map((d) => d.ma), ['ho-tich'], 'recovered: nghi-phep is not public, so still one')
  assert.equal(f.calls.filter((p) => p.includes('nghi-phep') && p.includes('resourcedata')).length, 1, 'the failed read was not remembered')
})

test('opening hours are Vietnam time, closing time excluded', () => {
  const at = (hhmm: string) => Date.parse(`2026-12-07T${hhmm}:00+07:00`)
  assert.equal(moCua(CK, at('07:29')), false)
  assert.equal(moCua(CK, at('07:30')), true)
  assert.equal(moCua(CK, at('16:59')), true)
  assert.equal(moCua(CK, at('17:00')), false)
})
