// SPDX-License-Identifier: Apache-2.0
import { test, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { dungApp, DEF_ID, USERNAME, VALID_VALUES, withObjects } from '../../test/support/cong-khai.ts'

process.env.DINH_DANH_SECRET = 'khoa-thu'
const { app, state, post, get, reset } = await dungApp()
after(() => app.close())
beforeEach(reset)

const obj = (id: string, text: string) => `<dataObject id="${id}" name="${id}" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${text.replaceAll('"', '&quot;')}</flowable:value></extensionElements></dataObject>`
const CA_NHAN = obj('caNhan', JSON.stringify({ cccd: { mode: 'hash', kind: 'cccd', identity: true }, hoTen: { mode: 'mask' } }))
const HANG_CHO_OBJ = obj('hangCho', JSON.stringify({ quay1: { groups: ['quay'] } }))
const CONG_KHAI = obj('congKhai', JSON.stringify({ ma: 'ho-tich', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }))
const RAW = '079075001234'
const bodies = () => JSON.stringify(state.paths.map((p) => p.body ?? null))
const started = () => state.paths.filter((p) => p.path === '/workflow/runtime/process-instances')

test('the internal start refuses a public process and starts nothing', async () => {
  state.bpmnXml = withObjects(CONG_KHAI + CA_NHAN + HANG_CHO_OBJ)
  const res = await post('/api/requests', { processId: DEF_ID, values: { ...VALID_VALUES, cccd: RAW, hoTen: 'Nguyễn Văn An' } })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'cong-khai')
  assert.equal(started().length, 0)
})

test('an internal process with personal fields starts with replaced values only', async () => {
  state.bpmnXml = withObjects(CA_NHAN + HANG_CHO_OBJ)
  const res = await post('/api/requests', { processId: DEF_ID, values: { ...VALID_VALUES, cccd: '079 075 001 234', hoTen: 'Nguyễn Văn An' } })
  assert.equal(res.statusCode, 200)
  const vars = Object.fromEntries((started()[0].body as { variables: { name: string; value: unknown }[] }).variables.map((v) => [v.name, v.value]))
  assert.equal(vars.cccd, '*********234')
  assert.equal(vars.hoTen, 'N. V. An')
  assert.match(String(vars.cccd_bam), /^[0-9a-f]{64}$/)
  assert.equal(vars.cccd_tuoi, new Date(Date.now() + 7 * 3_600_000).getUTCFullYear() - 1975)
  assert.equal(vars.uuTien, 50)
  assert.equal(vars.initiator, USERNAME)
  assert.ok(!bodies().includes(RAW) && !bodies().includes('075 001') && !bodies().includes('Nguyễn'), 'no call carries a raw value')
})

test('a malformed personal value is a field error and starts nothing', async () => {
  state.bpmnXml = withObjects(CA_NHAN)
  const res = await post('/api/requests', { processId: DEF_ID, values: { ...VALID_VALUES, cccd: '123', hoTen: 'An' } })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().code, 'truong:cccd')
  assert.equal(started().length, 0)
})

test('a process with no switch starts exactly as before', async () => {
  state.bpmnXml = undefined
  const res = await post('/api/requests', { processId: DEF_ID, values: VALID_VALUES })
  assert.equal(res.statusCode, 200)
  const names = (started()[0].body as { variables: { name: string }[] }).variables.map((v) => v.name)
  assert.ok(!names.includes('uuTien') && !names.some((n) => n.endsWith('_bam')))
})

test('the pre-send check never passes a raw value on, and AI drafting is refused', async () => {
  state.bpmnXml = withObjects(CA_NHAN)
  await post('/api/agent/preflight', { processId: DEF_ID, values: { ...VALID_VALUES, cccd: RAW, hoTen: 'Nguyễn Văn An' } })
  assert.ok(!bodies().includes(RAW) && !bodies().includes('Nguyễn'))
  const draft = await post('/api/agent/draft', { processId: DEF_ID, text: 'Tôi tên An, số căn cước 079075001234' })
  assert.equal(draft.statusCode, 409)
  assert.ok(!bodies().includes(RAW))
})

