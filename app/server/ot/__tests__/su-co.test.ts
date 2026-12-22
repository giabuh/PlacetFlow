// SPDX-License-Identifier: Apache-2.0
// A breach starts one request per device and metric, with the readings attached; a failed start waits before trying again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { FastifyBaseLogger } from 'fastify'
import type { GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { createSuCo, fillForm, nguong } from '../su-co.ts'
import type { Vuot } from '../su-co.ts'

const quiet = { warn() {}, error() {}, info() {} } as unknown as FastifyBaseLogger
const B: Vuot = { thietBi: 'phong-may-chu', tenThietBi: 'Phòng máy chủ', chiSo: 'nhiet-do', tenChiSo: 'Nhiệt độ', giaTri: 31.25, donVi: '°C',
  luc: '2026-12-03T02:00:00Z', toiThieu: 18, toiDa: 27, quyTrinh: 'mua-sam', nguoiDeNghi: 'qt.quytrinh',
  mau: { title: 'Sửa điều hòa {thietBi}: {chiSo} {giaTri} vượt ngưỡng {nguong}', soTien: 8500000, note: '{moTa}', attachment: '{bangChung}', mstNcc: '9900100003' } }

type Claim = { moi: boolean; id: number; pid?: string | null; kiemLuc?: string }

const APP = 'pfapp-1234567812344321'
function world({ claims, endTime = null, startFails = false, active = null }: { claims: Claim[]; endTime?: string | null; startFails?: boolean | string; active?: string | null }) {
  const calls: Array<{ path: string; method?: string; body?: unknown }> = []
  const files: Array<{ key: string; body: string; type: string; owner?: string }> = []
  const sent: Array<{ requestId?: string; sameById?: boolean } | undefined> = []
  const started: Array<{ username: string; processId: string; values: Record<string, unknown> }> = []
  let t = Date.parse('2026-12-03T02:00:30Z')
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    calls.push({ path, method: opts.method, body: opts.body })
    if (path === '/data/rpc/ot_mo_su_co') return claims.shift()
    if (path.startsWith('/data/ot_chi_so?')) return [{ luc: '2026-12-03T02:00:00Z', gia_tri: 31.25, don_vi_do: '°C' }, { luc: '2026-12-03T01:59:55Z', gia_tri: 26, don_vi_do: '°C' }]
    if (path.startsWith('/workflow/repository/process-definitions?key=mua-sam')) return { data: [{ id: 'mua-sam:3:9', key: 'mua-sam' }] }
    if (path.startsWith('/workflow/repository/process-definitions?key=' + APP)) return { data: [{ id: APP + ':4:moi', key: APP }] }
    if (path === '/data/rpc/studio_active') return active ? [{ app: 'a', revision: 1, key: APP, definition: active }] : []
    if (path.startsWith('/workflow/repository/process-definitions/')) return { id: active, key: APP }
    if (path.startsWith('/workflow/history/historic-process-instances/')) return { endTime }
    if (path.startsWith('/data/ot_su_co?id=eq.')) return null
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const suCo = createSuCo({ gw: gw as never, bffToken: async () => 'service', log: quiet, now: () => t,
    putFile: (async (key: string, body: string, type: string, owner?: string) => { files.push({ key, body, type, owner }) }) as never,
    start: async (_svc, username, processId, values, _log, options) => {
      sent.push(options)
      if (startFails) throw typeof startFails === 'string' ? new HttpError(502, 'Chưa xác nhận', { code: startFails }) : new Error('Thiếu "Loại chi"')
      started.push({ username, processId, values: values as Record<string, unknown> })
      return { process_instance_id: 'pi-1', title: (values as { title: string }).title }
    } })
  return { suCo, calls, files, started, sent, tick: (ms: number) => { t += ms } }
}

test('nguong and fillForm', () => {
  assert.equal(nguong({ toiThieu: 18, toiDa: 27, donVi: '°C' }), '18–27 °C')
  assert.equal(nguong({ toiThieu: null, toiDa: 6.5, donVi: 'kW' }), '≤ 6,5 kW')
  assert.equal(nguong({ toiThieu: 10, toiDa: null, donVi: '' }), '≥ 10')
  assert.deepEqual(fillForm({ title: '{a} và {khong}', n: 5, attachment: '{bangChung}' }, { a: 'x', bangChung: '' }), { title: 'x và {khong}', n: 5 })
  assert.equal((fillForm({ title: '{a}' }, { a: 'y'.repeat(300) }).title as string).length, 200)
})

test('a new incident starts the rule process as its requester, with the readings as a file', async () => {
  const w = world({ claims: [{ moi: true, id: 7 }] })
  await w.suCo.handle([B])
  assert.equal(w.started.length, 1)
  const { username, processId, values } = w.started[0]
  assert.equal(username, 'qt.quytrinh')
  assert.equal(processId, 'mua-sam:3:9')
  assert.equal(values.title, 'Sửa điều hòa Phòng máy chủ: nhiệt độ 31,25 °C vượt ngưỡng 18–27 °C')
  assert.equal(values.soTien, 8500000)
  assert.match(values.note as string, /^Nhiệt độ của Phòng máy chủ đo được 31,25 °C lúc .*ngoài ngưỡng 18–27 °C\. .*2 số liệu gần nhất đính kèm\.$/)
  assert.equal(w.files.length, 1)
  assert.equal(values.attachment, w.files[0].key)
  assert.match(w.files[0].key, /^[0-9a-f-]{36}\/bang-chung-phong-may-chu-nhiet-do\.txt$/)
  assert.equal(w.files[0].owner, 'qt.quytrinh')
  assert.equal(w.files[0].type, 'text/plain')
  assert.match(w.files[0].body, /^Lúc,Giá trị,Đơn vị\n.*,31\.25,°C\n.*,26,°C\n$/)
  const link = w.calls.at(-1)!
  assert.equal(link.path, '/data/ot_su_co?id=eq.7')
  assert.deepEqual({ ...(link.body as object), bang_chung: undefined }, { pid: 'pi-1', tieu_de: values.title, bang_chung: undefined })
})

test('a released application starts on the release in use, and not at all when none is', async () => {
  const w = world({ claims: [{ moi: true, id: 7 }], active: APP + ':3:dung' })
  await w.suCo.handle([{ ...B, quyTrinh: APP }])
  assert.deepEqual(w.started.map((s) => s.processId), [APP + ':3:dung'])
  const none = world({ claims: [{ moi: true, id: 7 }] })
  await none.suCo.handle([{ ...B, quyTrinh: APP }])
  assert.deepEqual(none.started, [])
})

test('an open incident whose request was checked within the minute starts nothing', async () => {
  const w = world({ claims: [{ moi: false, id: 7, pid: 'pi-1', kiemLuc: '2026-12-03T02:00:00Z' }] })
  await w.suCo.handle([B])
  assert.deepEqual(w.calls.map((c) => c.path), ['/data/rpc/ot_mo_su_co'])
  assert.equal(w.started.length, 0)
})

test('an incident being opened by another call is left alone', async () => {
  const w = world({ claims: [{ moi: false, id: 7, pid: null, kiemLuc: '2026-12-03T01:00:00Z' }] })
  await w.suCo.handle([B])
  assert.equal(w.calls.length, 1)
})

test('an incident whose request is still running stays the one', async () => {
  const w = world({ claims: [{ moi: false, id: 7, pid: 'pi-1', kiemLuc: '2026-12-03T01:00:00Z' }] })
  await w.suCo.handle([B])
  assert.deepEqual(w.calls.map((c) => c.path), ['/data/rpc/ot_mo_su_co', '/data/ot_su_co?id=eq.7', '/workflow/history/historic-process-instances/pi-1'])
  assert.equal(w.started.length, 0)
})

test('once its request has ended the incident closes and the breach opens a new one', async () => {
  const w = world({ claims: [{ moi: false, id: 7, pid: 'pi-1', kiemLuc: '2026-12-03T01:00:00Z' }, { moi: true, id: 8 }], endTime: '2026-12-03T01:30:00Z' })
  await w.suCo.handle([B])
  const close = w.calls.find((c) => c.method === 'PATCH' && (c.body as { mo?: boolean }).mo === false)
  assert.equal(close?.path, '/data/ot_su_co?id=eq.7')
  assert.equal(w.started.length, 1)
  assert.equal(w.calls.at(-1)!.path, '/data/ot_su_co?id=eq.8')
})

test('a failed start closes the claim with its reason and waits 5 minutes before trying again', async () => {
  const w = world({ claims: [{ moi: true, id: 7 }, { moi: true, id: 8 }], startFails: true })
  await w.suCo.handle([B])
  assert.deepEqual(w.calls.at(-1), { path: '/data/ot_su_co?id=eq.7', method: 'PATCH', body: { mo: false, dong_luc: '2026-12-03T02:00:30.000Z', loi: 'Thiếu "Loại chi"' } })
  const n = w.calls.length
  w.tick(60_000)
  await w.suCo.handle([B])
  assert.equal(w.calls.length, n, 'nothing is tried within the wait')
  w.tick(5 * 60_000)
  await w.suCo.handle([B])
  assert.ok(w.calls.length > n, 'tried again after it')
})

test('a start nobody could confirm keeps its incident, and the next try sends the same request id', async () => {
  for (const code of ['start-uncertain', 'start-pending']) {
    const w = world({ claims: [{ moi: true, id: 7 }, { moi: true, id: 7 }, { moi: true, id: 8 }], startFails: code })
    await w.suCo.handle([B])
    assert.equal(w.calls.some((c) => c.method === 'PATCH'), false, 'not closed: closing would open a second incident for the same breach')
    await w.suCo.handle([B])
    assert.equal(w.sent.length, 1, 'waits first')
    for (let i = 0; i < 2; i++) { w.tick(6 * 60_000); await w.suCo.handle([{ ...B, giaTri: 33 + i }]) }
    assert.match(w.sent[0]!.requestId!, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
    assert.deepEqual(w.sent[1], w.sent[0])
    assert.equal(w.sent[0]!.sameById, true, 'the readings differ by then')
    assert.notEqual(w.sent[2]!.requestId, w.sent[0]!.requestId, 'another incident is another request')
  }
})

test('a breach whose rule names no process starts nothing', async () => {
  const w = world({ claims: [] })
  await w.suCo.handle([{ ...B, quyTrinh: null, nguoiDeNghi: null }])
  assert.equal(w.calls.length, 0)
})
