// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import { deviceValue, checkDeviceFiles, headFrom, instanceFiles } from '../device.ts'
import type { DeviceGetHead, FormProperty } from '../types.ts'
import { toVariables, describe } from '../../workflow/forms.ts'
import { validateDraft } from '../assistance.ts'
import { definitions } from '../../workflow/definitions.ts'
import { draftForm } from '../../ai/agent.ts'
import { factsHoSo } from '../../tro-ly/ngu-canh.ts'
import { HttpError } from '../../errors.ts'

const ID = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f'
const NOW = Date.parse('2026-11-23T08:00:00Z')
const loc = (o: Record<string, unknown> = {}) => ({ lat: 10.7769, lng: 106.7009, acc: 18, at: '2026-11-23T07:59:00Z', ...o })
const bad = (kind: string, raw: unknown, opts?: { previous?: unknown; now?: number; label?: string }) =>
  assert.throws(() => deviceValue(kind, raw, { now: NOW, label: 'Ảnh hiện trường', ...opts }), (e) => e instanceof HttpError && e.status === 400 && /Ảnh hiện trường/.test(e.message))

test('photo: a JSON array or array of 1-5 file keys, stored as JSON text', () => {
  assert.equal(deviceValue('photo', [`${ID}/a.jpg`]), `["${ID}/a.jpg"]`)
  assert.equal(deviceValue('photo', `["${ID}/a.jpg","${ID}/b.jpg"]`), `["${ID}/a.jpg","${ID}/b.jpg"]`)
  for (const raw of [[`${ID}/a.jpg`, `${ID}/a.jpg`], '', '[]', 'khong phai json', '{"a":1}', [1], ['../x'], [`${ID}/a.jpg`, 'documents/x.pdf'], Array(6).fill(`${ID}/a.jpg`)]) bad('photo', raw)
})

test('signature: one PNG key', () => {
  assert.equal(deviceValue('signature', `${ID}/ky.png`), `${ID}/ky.png`)
  for (const raw of [`${ID}/ky.jpg`, 'x.png', ['a'], {}]) bad('signature', raw)
})

test('location: ranges, four keys only, time window only for a new or changed value', () => {
  const ok = deviceValue('location', JSON.stringify({ ...loc(), extra: 1 }), { now: NOW })
  assert.deepEqual(JSON.parse(ok), { lat: 10.7769, lng: 106.7009, acc: 18, at: '2026-11-23T07:59:00.000Z' })
  for (const o of [{ lat: 91 }, { lat: -91 }, { lng: 181 }, { acc: -1 }, { acc: 100001 }, { lat: '10' }, { lat: null }, { at: 'hôm qua' }, { at: undefined },
    { at: '2026-11-22T07:00:00Z' }, { at: '2026-11-23T08:06:00Z' }]) bad('location', loc(o))
  bad('location', 'xx'); bad('location', [1]); bad('location', null)
  const old = deviceValue('location', loc({ at: '2026-11-22T07:00:00Z' }), { now: Date.parse('2026-11-22T07:01:00Z') })
  assert.equal(deviceValue('location', JSON.parse(old), { now: NOW, previous: old }), old, 'unchanged old value carried on')
  bad('location', loc({ at: '2026-11-22T07:00:00Z', lat: 11 }), { previous: old })
})

test('scan: 1-500 chars, no control characters', () => {
  assert.equal(deviceValue('scan', '  MA-THU-123 '), 'MA-THU-123')
  for (const raw of ['', '   ', 'a'.repeat(501), 'a\nb', 'a\u0000b', 'a\tb', 'a\u202eb', 'a\u200bb', 'a\u2028b', 5, ['x']]) bad('scan', raw)
  assert.equal(deviceValue('scan', 'a'.repeat(500)).length, 500)
  assert.throws(() => deviceValue('video', 'x'), HttpError)
})

