// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'

const UUID = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f'

async function fixture(t: TestContext) {
  const state: { reads: string[]; stored: string[]; owners?: (string | undefined)[] } = { reads: [], stored: [] }
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ username: 'sv1', name: 'An', roles: ['sinh-vien'], token: 'user' }) as AuthUser,
    bffToken: async () => 'service',
    gw: async () => assert.fail('no gateway call'),
    putFile: async (key, body, type, owner) => { state.stored.push(key); state.owners = [...(state.owners ?? []), owner] },
    getFile: async (key) => { state.reads.push(key); return new Response('%PDF-test', { headers: { 'Content-Type': 'application/pdf', 'x-amz-meta-owner': 'sv1' } }) },
  })
  t.after(() => app.close())
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { authorization: 'Bearer x' } })
  return { app, state, get }
}

test('a file is served only by the key POST /api/files hands out', async (t) => {
  const { state, get } = await fixture(t)
  const ok = await get(`/api/files/${UUID}/don.pdf`)
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(state.reads, [`${UUID}/don.pdf`])

  // Reported 06/11: "." as the id reached certificates under documents/ and listed buckets.
  for (const url of ['/api/files/./documents%2Fabc.pdf', '/api/files/./', '/api/files/%2E%2E/%2E%2E', '/api/files/documents/abc.pdf',
    `/api/files/${UUID}/..`, `/api/files/${UUID}/a%2Fb.pdf`, '/api/files/not-a-uuid/don.pdf']) {
    // inject may normalise "/../" to the SPA page before routing; either way storage is never asked.
    assert.notEqual((await get(url)).body, '%PDF-test', url)
  }
  assert.equal((await get('/api/files/./documents%2Fabc.pdf')).statusCode, 404)
  assert.equal(state.reads.length, 1)
})

test('POST /api/files stores nothing when the scanner reports malware', async (t) => {
  const { app, state } = await fixture(t)
  const { createServer } = await import('node:net')
  const s = createServer((sock) => sock.on('data', (d) => { if (d.subarray(-4).equals(Buffer.alloc(4))) sock.end('stream: Fake.Sig FOUND\0') }))
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
  process.env.SCAN_URL = `tcp://127.0.0.1:${(s.address() as { port: number }).port}`
  t.after(() => { s.close(); delete process.env.SCAN_URL })
  const res = await app.inject({ method: 'POST', url: '/api/files', payload: Buffer.from('%PDF-1.4'), headers: { authorization: 'Bearer x', 'content-type': 'application/pdf' } })
  assert.equal(res.statusCode, 422)
  assert.deepEqual(state.stored, [])
})

test('an upload named only with dots still gets a key that can be downloaded', async (t) => {
  const { app, state } = await fixture(t)
  for (const name of ['..', '', '%2E%2E']) {
    const res = await app.inject({ method: 'POST', url: '/api/files', payload: Buffer.from('%PDF-1.4'),
      headers: { authorization: 'Bearer x', 'content-type': 'application/pdf', 'x-file-name': name } })
    assert.equal(res.statusCode, 200, name)
    assert.match((res.json() as { key: string }).key, /^[0-9a-f-]{36}\/tep$/, name)
  }
  assert.equal(state.stored.length, 3)
  assert.deepEqual(state.owners, ['sv1', 'sv1', 'sv1'])
})

