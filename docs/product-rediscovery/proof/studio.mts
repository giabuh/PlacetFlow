// SPDX-License-Identifier: Apache-2.0
// Invoked by studio.sh. Use the real app and Hub modules with synthetic identities.
import { setTimeout as delay } from 'node:timers/promises'
import { createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { cashier, insertPayment, removePayment, paymentPage } from '../../../app/server/studio/enrollment/payment.ts'
import { buildApp } from '../../../app/server/index.ts'
import { makeEnv, login, call as hub } from '../../../hub/test/helpers.ts'
import { readZip } from '../../../app/web/src/features/canvas/model/zip-read.ts'
import assert from 'node:assert/strict'
const read = (p: string) => readFileSync(p, 'utf8').trim()
const dir = process.env.STUDIO_TEST_DIR
assert.ok(dir, 'Use studio.sh to create disposable services.')
const flow = 'http://' + read(dir + '/engine') + '/flowable-rest/service'
const db = 'http://' + read(dir + '/db')
const auth = 'Basic ' + Buffer.from('probe:' + read(dir + '/pw')).toString('base64')
for (let n = 0; n < 120; n++) {
  const ready = await fetch(flow + '/repository/process-definitions', {
    headers: { Authorization: auth },
    signal: AbortSignal.timeout(2000),
  })
    .then((r) => r.ok)
    .catch(() => false)
  if (ready) break
  if (n === 119) throw new Error('Flowable did not become ready')
  await delay(1000)
}
const admin = '/admin/studio'
let baseline = false
let workflowCalls = 0
let aiCalls = 0
let cashierMoved = false
function reader(user) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const text = encode({alg:'HS256',typ:'JWT'})+'.'+encode({role:'app_user',preferred_username:user})
  return 'Bearer '+text+'.'+createHmac('sha256',read(dir+'/pw')).update(text).digest('base64url')
}
let deployments = 0
let interrupt = ''
let afterDirectoryRead
const app = await buildApp({
  logger: false,
  chat: async () => {
    aiCalls++
    const proposal = {heading:'Xếp lớp',button:'Lưu lớp',classLabel:'Tên lớp',sessionsLabel:'Số buổi',afterSubmit:'tasks',explanation:'Về việc cần làm.'}
    return {tool_calls:[{function:{name:'suggest_placement',arguments:JSON.stringify(proposal)}}]}
  },
  verifyUser: async (h) => {
    const id = h.slice(7)
    return {
      id,
      username: id, token: id,
      name: id,
      roles: id === 'team-a' || id === 'team-b' ? [id] : id === 'teacher' ? ['sinh-vien'] : id === 'phong-a' ? [cashierMoved?'other':'phong-a'] : id === 'outsider' ? ['other'] : id === 'ctsv' ? ['ctsv'] : ['ctsv', 'quan-tri-quy-trinh'],
    }
  },
  bffToken: async () => 'svc',
  live: { publish() {} },
  ekgSync: { start() {}, touch() {}, run: async () => ({}) },
  gw: async (t, path, { method = 'GET', body, raw, prefer, form } = {}) => {
    const engine = path.startsWith('/workflow/')
    if (path.startsWith('/data/requests?')) {
      const r = await fetch(db+path.slice(5),{headers:{Authorization:reader(t)}})
      assert.ok(r.ok)
      return r.json()
    }
    if (baseline && path==='/workflow/query/historic-process-instances') throw Error('batch unavailable')
    if (engine) workflowCalls++
    if (!engine && !/^\/data\/(studio_|rpc\/studio_|vai_tro)/.test(path)) return []
    const deploying = method === 'POST' && path.startsWith('/workflow/repository/deployments?')
    if (deploying && interrupt === 'before') { interrupt = ''; throw new Error('connection lost before upload') }
    if (deploying) deployments++
    const url = engine ? flow + path.slice(9) : db + path.slice(5)
    const res = await fetch(url, {
      method,
      headers: {
        ...(engine ? { Authorization: auth } : { Prefer: prefer || 'return=representation' }),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form ?? JSON.stringify(body),
    })
    const s = await res.text()
    if (!res.ok) {
      console.error(path, res.status, s.slice(0, 290))
      throw Object.assign(new Error(path), { detail: method + ' -> ' + res.status + ' {}' })
    }
    if (deploying && interrupt === 'after') { interrupt = ''; throw new Error('deployment response lost') }
    if (afterDirectoryRead && path.startsWith('/data/studio_student?')) {
      const change = afterDirectoryRead
      afterDirectoryRead = undefined
      await change()
    }
    return raw ? s : s ? JSON.parse(s) : null
  },
})
async function call(path, body, user = 'admin', expected = 200) {
  const r = await app.inject({
    url: '/api' + path,
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + user },
    payload: body,
  })
  if (r.statusCode !== expected) console.error(path, r.statusCode, r.body.slice(0, 300))
  assert.equal(r.statusCode, expected)
  return r.json()
}
async function measureRequests(processDefinitionId) {
  // Two forged rows point at someone else's process. The final row belongs to a different RLS owner.
  const rows = []
  for (let i=0;i<51;i++) {
    const variables = [{name:'initiator',value:i<2?'other':'bench'},{name:'title',value:'Test '+i}]
    const r = await fetch(flow+'/runtime/process-instances',{method:'POST',headers:{Authorization:auth,'Content-Type':'application/json'},
      body:JSON.stringify({processDefinitionId,variables})})
    assert.ok(r.ok)
    rows.push({owner:i===50?'hidden':'bench',process_instance_id:(await r.json()).id,process_key:'bench',title:'Row '+i,
      created_at:new Date(Date.UTC(2026,0,1,0,i)).toISOString()})
  }
  const insert = await fetch(db+'/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(rows)})
  assert.ok(insert.ok)
  const samples = {single:[],batch:[]}
  let expected
  for(let i=0;i<7;i++) for (const mode of i%2?['batch','single']:['single','batch']) {
    baseline = mode==='single'
    workflowCalls = 0
    const start = performance.now()
    const result = await call('/requests',undefined,'bench')
    const duration = performance.now()-start
    assert.deepEqual(result.map(r=>r.title),rows.slice(2,50).map((_,i)=>'Test '+(49-i)))
    expected ??= result
    assert.deepEqual(result,expected)
    // One read of the definition the 48 cases share, for their own words, on top of what each case needs.
    assert.equal(workflowCalls,baseline?149:50)
    if(i) samples[mode].push(+duration.toFixed(1))
  }
  baseline=false
  console.log('Fastify /requests, 50 rows, 48 visible, 149 vs 50 engine requests, ms',JSON.stringify(samples))
}
async function check() {
  await call(admin, {}, 'ctsv', 403)
  const original = await call(admin, {})
  const path = admin + '/' + original.id
  console.log('draft', original.id, (await call(admin)).length)
  await call(path, undefined, 'other', 404)
  const bind = (source) => {
    source.graph.process.starters = ['ctsv']
    source.graph.process.managers = ['ctsv']
    source.graph.nodes[1].props.groups = ['ctsv']
    source.connection = 'local'
    return source
  }
  const draft = bind(original.source)
  draft.graph.groups = [{ id: 'g1', name: 'Hướng dẫn', nodes: ['start', 'placement'], collapsed: false, auto: false }]
  const saved = await call(path + '/save', { revision: 1, source: draft })
  assert.deepEqual((await call(path)).source, draft)
  await call(path + '/save', { revision: 1, source: draft }, 'admin', 409)
  const impact = (source, revision = 2, user = 'admin', status = 200) =>
    call(path + '/impact', { source, revision }, user, status)
  await impact(draft, 1, 'admin', 409)
  await impact(draft, 2, 'other', 404)
  await impact(draft, 2, 'ctsv', 403)
  assert.equal((await impact(draft)).blocked, false)
  const suggest = {revision:2,base:null,source:draft,goal:'mobile'}
  await call(path+'/suggest',suggest,'ctsv',403)
  await call(path+'/suggest',{...suggest,revision:1},'admin',409)
  assert.equal(aiCalls,0)
  const proposed = await call(path+'/suggest',suggest)
  assert.equal(proposed.proposal.button,'Lưu lớp')
  assert.equal(aiCalls,1)
  assert.deepEqual((await call(path)).source,draft)
  console.log('Model stub only reached after role and revision checks. Ignoring suggestion leaves persisted draft unchanged.')
  const rel = await call(path + '/publish', { revision: 2 })
  console.log('v1', rel)
  const intake = '/studio/' + original.id
  const payload = { revision: 2, request: crypto.randomUUID(), name: 'Học viên An', phone: '0900000000', fee: 91234321 }
  await call(intake + '/enroll', payload, 'outsider', 404)
  for (const action of ['/students', '/enroll']) {
    await call(intake + action, { ...payload, revision: 1 }, 'outsider', 404)
    await call(intake + action, {}, 'outsider', 404)
    await call('/studio/' + crypto.randomUUID() + action, payload, 'ctsv', 404)
    await call(intake + action, { ...payload, revision: 1 }, 'ctsv', 409)
  }
  const first = await call(intake + '/enroll', payload, 'ctsv')
  assert.equal((await call(intake + '/enroll', payload, 'ctsv')).id, first.id)
  const items = async () => await call('/tasks', undefined, 'ctsv')
  const getTask = async (run) => {
    const task = (await items()).find((t) => t.title?.includes(run.id.slice(0, 8)))
    assert.ok(task)
    const detail = await call('/tasks/' + task.id, undefined, 'ctsv')
    assert.doesNotMatch(JSON.stringify(detail), /91234321|Học phí/)
    return detail
  }
  const old = await getTask(first)
  const denied = await call('/tasks/' + old.id, undefined, 'outsider', 403)
  assert.doesNotMatch(JSON.stringify(denied), /91234321|0900000000|Học viên An/)
  await call('/tasks/' + old.id, { values: { lop: 'A1', soBuoi: '3', fee: 1 } }, 'ctsv', 400)
  console.log('Outsider GET 403 (no student name, phone or fee). Unauthorized field POST 400.')
  assert.equal(old.processDefinitionId, rel.definition)
  const broken = structuredClone(draft)
  broken.graph.nodes[0].props.fields.splice(1, 1)
  const missing = await impact(broken)
  assert.equal(missing.blocked, true)
  assert.deepEqual(missing.findings.map((f) => f.audience), ['intake', 'placement'])
  assert.equal((await call(path)).revision, 2)
  assert.deepEqual((await call('/studio', undefined, 'outsider')), [])
  assert.deepEqual((await call('/studio', undefined, 'ctsv'))[0].labels, { title: 'Học viên', phone: 'Điện thoại', fee: 'Học phí' })
  draft.graph.nodes[0].props.fields[1].name = 'Số liên hệ'
  draft.graph.nodes[1].props.fields[0].name = 'Lớp đăng ký'
  draft.page.captions = { lop: 'Nhóm học' }
  draft.page.order.reverse()
  draft.page.afterSubmit = 'workbench'
  draft.page.heading = 'Chọn lịch học'
  draft.page.layout = { palette:'teal',columns: 1, density: 'compact', notes: [{ section: 'form', text: 'Kiểm tra tên lớp', style: 'accent' }] }
  const report = await impact(draft)
  assert.equal(report.active, 2)
  assert.equal(report.blocked, false)
  assert.equal(report.findings.filter((f) => f.target === 'field-phone').length, 2)
  assert.ok(report.findings.some((f) => f.level === 'preserved' && f.target === 'caption-lop'))
  await call(path + '/save', { revision: 2, source: draft })
  assert.equal((await call('/studio', undefined, 'ctsv'))[0].labels.phone, 'Điện thoại')
  // Change the live release after the directory read but before its result reaches the browser.
  let rel2
  afterDirectoryRead = async () => { rel2 = await call(path + '/publish', { revision: 3 }) }
  const discarded = await call(intake + '/students', payload, 'ctsv', 404)
  assert.ok(rel2)
  assert.ok(!JSON.stringify(discarded).includes(payload.name))
  console.log('v2', rel2)
  await call(intake + '/enroll', { ...payload, request: crypto.randomUUID() }, 'ctsv', 409)
  const enroll = (extra = {}) => ({ ...payload, revision: 3, request: crypto.randomUUID(), ...extra })
  await call(intake + '/enroll', enroll({ name: 'Học viên Bình', create: true }), 'ctsv')
  assert.equal((await call(intake + '/students', enroll(), 'ctsv')).length, 2)
  await call(intake + '/enroll', enroll(), 'ctsv', 409)
  const next = await call(intake + '/enroll', enroll({ student: first.student }), 'ctsv')
  assert.notEqual(next.id, first.id)
  assert.equal(next.student, first.student)
  const current = await getTask(next)
  assert.equal(current.processDefinitionId, rel2.definition)
  assert.deepEqual(current.page.order, ['soBuoi', 'lop'])
  assert.deepEqual(current.page.layout, draft.page.layout)
  assert.equal(current.page.afterSubmit, 'workbench')
  assert.equal(old.page.afterSubmit, undefined)
  assert.equal((await getTask(first)).page.layout, undefined)
  assert.equal((await call('/studio', undefined, 'ctsv'))[0].labels.phone, 'Số liên hệ')
  assert.equal(current.form.find((f) => f.id === 'lop').name, 'Nhóm học')
  assert.equal((await getTask(first)).form.find((f) => f.id === 'lop').name, 'Tên lớp')
  console.log('Impact review passed for missing shared input, private draft, active labels and pinned task captions.')
  assert.deepEqual((await getTask(first)).page.order, ['lop', 'soBuoi'])
  const done = async (t) => call('/tasks/' + t.id, { values: { lop: 'A1', soBuoi: '3' } }, 'ctsv')
  const partial = structuredClone(draft)
  partial.graph.nodes.splice(1, 1)
  partial.graph.edges = []
  partial.graph.groups = []
  partial.graph.process.starters = ['phong-a']
  partial.connection = null
  partial.page.mobileOrder = ['lop', 'soBuoi']
  partial.page.heading = 'Bản riêng'
  await call(path + '/save', { base: 3, revision: 3, source: partial })
  const pub = { revision: 4, base: 3, scope: 'mobile' }
  assert.equal((await impact(partial, 4)).blocked, true)
  await call(path + '/publish', { ...pub, scope: 'all' }, 'admin', 400)
  await call(path + '/publish', { ...pub, base: 2 }, 'admin', 409)
  const incompatible = structuredClone(partial)
  incompatible.page.action = 'draft.new'
  assert.ok((await call(path + '/impact', { ...pub, scope: 'page', source: incompatible })).blocked)
  const mobile = await call(path + '/impact', { ...pub, source: partial })
  assert.equal(mobile.blocked, false)
  assert.equal(mobile.groups.intake, 'ctsv')
  assert.ok(mobile.findings.some(f => f.target === 'mobile'))
  const before = deployments
  interrupt = 'after'
  const publish = () => app.inject({ url: '/api' + path + '/publish', method: 'POST', headers: { authorization: 'Bearer admin' }, payload: pub })
  const results = await Promise.all([publish(), publish()])
  assert.deepEqual(results.map(r => r.statusCode).sort(), [409, 502])
  assert.equal(deployments, before + 1)
  assert.equal((await call(path)).active, 3)
  await call(path + '/releases', undefined, 'other', 404)
  const history = await call(path + '/releases')
  assert.equal(history.pending.scope, 'mobile')
  assert.equal(history.releases.length, 2)
  assert.ok(!history.releases[0].source)
  const retry = { ...pub, token: history.pending.token }
  await call(path + '/save', { revision: 4, source: draft }, 'admin', 409)
  await call(path + '/recover', { ...retry, token: crypto.randomUUID() }, 'admin', 409)
  const recovered = await call(path + '/recover', retry)
  await call(path + '/recover', retry, 'admin', 409)
  assert.equal(deployments, before + 1)
  const newTask = async (revision) => getTask(await call(intake + '/enroll', enroll({ revision, student: first.student }), 'ctsv'))
  const onMobile = await newTask(4)
  assert.equal(onMobile.processDefinitionId, recovered.definition)
  assert.deepEqual(onMobile.page, { ...current.page, mobileOrder: partial.page.mobileOrder })
  assert.deepEqual((await call(path)).source, partial)
  await done(current)
  await done(old)
  await call(path + '/save', { revision: 4, source: partial })
  await call(path + '/publish', { revision: 5, base: 4, scope: 'page' })
  const onPage = await newTask(5)
  assert.deepEqual(onPage.page, partial.page)
  assert.equal((await call(path + '/releases')).releases[0].scope, 'page')
  const rollback = { revision: 5, target: 3, base: 5 }
  await call(path + '/rollback', { ...rollback, target: 99 }, 'admin', 404)
  await call(path + '/rollback', rollback)
  await call(path + '/rollback', rollback, 'admin', 409)
  await call(intake + '/enroll', enroll({ revision: 5, student: first.student }), 'ctsv', 409)
  const rolled = await newTask(3)
  assert.equal(rolled.processDefinitionId, rel2.definition)
  assert.deepEqual(rolled.page, current.page)
  await done(rolled)
  await done(onPage)
  await done(onMobile)
  assert.deepEqual((await call(path)).source, partial)
  await call(path + '/save', { revision: 6, source: draft })
  interrupt = 'before'
  const lost = { revision: 7, base: 3 }
  await call(path + '/publish', lost, 'admin', 502)
  const cancel = { ...lost, token: (await call(path + '/releases')).pending.token }
  await call(path + '/recover', cancel, 'admin', 409)
  await call(path + '/cancel', cancel)
  await call(path + '/recover', cancel, 'admin', 409)
  assert.equal((await call(path)).active, 3)
  assert.equal((await call(path + '/publish', { revision: 8, base: 3 })).active, 8)
  console.log('Isolated releases, competing publishers, interrupted deployment, recovery, cancellation, rollback and pinned tasks passed.')
  const m = await call(path + '/export')
  assert.doesNotMatch(JSON.stringify(m), /ctsv|0900000000|91234321|Học viên An/)
  const env = await makeEnv()
  const author = await login(env, 1, 'author')
  const reviewer = await login(env, 9, 'reviewer')
  const body = {
    kind: 'pack',
    slug: m.id,
    version: m.version,
    tags: ['khac'],
    files: [{ name: 'application.json', content: JSON.stringify(m) }],
  }
  const preview = await hub<{ ok: boolean }>(env, 'POST', '/api/upload/check', { cookie: author, body })
  assert.equal(preview.json.ok, true, preview.text)
  const upload = await hub<{ id: string }>(env, 'POST', '/api/upload', { cookie: author, body })
  assert.equal(upload.status, 201, upload.text)
  const download = '/api/packs/' + m.id + '/' + m.version + '/download'
  assert.equal((await hub(env, 'GET', download)).status, 404)
  assert.equal((await hub(env, 'POST', '/api/review/' + upload.json.id + '/approve', { cookie: reviewer, body: {} })).status, 200)
  const archive = await hub(env, 'GET', download)
  assert.equal(archive.status, 200)
  const [file] = await readZip(archive.raw, true)
  assert.deepEqual(JSON.parse(file.content), m)
  const copy = await call(admin, { manifest: JSON.parse(file.content) }, 'other')
  assert.equal(copy.active, null)
  assert.equal(copy.source.connection, null)
  assert.deepEqual(copy.source.graph.process.managers, [])
  assert.equal(copy.source.graph.process.starters, null)
  assert.equal(copy.source.graph.nodes[1].props.groups, null)
  const second = admin + '/' + copy.id
  await call(second + '/publish', { revision: 1 }, 'other', 400)
  assert.equal(
    (await call('/studio', undefined, 'ctsv')).some((t) => t.id === copy.id),
    false,
  )
  await call(second + '/save', { revision: 1, source: bind(copy.source) }, 'other')
  const rel3 = await call(second + '/publish', { revision: 2 }, 'other')
  console.log('imported', rel3)
  assert.deepEqual(await call('/studio/' + copy.id + '/students', payload, 'ctsv'), [])
  const third = await call('/studio/' + copy.id + '/enroll', { ...payload, request: crypto.randomUUID() }, 'ctsv')
  const importedTask = await getTask(third)
  assert.deepEqual(importedTask.page, current.page)
  await done(importedTask)
  // Transfer the intake role on the imported app. Existing handlers do not inherit reception rights.
  copy.source.graph.process.starters = ['phong-a']
  await call(second + '/save', { revision: 2, base: 2, source: copy.source }, 'other')
  await call(second + '/publish', { revision: 3, base: 2 }, 'other')
  assert.equal((await call('/studio', undefined, 'ctsv')).some(item => item.id === copy.id), false)
  assert.equal((await call('/studio', undefined, 'phong-a'))[0].id, copy.id)
  for (const revision of [2, 3]) {
    for (const action of ['students', 'enroll']) {
      const denied = await call('/studio/' + copy.id + '/' + action, { ...payload, revision }, 'ctsv', 404)
      assert.doesNotMatch(JSON.stringify(denied), /0900000000|91234321|Học viên An/)
    }
  }
  const authorized = await call('/studio/' + copy.id + '/students', { revision: 3, phone: payload.phone }, 'phong-a')
  assert.deepEqual(authorized, [{ id: third.student, name: payload.name }])
  console.log('Reception handover, direct access after revocation and in-flight release switch passed.')
  const guestAdmin = path + '/guest'
  const config = { heading: 'Chọn khóa học', courses: ['Vẽ cơ bản', 'Màu nước'] }
  const open = { revision: 8, base: 8, previous: null, page: config }
  await call(guestAdmin, open, 'ctsv', 403)
  await call(guestAdmin, open, 'other', 404)
  await call(guestAdmin, { ...open, page: { ...config, courses: [] } }, 'admin', 400)
  const publicCall = async (page, body = undefined, status = 200) => {
    const response = await app.inject({ url: '/public/ghi-danh/' + page, method: body ? 'POST' : 'GET', payload: body })
    assert.equal(response.statusCode, status, response.body)
    assert.match(response.headers['cache-control'], /no-store/)
    return response.json()
  }
  await publicCall(original.id, undefined, 404)
  const shared = (await call(guestAdmin, open)).page
  assert.deepEqual(await publicCall(shared.id), config)
  if (process.env.GUEST_BROWSER === '1') {
    // Serve the built files through Fastify without binding an unauthenticated test server.
    const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      page.setDefaultTimeout(8000)
      const requested: string[] = []
      await page.route('**/*', async route => {
        const req = route.request()
        const { pathname } = new URL(req.url())
        requested.push(pathname)
        const response = await app.inject({ method: req.method(), url: pathname,
          ...(req.method() === 'POST' ? { payload: req.postDataJSON() } : {}) })
        await route.fulfill({ status: response.statusCode, contentType: response.headers['content-type'], body: response.rawPayload })
      })
      await page.goto('http://127.0.0.1/ghi-danh/' + shared.id)
      await page.getByLabel('Vẽ cơ bản').check()
      await page.getByLabel('Họ và tên').fill('Khách thử')
      await page.getByLabel('Số điện thoại').fill('0912345678')
      await page.getByRole('button', { name: 'Gửi yêu cầu' }).click()
      await page.getByText('Đã nhận yêu cầu').waitFor()
      assert.ok(requested.every(path => !/^\/(api|auth|public\/dich-vu)\//.test(path)))
      const [entry] = await call(intake + '/interests', { revision: 8 }, 'ctsv')
      assert.equal(entry.name, 'Khách thử')
      await call(intake + '/dismiss', { revision: 8, interest: entry.id }, 'ctsv')
      console.log('Built guest UI to Fastify, PostgREST and PostgreSQL passed.')
    } finally { await browser.close() }
  }
  await call(guestAdmin, open, 'admin', 409)
  assert.deepEqual((await call(guestAdmin)).page, shared)
  assert.doesNotMatch(JSON.stringify(await call(path + '/export')), /Màu nước/)
  const interest = { name: 'Học viên An', phone: '0900 000 000', request: crypto.randomUUID(), course: 'Màu nước' }
  for (const extra of [{ fee: 1 }, { student: first.student }, { course: 'Lớp khác' }])
    await publicCall(shared.id, { ...interest, ...extra }, 400)
  for (let i=0;i<2;i++) assert.deepEqual(await publicCall(shared.id, interest), { received: true })
  const inbox = () => call(intake + '/interests', { revision: 8 }, 'ctsv')
  await call(intake + '/interests', { revision: 8 }, 'outsider', 404)
  const rows = await inbox()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].phone, payload.phone)
  await call(guestAdmin, { ...open, previous: shared.id, page: null })
  await publicCall(shared.id, undefined, 404)
  await publicCall(shared.id, interest, 404)
  const accept = { ...payload, revision: 8, student: first.student, interest: rows[0].id, request: crypto.randomUUID() }
  await call(intake + '/enroll', { ...accept, phone: '0987654321' }, 'ctsv', 409)
  const accepted = await call(intake + '/enroll', accept, 'ctsv')
  assert.equal((await call(intake + '/enroll', accept, 'ctsv')).run, accepted.run)
  await call(intake + '/enroll', { ...accept, request: crypto.randomUUID() }, 'ctsv', 409)
  assert.deepEqual(await inbox(), [])
  const placed = await getTask(accepted)
  assert.match(JSON.stringify(placed), /Màu nước/)
  await done(placed)
  const again = (await call(guestAdmin, open)).page
  assert.notEqual(again.id, shared.id)
  await publicCall(again.id, interest)
  const dismiss = { revision: 8, interest: (await inbox())[0].id }
  await call(intake + '/dismiss', dismiss, 'outsider', 404)
  await call(intake + '/dismiss', dismiss, 'ctsv')
  assert.deepEqual(await inbox(), [])
  await call(path + '/rollback', { revision: 8, target: 3, base: 8 })
  await publicCall(again.id, undefined, 404)
  await call(path + '/rollback', { revision: 9, target: 8, base: 3 })
  await publicCall(again.id, interest, 404)
  assert.deepEqual(await call(guestAdmin), { active: 8, page: null, preset: config })
  console.log('Guest publication, projection, retry, closure, handoff to placement, dismissal and rollback passed.')
  const customer = crypto.randomUUID()
  const password = 'secret-for-test-123'
  const publishGate = access => call(guestAdmin, { ...open, revision: 10, access })
  const revoke = previous => call(guestAdmin, { ...open, revision: 10, page: null, previous })
  let visitor = 1
  const gatePost = async (id, data, session, status) => {
    const response = await app.inject({ remoteAddress: '192.0.2.' + visitor, method: 'POST', url: '/public/ghi-danh/' + id,
      headers: session ? { 'x-intake-session': session } : {}, payload: data })
    assert.equal(response.statusCode,status,response.body)
    return response.json()
  }
  for (const mode of ['link','password','otp','customer']) {
    visitor++
    const access = { mode, minutes: 10, ...(mode==='customer' ? {recipient:customer} : mode==='password' ? {password} : {}) }
    const { page, secret } = await publishGate(access)
    assert.equal(page.mode,mode)
    const detail = await call(guestAdmin)
    assert.ok(!('secret' in detail) && !('verifier' in detail.page))
    assert.deepEqual(await publicCall(page.id), {mode})
    const body = { ...interest, request: crypto.randomUUID() }
    await gatePost(page.id,body,null,403)
    const accountPath = '/studio/customer/' + page.id
    let session
    if (mode === 'customer') {
      await call(accountPath, undefined, 'outsider', 403)
      await call(accountPath, body, 'outsider', 403)
      assert.deepEqual(await call(accountPath, undefined, customer),config)
      await call(accountPath,body,customer)
      const history = await call('/studio/mine',undefined,customer)
      assert.equal(history.items.length,1)
      const entry = history.items[0]
      assert.equal(entry.state,'received')
      assert.equal(entry.heading,config.heading)
      assert.deepEqual((await call('/studio/mine',undefined,'outsider')).items,[])
      const tracking = '/studio/mine/' + entry.id
      await call(tracking, undefined, 'outsider',404)
      const record = await call(intake + '/enroll', { ...accept,interest:entry.id,request:crypto.randomUUID() }, 'ctsv')
      assert.equal((await call(tracking,undefined,customer)).state,'placement')
      await done(await getTask(record))
      const finished = await call(tracking, undefined, customer)
      assert.equal(finished.state,'placed')
      assert.deepEqual(Object.keys(finished).sort(),['course','heading','id','received','revision','state'])
      assert.doesNotMatch(JSON.stringify(finished),/0900000000|91234321|Học viên An/)
      console.log('Account-only history, isolated progress, placement and completion passed.')
    } else {
      const unlock = (secret,status=200) => publicCall(page.id + '/unlock',{secret},status)
      await unlock('wrong',403)
      const opened = await unlock(secret ?? password)
      assert.deepEqual(opened.form,config)
      session = opened.session
      if (mode==='otp') await unlock(secret,404)
      await gatePost(page.id,body,session,200)
      await gatePost(page.id,body,session,200)
      if (mode==='otp') await gatePost(page.id,{...body,request:crypto.randomUUID()},session,404)
    }
    await revoke(page.id)
    await publicCall(page.id,undefined,404)
    if (mode==='customer') await call(accountPath,body,customer,404)
    else await gatePost(page.id,body,session,404)
  }
  const limited = await publishGate({mode:'password',minutes:1,password})
  const temporary = await publicCall(limited.page.id + '/unlock',{secret:password})
  const expire = await fetch(db + '/studio_guest_page?id=eq.' + limited.page.id, { method:'PATCH',
    headers: { 'Content-Type':'application/json' }, body: JSON.stringify({ expires:'2000-01-01T00:00:00Z' }) })
  assert.ok(expire.ok)
  await publicCall(limited.page.id,undefined,404)
  await gatePost(limited.page.id,interest,temporary.session,404)
  await revoke(limited.page.id)
  console.log('Private link, password, OTP, customer, stale grants, expiry and revocation passed.')
  const paid = structuredClone(draft)
  paid.graph.nodes.find(n => n.id === 'placement').props.groups = ['sinh-vien']
  assert.ok(insertPayment(paid.graph))
  paid.payment = { ...paymentPage(),child:true }
  cashier(paid.graph).props.groups = ['phong-a']
  await call(path + '/save', { revision: 10, source: paid })
  await call(path + '/publish', { revision: 11, base: 8 })
  const paidLink = await call(guestAdmin, { ...open, revision: 11, base: 11, access: { mode:'customer', minutes:10, recipient: customer } })
  await call('/studio/customer/' + paidLink.page.id, { ...interest, request:crypto.randomUUID() },customer)
  const studentRequest = (await call('/studio/mine',undefined,customer)).items.find(i => i.revision === 11)
  const follow = () => call('/studio/mine/' + studentRequest.id,undefined,customer)
  const paidRun = await call(intake + '/enroll', { ...accept, revision:11, interest:studentRequest.id, request:crypto.randomUUID() },'ctsv')
  const assigned = async (user, run = paidRun) => (await call('/tasks',undefined,user)).find(t => t.title?.includes(run.id.slice(0,8)))
  assert.equal(await assigned('teacher'),undefined)
  assert.equal((await follow()).state,'processing')
  const bill = await assigned('phong-a')
  const route = '/tasks/' + bill.id
  await call(route,undefined,'teacher',403)
  await call(route,undefined,'ctsv',403)
  cashierMoved = true
  assert.equal(await assigned('phong-a'),undefined)
  await call(route,undefined,'phong-a',403)
  await call(route,{values:{receipt:'PT-007'}},'phong-a',403)
  cashierMoved = false
  const invoice = await call(route,undefined,'phong-a')
  assert.equal(invoice.details.find(d => d.id === 'fee').value.replace(/[^0-9]/g,''),'91234321')
  assert.doesNotMatch(JSON.stringify(invoice),/0900000000/)
  assert.equal(invoice.page.button,paid.payment.button)
  assert.ok(invoice.processDefinitionId.startsWith('pfsub-'))
  assert.equal(invoice.page.child,true)
  await call(route,{values:{fee:'1', receipt:'PT-007'}},'phong-a',400)
  await call(route,{values:{}},'phong-a',400)
  const direct = structuredClone(paid)
  assert.ok(removePayment(direct.graph))
  direct.page.heading = 'Xếp lớp mới'
  const missingPayment = await call(path + '/impact',{revision:11,base:11,scope:'all',source:direct})
  assert.equal(missingPayment.findings.filter(f => f.level === 'block' && f.target === 'payment-links').length,3)
  await call(path + '/save',{revision:11,source:direct})
  await call(path + '/publish',{revision:12,base:11},'admin',400)
  delete direct.payment
  await call(path + '/save',{revision:12,source:direct})
  await call(path + '/publish',{revision:13,base:11})
  const compare = path + '/migration-preview'
  const fromChild = {revision:13,base:13,target:11}
  await call(compare,{...fromChild,base:11},'admin',409)
  await call(compare,fromChild,'teacher',403)
  const comparison = await call(compare,fromChild)
  assert.equal(comparison.blocked,true)
  assert.equal(comparison.total,1)
  assert.match(comparison.rows[0].reason,/tương ứng/)
  assert.doesNotMatch(JSON.stringify(comparison),/91234321|0900000000/)
  const immediate = await call(intake + '/enroll',{ ...payload,revision:13,request:crypto.randomUUID(),student:first.student },'ctsv')
  const directPage = (await call('/tasks/' + (await assigned('teacher',immediate)).id,undefined,'teacher')).page
  assert.equal(directPage.heading,direct.page.heading)
  assert.deepEqual(directPage.layout,paid.page.layout)
  await call(route,{values:{receipt:'PT-007'}},'phong-a')
  const afterReceipt = await call(compare,fromChild)
  assert.equal(afterReceipt.blocked,true)
  assert.match(afterReceipt.rows[0].reason,/luồng con/)
  assert.doesNotMatch(JSON.stringify(afterReceipt),/PT-007/)
  const teaching = '/tasks/' + (await assigned('teacher')).id
  const classTask = await call(teaching,undefined,'teacher')
  assert.equal(classTask.page.heading,paid.page.heading)
  assert.ok(!classTask.details.some(d => d.id === 'fee' || d.id === 'receipt'))
  assert.doesNotMatch(JSON.stringify(classTask),/91234321|PT-007|Số phiếu thu/)
  assert.equal((await follow()).state,'placement')
  await call(teaching,{values:{lop:'A1',soBuoi:'3'}},'teacher')
  const variablesResponse = await fetch(flow+'/history/historic-variable-instances?processInstanceId='+paidRun.run+'&size=1000',
    { headers:{ Authorization:auth } })
  assert.ok(variablesResponse.ok)
  const returned = (await variablesResponse.json()).data.map(entry => entry.variable)
  assert.equal(returned.find(v => v.name==='lop')?.value,'A1')
  assert.ok(!returned.some(v => v.name === 'receipt'))
  const tracked = await follow()
  assert.equal(tracked.state,'placed')
  assert.doesNotMatch(JSON.stringify(tracked),/91234321|PT-007|0900000000/)
  await call(path + '/rollback',{revision:13,target:11,base:13})
  const rolledBack = await call(intake+'/enroll',{...payload,revision:11,request:crypto.randomUUID(),student:first.student},'ctsv')
  assert.ok(await assigned('phong-a',rolledBack))
  assert.equal((await follow()).state,'placed')
  assert.equal((await call(compare,{revision:14,base:11,target:13})).blocked,true)
  if (process.env.GUEST_BROWSER==='1') {
    const {externalPage} = await import('./external.mts')
    await externalPage(app,(await assigned('teacher',immediate)).id)
  }
  console.log('Active task comparison, blocked child removal and rollback for new starts passed.')
  console.log('Five audiences, blocked payment removal, repair, preserved layout and pinned accounting passed.')
  const parallel = structuredClone(paid)
  parallel.reviewers = ['team-a','team-b']
  parallel.payment.parallel = true
  await call(path + '/save',{revision:14,source:parallel})
  await call(path + '/publish',{revision:15,base:11})
  const checkedLink = await call(guestAdmin, { ...open, revision:15, base:15, access:{mode:'customer',minutes:10,recipient:customer} })
  await call('/studio/customer/' + checkedLink.page.id, {...interest,request:crypto.randomUUID()},customer)
  const applicant = (await call('/studio/mine',undefined,customer)).items.find(i => i.revision === 15)
  const progress = () => call('/studio/mine/' + applicant.id,undefined,customer)
  const startChecks = async (viaGuest = false) => {
    const run = await call(intake + '/enroll',{...payload,revision:15,request:crypto.randomUUID(),student:first.student,...(viaGuest && {interest:applicant.id})},'ctsv')
    assert.equal(await assigned('phong-a',run),undefined)
    const a = '/tasks/' + (await assigned('team-a',run)).id
    const b = '/tasks/' + (await assigned('team-b',run)).id
    await call(a,undefined,'team-b',403)
    const detail = await call(a,undefined,'team-a')
    assert.ok(!detail.details.some(d => d.id === 'fee' || d.id === 'phone'))
    await call(a,{values:{reviewTwoResult:'yes'}},'team-a',400)
    return { a,b,run }
  }
  const checkPair = await startChecks()
  const voteA = {values:{reviewOneResult:'yes'}}
  const voteB = {values:{reviewTwoResult:'yes'}}
  await Promise.all([call(checkPair.a,voteA,'team-a'),call(checkPair.b,voteB,'team-b')])
  assert.ok(await assigned('phong-a',checkPair.run))
  const rejected = await startChecks(true)
  assert.equal((await progress()).state,'checking')
  await call(rejected.b,{values:{reviewTwoResult:'no'}},'team-b')
  assert.ok(await assigned('team-a',rejected.run))
  assert.equal((await progress()).state,'checking')
  await call(rejected.a,voteA,'team-a')
  const declined = await progress()
  assert.equal(declined.state,'closed')
  assert.doesNotMatch(JSON.stringify(declined),/reviewTwo|team-b|reviewOne|team-a/)
  assert.equal(await assigned('phong-a',rejected.run),undefined)
  const votes = await fetch(flow+'/history/historic-variable-instances?processInstanceId='+rejected.run.run+'&size=1000',{headers:{Authorization:auth}})
  const voteResults = Object.fromEntries((await votes.json()).data.map(v => [v.variable.name,v.variable.value]))
  assert.equal(voteResults.reviewOneResult,'yes')
  assert.equal(voteResults.reviewTwoResult,'no')
  assert.equal(voteResults.reviewOne_by,'team-a')
  assert.equal(voteResults.reviewTwo_by,'team-b')
  console.log('Parallel reviews, separate decisions, role isolation, concurrent join and refusal passed.')
  await measureRequests(rel.definition)
  console.log('passed', m.requirements)
}
try {
  await check()
} finally {
  await app.close()
}