test('the catalog marks a public process with its service code', async () => {
  state.bpmnXml = withObjects(CONG_KHAI + CA_NHAN + HANG_CHO_OBJ)
  const rows = (await get('/api/processes')).json() as { key: string; congKhai: string | null }[]
  assert.equal(rows[0].congKhai, 'ho-tich')
})

const USER_ROLE = 'sinh-vien'

test('the inbox never lists line work: all three queries exclude the category', async () => {
  await get('/api/tasks')
  const queries = state.paths.filter((p) => p.path === '/workflow/query/tasks').map((p) => p.body as Record<string, unknown>)
  assert.equal(queries.length, 3)
  for (const q of queries) assert.equal(q.withoutCategory, true)
})

test('a member of the group who did not call a number cannot open or complete its task', async () => {
  state.route = (path) => (path === '/workflow/runtime/tasks/t-goi' ? { id: 't-goi', category: 'hang-cho', assignee: 'nguoi-khac', processInstanceId: 'pi-1', processDefinitionId: DEF_ID } : path.endsWith('/identitylinks') ? [{ type: 'candidate', group: USER_ROLE }] : undefined)
  assert.equal((await get('/api/tasks/t-goi')).statusCode, 403)
  assert.equal((await post('/api/tasks/t-goi', { values: {} })).statusCode, 403)
})

test('a waiting number (nobody called it yet) is refused to a member of its group, to open or to complete', async () => {
  state.route = (path) => (path === '/workflow/runtime/tasks/t-cho' ? { id: 't-cho', category: 'hang-cho', assignee: null, processInstanceId: 'pi-1', processDefinitionId: DEF_ID } : path.endsWith('/identitylinks') ? [{ type: 'candidate', group: USER_ROLE }] : undefined)
  assert.equal((await get('/api/tasks/t-cho')).statusCode, 403)
  assert.equal((await post('/api/tasks/t-cho', { values: {} })).statusCode, 403)
})

test('the member who called a number completes its task, though the case has no sender', async () => {
  state.route = (path) => (path === '/workflow/runtime/tasks/t-goi' ? { id: 't-goi', category: 'hang-cho', assignee: USERNAME, processInstanceId: 'pi-1', processDefinitionId: DEF_ID } : path.endsWith('/identitylinks') ? [{ type: 'candidate', group: USER_ROLE }] : path === '/workflow/runtime/process-instances/pi-1/variables' ? [] : path.startsWith('/workflow/form/form-data?taskId=') ? { formProperties: [] } : undefined)
  const res = await post('/api/tasks/t-goi', { values: {} })
  assert.equal(res.statusCode, 200, res.body)
  assert.ok(state.paths.some((p) => p.method === 'POST' && p.path === '/workflow/runtime/tasks/t-goi' && (p.body as { action?: string }).action === 'complete'))
})

test('the person who called a number opens its task as a staff step and completes it; a colleague of the same group cannot', async () => {
  state.user = { username: 'can-bo-1', roles: ['quay'] }
  state.route = (path) => (path === '/workflow/runtime/tasks/t-goi' ? { id: 't-goi', name: 'Tiếp nhận', taskDefinitionKey: 'quay1', category: 'hang-cho', assignee: 'can-bo-1', processInstanceId: 'pi-1', processDefinitionId: DEF_ID } : path.endsWith('/identitylinks') ? [{ type: 'candidate', group: 'quay' }] : path === '/workflow/runtime/process-instances/pi-1/variables' ? [] : path === '/workflow/runtime/process-instances/pi-1' ? { id: 'pi-1', processDefinitionId: DEF_ID } : path.startsWith('/workflow/form/form-data?') ? { formProperties: [] } : undefined)
  const seen = await get('/api/tasks/t-goi')
  assert.equal(seen.statusCode, 200)
  assert.equal(seen.json().mode, 'staff')
  assert.equal((await post('/api/tasks/t-goi', { values: {} })).statusCode, 200)
  assert.ok(state.paths.some((p) => p.path === '/workflow/runtime/tasks/t-goi' && (p.body as { action?: string } | undefined)?.action === 'complete'))
  state.user = { username: 'can-bo-2', roles: ['quay'] }
  assert.equal((await post('/api/tasks/t-goi', { values: {} })).statusCode, 403)
})