// Read rule and write side (spec 2026-11-25-quyen-doc-tep): a request with files from its sender (sv1), an earlier staff
// step (nv0), a legacy file (no owner) and a key someone typed into a text field.
const K = (n: string) => `${UUID.slice(0, -2)}${n}/${n === '0a' ? 'don.pdf' : 'anh.jpg'}`
const KA = K('0a'), KP = K('0b'), KE = K('0c'), KC = K('0d'), KS = `${UUID.slice(0, -2)}0e/ky.png`, KT = K('0f'), KO = K('1a'), KN = K('1b')
const OWNERS: Record<string, string | null> = { [KA]: 'sv1', [KP]: 'sv1', [KE]: 'nv0', [KC]: 'nv0', [KS]: null, [KT]: 'sv2', [KO]: 'sv2', [KN]: 'nv1' }
const KINDS = '{&quot;anh&quot;:&quot;photo&quot;,&quot;ky&quot;:&quot;signature&quot;,&quot;anh0&quot;:&quot;photo&quot;,&quot;anh2&quot;:&quot;photo&quot;}'
const XML = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="qt">
<dataObject id="deviceFields" name="d" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${KINDS}</flowable:value></extensionElements></dataObject></process></definitions>`
const USERS: Record<string, string[]> = { sv1: ['sinh-vien'], sv2: ['sinh-vien'], nv1: ['nv'] }
const gone = () => Object.assign(new Error('x'), { detail: 'GET -> 404 {}' })

async function requestFixture(t: TestContext, xml = XML) {
  const state: { as: string; completed: unknown[]; started: unknown[]; down?: boolean; linksDown?: boolean;
    task: Record<string, unknown>; vars: Record<string, unknown> } = { as: 'nv1', completed: [], started: [],
    task: { id: 't1', taskDefinitionKey: 'kiemTra', processInstanceId: 'p1', processDefinitionId: 'qt:1:x', assignee: null, name: 'Kiểm tra' },
    vars: { initiator: 'sv1', title: 'Đề nghị', attachment: KA, anh: JSON.stringify([KP]), ky: KS, anh0: JSON.stringify([KE]), anh2: JSON.stringify([KC]), note: KT } }
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ username: state.as, name: state.as, roles: USERS[state.as], token: 'user' }) as AuthUser,
    bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    getFile: async (key) => {
      if (state.down) throw new Error('S3 get: HTTP 500')
      if (!(key in OWNERS)) throw new HttpError(404, 'Không tìm thấy tệp')
      return new Response('BYTES', { headers: { 'Content-Type': 'image/jpeg', ...(OWNERS[key] && { 'x-amz-meta-owner': OWNERS[key]! }) } })
    },
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      if (opts.raw) return xml as T
      if (path === '/workflow/runtime/tasks/t1') {
        if (opts.method === 'POST') { state.completed.push((opts.body as { variables: unknown }).variables); return null as T }
        return state.task as T
      }
      if (path === '/workflow/runtime/tasks/t1/identitylinks') {
        if (state.linksDown) throw Object.assign(new Error('x'), { detail: 'GET -> 500 {}' })
        return [{ type: 'candidate', group: 'nv' }] as T
      }
      if (path.startsWith('/workflow/runtime/tasks/')) throw gone()
      if (path === '/workflow/runtime/process-instances/p1/variables') return Object.entries(state.vars).map(([name, value]) => ({ name, value })) as T
      if (path.startsWith('/workflow/form/form-data?taskId')) return { processDefinitionId: 'qt:1:x', formProperties: [{ id: 'anh2', name: 'Ảnh kiểm tra', type: 'string', writable: true }] } as T
      if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: [
        { id: 'title', name: 'Nội dung', type: 'string', writable: true, required: true },
        { id: 'anh', name: 'Ảnh', type: 'string', writable: true }, { id: 'ky', name: 'Chữ ký', type: 'string', writable: true },
        { id: 'attachment', name: 'Tệp', type: 'string', writable: true }] } as T
      if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [] } as T
      if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'sinh-vien' }] as T
      if (path.startsWith('/workflow/repository/process-definitions/')) return { id: 'qt:1:x', key: 'qt', name: 'Quy trình' } as T
      if (path === '/workflow/runtime/process-instances' && opts.method === 'POST') { state.started.push((opts.body as { variables: unknown }).variables); return { id: 'p9', processDefinitionKey: 'qt' } as T }
      if (path === '/data/requests') return [{ id: 1 }] as T
      throw new Error(`unexpected ${path}`)
    } })
  t.after(() => app.close())
  const as = (user: string) => { state.as = user }
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { authorization: 'Bearer x' } })
  const post = (url: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url, headers: { authorization: 'Bearer x' }, payload })
  return { state, as, get, post }
}

test('a file is read by its uploader, or through an open task by its holder when the request holds it as a file', async (t) => {
  const { state, as, get } = await requestFixture(t)
  as('sv1')
  assert.equal((await get(`/api/files/${KP}`)).statusCode, 200) // uploader, no ?task
  as('nv1')
  const bare = await get(`/api/files/${KP}`)
  assert.equal(bare.statusCode, 404)
  assert.equal((bare.json() as { message: string }).message, 'Không tìm thấy tệp')
  for (const k of [KC, KE, KA, KP, KS]) { // current step's field, an earlier step's field, the attachment, a start field, a legacy file
    const res = await get(`/api/files/${k}?task=t1`)
    assert.equal(res.statusCode, 200, k)
    assert.equal(res.body, 'BYTES')
  }
  // A key typed into a text field of the request, a task not held, a closed or unknown task, a malformed id: as if missing.
  assert.equal((await get(`/api/files/${KT}?task=t1`)).statusCode, 404)
  for (const q of ['t2', '..%2Ft1', '', 't1&task=t1']) assert.equal((await get(`/api/files/${KP}?task=${q}`)).statusCode, 404, q)
  assert.equal((await get(`/api/files/${KE}?task=t2`)).statusCode, 404)
  as('sv2')
  const other = await get(`/api/files/${KP}?task=t1`)
  assert.equal(other.statusCode, 404)
  assert.equal((other.json() as { code?: string }).code, undefined) // no TASK_CLOSED or 403 detail leaks
  // Outages answer 5xx, never the file.
  as('nv1')
  state.linksDown = true
  assert.ok((await get(`/api/files/${KP}?task=t1`)).statusCode >= 500)
  state.linksDown = false
  state.down = true
  assert.equal((await get(`/api/files/${KN}`)).statusCode, 500)
})

test('starting a request: only the sender\'s own uploads can be attached', async (t) => {
  const { state, as, post } = await requestFixture(t)
  as('sv1')
  const start = (values: Record<string, unknown>) => post('/api/requests', { processId: 'qt:1:x', values: { title: 'Đề nghị', ...values } })
  for (const values of [{ anh: JSON.stringify([KO]) }, { attachment: KO }, { ky: KS }, { anh: JSON.stringify([KP, KO]) }]) {
    const res = await start(values)
    assert.equal(res.statusCode, 400, JSON.stringify(values))
    assert.equal((res.json() as { message: string }).message, 'Tệp đính kèm không hợp lệ, hãy tải lại tệp')
  }
  assert.equal(state.started.length, 0)
  assert.equal((await start({ anh: JSON.stringify([KP]), attachment: KA })).statusCode, 200)
  assert.equal(state.started.length, 1)
})

test('completing a task: a file must be the submitter\'s own upload or already a file of the request', async (t) => {
  const { state, as, post } = await requestFixture(t)
  as('nv1')
  const done = (anh2: string[]) => post('/api/tasks/t1', { values: { anh2: JSON.stringify(anh2) } })
  const res = await done([KO]) // someone else's upload, not in the request
  assert.equal(res.statusCode, 400)
  assert.equal((res.json() as { message: string }).message, 'Tệp đính kèm không hợp lệ, hãy tải lại tệp')
  assert.equal((await done([KT])).statusCode, 400) // a key only typed into a text field is not a file of the request
  assert.equal(state.completed.length, 0)
  assert.equal((await done([KN, KP, KS])).statusCode, 200, 'own upload, plus files the request already holds (legacy included)')
  assert.equal(state.completed.length, 1)
})

test('a task holder may only download files allowed at this step', async (t) => {
  const policy = '<dataObject id="taskFields" name="taskFields"><extensionElements><flowable:value>{"kiemTra":{"read":["anh"],"write":[]}}</flowable:value></extensionElements></dataObject>'
  const { get } = await requestFixture(t, XML.replace('</process>', policy + '<userTask id="kiemTra"/></process>'))
  assert.equal((await get(`/api/files/${KP}?task=t1`)).statusCode, 200)
  for (const key of [KA, KE, KS]) assert.equal((await get(`/api/files/${key}?task=t1`)).statusCode, 404)
})

test('an unreadable attachment cannot be downloaded from its direct task URL even without a policy', async (t) => {
  const xml = XML.replace('</process>', '<startEvent id="start"><extensionElements><flowable:formProperty id="attachment" readable="false"/></extensionElements></startEvent></process>')
  const { get } = await requestFixture(t, xml)
  assert.equal((await get(`/api/files/${KA}?task=t1`)).statusCode, 404)
  assert.equal((await get(`/api/files/${KP}?task=t1`)).statusCode, 200)
})