test('checkDeviceFiles: every photo and signature key must exist', async () => {
  const props: Pick<FormProperty, 'id' | 'name' | 'device'>[] = [{ id: 'anh', name: 'Ảnh hiện trường', device: 'photo' }, { id: 'ky', name: 'Chữ ký', device: 'signature' }, { id: 'ma', name: 'Mã', device: 'scan' }]
  const have = new Set([`${ID}/a.jpg`, `${ID}/ky.png`])
  const head: DeviceGetHead = async (k) => have.has(k) && { mine: true }
  await checkDeviceFiles(head, props, { anh: `["${ID}/a.jpg"]`, ky: `${ID}/ky.png`, ma: 'zzz' })
  await assert.rejects(checkDeviceFiles(head, props, { anh: `["${ID}/a.jpg","${ID}/b.jpg"]` }), /Không tìm thấy tệp đã tải lên cho mục Ảnh hiện trường/)
  await assert.rejects(checkDeviceFiles(head, props, { ky: `${ID}/other.png` }), /mục Chữ ký/)
  const getHead = headFrom(async (k) => {
    if (k === 'gone') throw new HttpError(404, 'x')
    if (k === 'down') throw new Error('S3 get: HTTP 500')
    return new Response('x', { headers: k === 'mine' ? { 'x-amz-meta-owner': 'sv1' } : {} })
  }, (res) => res.headers.get('x-amz-meta-owner') === 'sv1')
  assert.deepEqual(await getHead('mine'), { mine: true })
  assert.deepEqual(await getHead('legacy'), { mine: false })
  assert.equal(await getHead('gone'), false)
  await assert.rejects(getHead('down'), /S3 get/)
})

test('checkDeviceFiles: a file key must be the sender\'s own upload or one the request already holds', async () => {
  const props: Pick<FormProperty, 'id' | 'name' | 'device'>[] = [{ id: 'anh', name: 'Ảnh', device: 'photo' }, { id: 'ky', name: 'Chữ ký', device: 'signature' }, { id: 'attachment', name: 'Tệp' }]
  const owners: Record<string, string | null> = { [`${ID}/a.jpg`]: 'sv1', [`${ID}/b.jpg`]: 'sv2', [`${ID}/ky.png`]: null, [`${ID}/don.pdf`]: 'sv2' }
  const head: DeviceGetHead = async (k) => k in owners && { mine: owners[k] === 'sv1' }
  const bad = /Tệp đính kèm không hợp lệ, hãy tải lại tệp/
  await checkDeviceFiles(head, props, { anh: `["${ID}/a.jpg"]` })
  await assert.rejects(checkDeviceFiles(head, props, { anh: `["${ID}/a.jpg","${ID}/b.jpg"]` }), bad)
  await assert.rejects(checkDeviceFiles(head, props, { ky: `${ID}/ky.png` }), bad) // legacy: no owner
  await assert.rejects(checkDeviceFiles(head, props, { attachment: `${ID}/don.pdf` }), bad)
  await assert.rejects(checkDeviceFiles(head, props, { attachment: `${ID}/missing.pdf` }), bad)
  // already a file of the request (a revision keeps it), legacy included
  await checkDeviceFiles(head, props, { anh: `["${ID}/b.jpg"]`, ky: `${ID}/ky.png`, attachment: `${ID}/don.pdf` }, new Set([`${ID}/b.jpg`, `${ID}/ky.png`, `${ID}/don.pdf`]))
})

test('instanceFiles: the attachment and photo/signature values only', () => {
  const kinds = { anh: 'photo', ky: 'signature', vt: 'location' }
  const got = instanceFiles(kinds, { attachment: `${ID}/don.pdf`, anh: `["${ID}/a.jpg","${ID}/b.jpg"]`, ky: `${ID}/ky.png`, vt: '{"lat":1}', note: `${ID}/typed.pdf` })
  assert.deepEqual([...got].sort(), [`${ID}/a.jpg`, `${ID}/b.jpg`, `${ID}/don.pdf`, `${ID}/ky.png`])
  assert.deepEqual([...instanceFiles(kinds, { anh: 'not json', ky: '' })], [])
  assert.deepEqual([...instanceFiles(kinds, { anh: '{"a":1}' })], [])
})

const props: FormProperty[] = [
  { id: 'title', name: 'Nội dung', type: 'string', writable: true },
  { id: 'anh', name: 'Ảnh hiện trường', type: 'string', writable: true, device: 'photo' },
  { id: 'vitri', name: 'Vị trí', type: 'string', writable: true, device: 'location' },
]

test('toVariables validates a device prop and keeps the 2-argument call working', () => {
  const v = toVariables(props, { title: 't', anh: [`${ID}/a.jpg`] })
  assert.deepEqual(v.map((x) => [x.name, x.type]), [['title', 'string'], ['anh', 'string']])
  assert.equal(v[1].value, `["${ID}/a.jpg"]`)
  assert.throws(() => toVariables(props, { anh: ['x'] }), /Ảnh hiện trường/)
  const old = deviceValue('location', loc({ at: '2020-01-01T00:00:00Z' }), { now: Date.parse('2020-01-01T00:01:00Z') })
  assert.equal(toVariables(props, { vitri: old }, { previous: { vitri: old } })[0].value, old)
  assert.throws(() => toVariables(props, { vitri: old }), /Vị trí/)
})

