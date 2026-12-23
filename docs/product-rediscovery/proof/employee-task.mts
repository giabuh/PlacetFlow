// SPDX-License-Identifier: Apache-2.0
// Local smoke check. The app's real task routes and engine run in isolation.
// Vite supplies the shell and unrelated APIs. Two browser contexts get different test identities.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { buildApp } from '../../../app/server/index.ts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const web = 'http://127.0.0.1:' + Number(process.env.VITE_PORT || 5191)
const password = randomUUID()
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
const container = docker(
  'run',
  '-d',
  '--rm',
  '-p',
  '127.0.0.1::8080',
  '-e',
  'FLOWABLE_REST_APP_ADMIN_USER_ID=probe',
  '-e',
  'FLOWABLE_REST_APP_ADMIN_PASSWORD=' + password,
  '-e',
  'FLOWABLE_REST_APP_CREATE_DEMO_DEFINITIONS=false',
  '-e',
  'SPRING_DATASOURCE_URL=jdbc:h2:mem:employee;DB_CLOSE_DELAY=-1',
  '-e',
  'SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.h2.Driver',
  'flowable/flowable-rest:7.1.0',
)
try {
  const base = 'http://' + docker('port', container, '8080') + '/flowable-rest/service/'
  const auth = 'Basic ' + Buffer.from('probe:' + password).toString('base64')
  for (let i = 0; i < 90; i++) {
    const status = await fetch(base + 'repository/process-definitions', {
      headers: { authorization: auth },
      signal: AbortSignal.timeout(2500),
    }).catch(() => null)
    if (status?.ok) break
    if (i === 89) throw new Error('Flowable did not become ready')
    await delay(1000)
  }
  async function flow(
    path: string,
    { method = 'GET', body, raw = false }: { method?: string; body?: unknown; raw?: boolean } = {},
  ) {
    const form = body instanceof FormData
    const r = await fetch(base + path, {
      method,
      headers: { authorization: auth, ...(!form && body ? { 'content-type': 'application/json' } : {}) },
      body: form ? body : JSON.stringify(body),
    })
    const str = await r.text()
    if (!r.ok)
      throw Object.assign(new Error(method + ' ' + path + ' ' + r.status + ' ' + str.slice(0, 400)), {
        detail: method + ' -> ' + r.status + ' {}',
      })
    return raw ? str : str ? JSON.parse(str) : null
  }
  const key = 'enroll' + Date.now()
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" xmlns:xsd="http://www.w3.org/2001/XMLSchema" targetNamespace="probe">
<process id="${key}" name="Tiếp nhận học viên" isExecutable="true">
<dataObject id="taskFields" name="taskFields" itemSubjectRef="xsd:string"><extensionElements><flowable:value>{"placement":{"read":["title","phone"],"write":["lop"]}}</flowable:value></extensionElements></dataObject>
<startEvent id="start"><extensionElements>
<flowable:formProperty id="title" name="Học viên" type="string"/>
<flowable:formProperty id="phone" name="Điện thoại" type="string"/>
<flowable:formProperty id="fee" name="Học phí" type="long"/>
</extensionElements></startEvent>
<userTask id="placement" name="Xếp lớp" flowable:candidateGroups="staff"><extensionElements>
<flowable:formProperty id="lop" name="Tên lớp" type="string" required="true"/>
</extensionElements></userTask>
<endEvent id="end"/>
<sequenceFlow id="a" sourceRef="start" targetRef="placement"/>
<sequenceFlow id="b" sourceRef="placement" targetRef="end"/>
</process></definitions>`
  const deploy = new FormData()
  deploy.append('file', new Blob([xml], { type: 'application/xml' }), key + '.bpmn20.xml')
  await flow('repository/deployments', { method: 'POST', body: deploy })
  for (const title of ['TS-001 An', 'TS-002 Bình']) {
    await flow('runtime/process-instances', {
      method: 'POST',
      body: {
        processDefinitionKey: key,
        variables: [
          { name: 'title', type: 'string', value: title },
          { name: 'phone', type: 'string', value: '0900000000' },
          { name: 'fee', type: 'long', value: 91234321 },
          { name: 'initiator', type: 'string', value: 'office' },
        ],
      },
    })
  }
  let revoked = false
  const app = await buildApp({
    logger: false,
    verifyUser: async (header) => ({
      username: header.slice(7),
      name: 'Teacher',
      roles: revoked && header === 'Bearer second' ? [] : ['staff'],
      token: 'probe',
    }),
    bffToken: async () => 'service',
    live: { publish() {} },
    ekgSync: { start() {}, touch() {}, run: async () => ({}) },
    gw: async (t, path, opts = {}) => {
      if (path.startsWith('/workflow/')) return flow(path.slice('/workflow/'.length), opts)
      if (path.startsWith('/data/')) return []
      throw Error(path)
    },
  })
  async function call(who: string, path: string, body?: Record<string, unknown>) {
    const r = await app.inject({
      method: body ? 'POST' : 'GET',
      url: '/api' + path,
      headers: { authorization: 'Bearer ' + who },
      payload: body,
    })
    if (r.statusCode >= 500) console.log(path, r.statusCode, r.body.slice(0, 250))
    assert.doesNotMatch(r.body, /91234321|Học phí|"fee"/)
    return { status: r.statusCode, data: r.json() }
  }
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  try {
    const rows = await call('first', '/tasks')
    assert.equal(rows.status, 200)
    const items = rows.data.filter((t) => t.processKey === key)
    assert.equal(items.length, 2)
    const id = items.find((t) => t.title === 'TS-001 An').id
    const path = '/tasks/' + id
    const response = await call('first', path)
    console.log(
      'real Flowable',
      items[0].processDefinitionId,
      items.length,
      response.status,
      response.data.mode,
      response.data.details?.map((f) => f.id),
    )
    assert.equal(response.data.mode, 'staff')
    assert.equal((await call('first', path, { values: { lop: 'A1', fee: 1 } })).status, 400)
    async function open(who: string) {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
      p.setDefaultTimeout(10000)
      await p.exposeFunction('getEmployeeTask', (path, body) => call(who, path, body))
      await p.route('**/dev/api.mock.ts*', async (r) => {
        const resp = await r.fetch()
        const src = (await resp.text()).replace(
          'export async function api(path, options) {',
          `export async function api(path, options) {
   if(path==='/tasks'||path.startsWith('/tasks/')){
    const reply=await window.getEmployeeTask(path,options?.body)
    if(reply.status>=400)throw Object.assign(new Error(reply.data.message),{status:reply.status,body:reply.data})
    return reply.data
   }`,
        )
        await r.fulfill({ response: resp, body: src })
      })
      await p.goto(web + '/?instant#/viec?quy-trinh=' + key)
      await p.locator('#open-' + id).click()
      await p.locator('#f-lop').fill('A1')
      const text = await p.locator('body').innerText()
      assert.match(text, /TS-001 An/)
      assert.doesNotMatch(text, /91234321|Học phí|TS-002 Bình/)
      return p
    }
    const first = await open('first'),
      second = await open('second')
    revoked = true
    const denied = await call('second', path)
    assert.equal(denied.status, 403)
    assert.doesNotMatch(JSON.stringify(denied.data), /TS-001|0900000000/)
    await second.locator('#f-lop').press('Enter')
    await second.locator('#viec-list').waitFor()
    await second
      .locator('#viec-list')
      .getByText(/Không có hồ sơ nào đang chờ bạn/)
      .waitFor()
    assert.doesNotMatch(await second.locator('body').innerText(), /0900000000|TS-001|TS-002/)
    console.log('second session denied after revocation')
    await first.locator('#f-lop').press('Enter')
    await first.locator('#viec-list').waitFor()
    await first.locator('#open-' + items.find((t) => t.id !== id).id).waitFor()
    assert.equal(await first.locator('#open-' + id).count(), 0)
    assert.equal((await call('first', path)).status, 404)
    console.log('first session completed, queue refreshed, stale read 404')
  } finally {
    await browser.close()
    await app.close()
  }
} finally {
  docker('stop', container)
}
