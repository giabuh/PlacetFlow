// SPDX-License-Identifier: Apache-2.0
// "Số ngày, tính từ hai ngày": counted on the server at sending and at a supplement, whatever number was sent.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp, type AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { daysCounted } from '../../workflow/day.ts'
import { leftEmpty, toVariables } from '../../workflow/forms.ts'
import { validateDraft, revisionVariables } from '../assistance.ts'
import type { FormProperty } from '../types.ts'

const from: FormProperty = { id: 'tuNgay', name: 'Từ ngày', type: 'date', required: true, writable: true }
const to: FormProperty = { ...from, id: 'denNgay', name: 'Đến ngày' }
const days: FormProperty = { id: 'soNgay', name: 'Số ngày nghỉ', type: 'long', required: true, writable: true, count: { from: 'tuNgay', to: 'denNgay' } }
const form = [from, to, days]
const values = { tuNgay: '2026-12-25', denNgay: '2026-12-28' } // Friday to Monday

test('both days and the weekend between them are counted, over months, leap days and years', () => {
  for (const [a, b, n] of [['2026-12-25', '2026-12-28', 4], ['2026-12-25', '2026-12-25', 1], ['2028-02-28', '2028-03-01', 3], ['2026-12-31', '2027-01-01', 2]] as const) assert.equal(daysCounted(a, b), n, b)
  for (const [a, b] of [['2026-12-28', '2026-12-25'], ['', '2026-12-25'], ['2026-02-30', '2026-03-01'], [undefined, null]]) assert.equal(daysCounted(a, b), null)
})

test('the number that was sent is not looked at', () => {
  for (const soNgay of [undefined, '', 1, '99', 'bốn']) assert.equal(toVariables(form, { ...values, soNgay }).find((v) => v.name === 'soNgay')!.value, 4, String(soNgay))
  assert.deepEqual(validateDraft(form, { ...values, soNgay: '99' }).values, { ...values, soNgay: 4 })
})

test('what is missing is the date, and dates the wrong way round are named', () => {
  assert.deepEqual(validateDraft(form, { tuNgay: '2026-12-25', soNgay: '3' }).missing, [{ id: 'denNgay', name: 'Đến ngày' }])
  assert.throws(() => validateDraft(form, { soNgay: '3' }, false), /Thiếu "Từ ngày"/)
  assert.throws(() => validateDraft(form, { tuNgay: '2026-12-28', denNgay: '2026-12-25' }), (e: Error & { status?: number }) => e.status === 400 && e.message === '"Đến ngày" phải từ "Từ ngày" trở đi')
  // Two dates that may be left out leave the number out, and whoever decides is told of the dates alone.
  const loose = form.map((p) => ({ ...p, required: false }))
  assert.deepEqual(leftEmpty(loose, {}, { hints: new Map(), money: false }).map((p) => p.id), ['tuNgay', 'denNgay'])
  assert.deepEqual(toVariables(loose, { soNgay: 5 }), [])
})

test('a supplement counts again, also from a date its form does not ask for', () => {
  const previous = { tuNgay: '2026-12-25', denNgay: '2026-12-28', soNgay: 4 }
  const draft = validateDraft([to, days], { denNgay: '2026-12-26', soNgay: '40' }, false, { previous })
  assert.deepEqual(draft.values, { denNgay: '2026-12-26', soNgay: 2 })
  assert.deepEqual(revisionVariables([to, days], previous, draft.values, 'an').filter((v) => ['denNgay', 'soNgay'].includes(v.name)), [{ name: 'denNgay', type: 'string', value: '2026-12-26' }, { name: 'soNgay', type: 'long', value: 2 }])
})

const object = (id: string, value: unknown) => `<dataObject id="${id}"><extensionElements><flowable:value>${JSON.stringify(value).replaceAll('"', '&quot;')}</flowable:value></extensionElements></dataObject>`
async function office(t: TestContext, supplement: string[]) {
  const sent: { name: string; value: unknown }[][] = []
  const xml = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="nghi">${object('dateFields', ['tuNgay', 'denNgay'])}${object('countedFields', { soNgay: { from: 'tuNgay', to: 'denNgay' } })}<startEvent id="start"/></process></definitions>`
  const raw = (ids: string[]) => form.filter((p) => ids.includes(p.id)).map(({ count: _, ...p }) => ({ ...p, type: p.type === 'date' ? 'string' : p.type, readable: true }))
  const task = { id: 't1', name: 'Bổ sung', taskDefinitionKey: 'more', processInstanceId: 'p1', processDefinitionId: 'nghi:1:a', assignee: 'an', createTime: '2026-12-20T00:00:00Z' }
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', verifyUser: async () => ({ id: 'u', username: 'an', name: 'an', roles: [], token: 'user' }) as unknown as AuthUser,
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    gw: async (_t: string, path: string, opts: GwOptions = {}) => {
      if (opts.raw) return xml
      const body = opts.body as { variables: typeof sent[0] } | undefined
      if (opts.method === 'POST' && ['/workflow/runtime/process-instances', '/workflow/runtime/tasks/t1'].includes(path)) { sent.push(body!.variables); return { id: 'p1', processDefinitionId: 'nghi:1:a' } }
      if (path.startsWith('/workflow/form/form-data')) return { processDefinitionId: 'nghi:1:a', formProperties: raw(path.includes('taskId') ? supplement : ['tuNgay', 'denNgay', 'soNgay']) }
      if (path === '/workflow/runtime/tasks/t1') return task
      if (path.endsWith('/variables')) return Object.entries({ initiator: 'an', tuNgay: '2026-12-25', denNgay: '2026-12-28', soNgay: 4 }).map(([name, value]) => ({ name, value }))
      if (path.startsWith('/workflow/repository/process-definitions/nghi') && !path.endsWith('/identitylinks')) return { id: 'nghi:1:a', key: 'nghi', version: 1 }
      if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: 'nghi:1:a', key: 'nghi', version: 1 }] }
      return path === '/data/requests' ? [{ process_instance_id: 'p1' }] : []
    } } as unknown as AppDeps)
  t.after(() => app.close())
  const post = async (url: string, payload: object) => { const res = await app.inject({ method: 'POST', url, payload, headers: { authorization: 'Bearer x' } }); return [res.statusCode, res.body] as const }
  return { post, days: () => sent.at(-1)?.find((v) => v.name === 'soNgay')?.value, sent }
}

test('nobody sends another number: not at the start, not at a supplement, not at one that hides the number', async (t) => {
  const whole = await office(t, ['tuNgay', 'denNgay', 'soNgay'])
  assert.equal((await whole.post('/api/requests', { processId: 'nghi:1:a', values: { ...values, soNgay: 1 } }))[0], 200)
  assert.equal(whole.days(), 4)
  assert.equal((await whole.post('/api/tasks/t1', { values: { ...values, denNgay: '2026-12-31', soNgay: '1' } }))[0], 200)
  assert.equal(whole.days(), 7)
  const [status, text] = await whole.post('/api/requests', { processId: 'nghi:1:a', values: { tuNgay: '2026-12-28', denNgay: '2026-12-25' } })
  assert.deepEqual([status, whole.sent.length], [400, 2], text)

  const part = await office(t, ['denNgay'])
  assert.equal((await part.post('/api/tasks/t1', { values: { denNgay: '2027-01-02' } }))[0], 200)
  assert.equal(part.days(), 9)
  assert.equal((await part.post('/api/tasks/t1', { values: { denNgay: '2026-12-01' } }))[0], 400)
})