test('validateDraft accepts a device value without a type error and still validates it', () => {
  assert.deepEqual(validateDraft(props, { anh: [`${ID}/a.jpg`] }).values, { anh: `["${ID}/a.jpg"]` })
  assert.throws(() => validateDraft(props, { anh: [5] }), /Ảnh hiện trường/)
  const old = deviceValue('location', loc({ at: '2020-01-01T00:00:00Z' }), { now: Date.parse('2020-01-01T00:01:00Z') })
  assert.throws(() => validateDraft(props, { vitri: old }), /Vị trí/)
  assert.deepEqual(validateDraft(props, { vitri: old }, true, { previous: { vitri: old } }).values, { vitri: old })
  assert.throws(() => validateDraft(props, { title: {} }), /không hợp lệ/)
})

const BPMN = (fields: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">
  <dataObject id="deviceFields" name="d" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${fields}</flowable:value></extensionElements></dataObject></process></definitions>`

test('form endpoints mark device props, reading the definition once', async () => {
  const calls: string[] = []
  const gw = async (_s: string, path: string) => {
    calls.push(path)
    if (path.includes('resourcedata')) return BPMN('{&quot;anh&quot;:&quot;photo&quot;}')
    return { processDefinitionId: 'p:1:x', formProperties: [{ id: 'title', type: 'string' }, { id: 'anh', type: 'string' }] }
  }
  const d = definitions({ gw, log: { warn() {} } })
  const expected = [{ id: 'title', type: 'string' }, { id: 'anh', type: 'string', device: 'photo' }]
  assert.deepEqual(await d.startForm('s', 'p:1:x'), expected)
  assert.deepEqual(await d.taskForm('s', 't1'), expected)
  assert.equal(calls.filter((c) => c.includes('resourcedata')).length, 1)
})

test('form endpoints fail closed: a missing definition id is fetched, an unreadable definition is 503 and not cached', async () => {
  let xml = '<broken'
  const calls: string[] = []
  const gw = async (_s: string, path: string) => {
    calls.push(path)
    if (path.includes('resourcedata')) return xml
    if (path.includes('/runtime/tasks/')) return { processDefinitionId: 'p:1:x' }
    return { formProperties: [{ id: 'anh', type: 'string' }] }
  }
  const d = definitions({ gw, log: { warn() {} } })
  await assert.rejects(d.taskForm('s', 't1'), (e: { status?: number; message: string }) => e.status === 503 && /Chưa đọc được định nghĩa/.test(e.message))
  assert.ok(calls.some((c) => c.includes('/runtime/tasks/t1')))
  xml = BPMN('{&quot;anh&quot;:&quot;photo&quot;}')
  assert.deepEqual(await d.taskForm('s', 't1'), [{ id: 'anh', type: 'string', device: 'photo' }])
})

test('device fields never reach the AI: the draft tool, the clarification and the assistant context', async () => {
  const p: FormProperty[] = [{ id: 'title', name: 'Nội dung', type: 'string', writable: true }, { id: 'anh', name: 'Ảnh hiện trường', type: 'string', writable: true, device: 'photo' }]
  const d = describe(p, [{ name: 'title', value: 'T' }, { name: 'anh', value: `["${ID}/a.jpg"]` }])
  assert.equal(d[1].device, 'photo')
  const facts = factsHoSo({ task: { id: 'x', name: 'Duyệt', process: 'Q', initiator: 'a', details: d as Parameters<typeof factsHoSo>[0]['task']['details'] }, impact: null, similar: null })
  const text = JSON.stringify(facts)
  assert.match(text, /Nội dung: T/)
  assert.doesNotMatch(text, /Ảnh hiện trường|a\.jpg/)
  // draftForm builds its tool from the fields it is given; a device field is not among them.
  const seen: string[] = []
  const orig = globalThis.fetch
  globalThis.fetch = async (_u, o) => { seen.push(String(o?.body)); throw new Error('stop') }
  try { await draftForm('Q', p as Parameters<typeof draftForm>[1], 'viết gì đó', {}) } catch { /* the call is not the point */ }
  globalThis.fetch = orig
  assert.ok(seen.length > 0, 'draftForm reached the model call')
  assert.ok(!seen.some((b) => b.includes('Ảnh hiện trường')))
})

test('upload: the body must match its declared type', async (t) => {
  const stored: string[] = []
  const app = await buildApp({ logger: false, verifyUser: async () => ({ username: 'u', roles: [], token: 'x' }) as unknown as AuthUser, bffToken: async () => 's',
    gw: async () => assert.fail('no gateway call'), putFile: async (k) => { stored.push(k) } })
  t.after(() => app.close())
  const post = (type: string, body: Buffer) => app.inject({ method: 'POST', url: '/api/files', headers: { authorization: 'Bearer x', 'content-type': type }, payload: body })
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])
  assert.equal((await post('image/png', png)).statusCode, 200)
  assert.equal((await post('image/jpeg', jpg)).statusCode, 200)
  for (const [type, body] of [['image/png', jpg], ['image/jpeg', png], ['image/png', Buffer.from('hello')], ['image/jpeg', Buffer.from([0xff])], ['application/pdf', Buffer.from('<html>')], ['application/pdf', png], ['application/pdf; charset=x', Buffer.concat([Buffer.alloc(1024, 32), Buffer.from('%PDF-1.7')])]] as [string, Buffer][]) {
    const r = await post(type, body)
    assert.equal(r.statusCode, 400)
    assert.match((r.json() as { error?: string }).error ?? r.body, /Nội dung tệp không phải là (PDF|ảnh PNG|ảnh JPEG)/)
  }
  assert.equal((await post('text/plain', Buffer.from('hello'))).statusCode, 200)
  assert.equal((await post('application/pdf', Buffer.from('%PDF-1.4'))).statusCode, 200)
  assert.equal((await post('application/pdf', Buffer.from('\ufeff\n%PDF-1.4'))).statusCode, 200, 'readers accept a few bytes before the header')
  assert.equal(stored.length, 5)
})

test('upload: what is stored is the type that was checked, without what the sender wrote after it', async (t) => {
  const types: string[] = []
  const app = await buildApp({ logger: false, verifyUser: async () => ({ username: 'u', roles: [], token: 'x' }) as unknown as AuthUser, bffToken: async () => 's',
    gw: async () => assert.fail('no gateway call'), putFile: async (_k, _body, type) => { types.push(type) } })
  t.after(() => app.close())
  for (const [type, body] of [['application/pdf;a, text/html', '<script>1</script>%PDF-'], ['Application/PDF', '%PDF-1.4'], ['text/plain; charset=utf-8', 'x']])
    assert.equal((await app.inject({ method: 'POST', url: '/api/files', headers: { authorization: 'Bearer x', 'content-type': type }, payload: Buffer.from(body!) })).statusCode, 200, type)
  assert.deepEqual(types, ['application/pdf', 'application/pdf', 'text/plain'])
})

test('upload: the name says the same type as the claim, also when it is long', async (t) => {
  const stored: string[] = []
  const app = await buildApp({ logger: false, verifyUser: async () => ({ username: 'u', roles: [], token: 'x' }) as unknown as AuthUser, bffToken: async () => 's',
    gw: async () => assert.fail('no gateway call'), putFile: async (k) => { stored.push(k.split('/')[1]!) } })
  t.after(() => app.close())
  const post = (type: string, body: string, name: string) => app.inject({ method: 'POST', url: '/api/files',
    headers: { authorization: 'Bearer x', 'content-type': type, 'x-file-name': encodeURIComponent(name) }, payload: Buffer.from(body) })
  // Any bytes may call themselves text, so a text named as a paper or as a program would reach the approver under that name.
  for (const [type, body, name] of [['text/plain', 'junk', 'hop-dong.pdf'], ['text/plain', 'MZ', 'bang-luong.exe'], ['application/pdf', '%PDF-1.4', 'trang.html'],
    ['application/pdf', '%PDF-1.4', 'x'.repeat(96) + '.hta.pdf.exe']] as const) {
    const r = await post(type, body, name)
    assert.equal(r.statusCode, 400, name)
    assert.match(r.body, /đuôi tên/, name)
  }
  assert.deepEqual(stored, [])
  for (const [type, body, name] of [['application/pdf', '%PDF-1.4', 'Hợp đồng.PDF'], ['text/plain', 'x', 'ghi chú.txt'], ['application/pdf', '%PDF-1.4', 'a'.repeat(120) + '.pdf']] as const)
    assert.equal((await post(type, body, name)).statusCode, 200, name)
  assert.deepEqual(stored, ['Hợp_đồng.PDF', 'ghi_chú.txt', 'a'.repeat(96) + '.pdf'])
})
