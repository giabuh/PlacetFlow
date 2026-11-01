// SPDX-License-Identifier: Apache-2.0
// The mock (web/dev/fixtures.js) must answer in the shapes the real BFF does: the screens are built against it alone.
// The real side is server/index.js through fastify inject, over a fake gateway seeded like Flowable and PostgREST with
// the bundled BPMNs. Shapes compare by key set and kind (null, array, object, string, number, boolean, undefined);
// array items merge, so every item variant the mock gives must be one the BFF can give.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../server/index.js'
import { parseXml, byTag, NS } from '../../server/definition.js'
import { flowGraph, planSteps } from '../../server/progress.js'
import { SOURCES } from '../../server/test-sources.js'
import * as F from './fixtures.js'

const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const XML = Object.fromEntries(KEYS.map((k) => [k, readFileSync(new URL(`../../processes/${k}.bpmn20.xml`, import.meta.url), 'utf8')]))
// A process with no department and no document template, like the mock's de-nghi-khac (only listed when asked for).
const drop = (xml, id) => xml.replace(new RegExp(`<dataObject id="${id}"[\\s\\S]*?</dataObject>`), '')
XML['de-nghi-khac'] = drop(drop(XML['xac-nhan-sinh-vien'], 'documentTemplate'), 'phongBan').replace('<process id="xac-nhan-sinh-vien"', '<process id="de-nghi-khac"')
const NAMES = { 'de-nghi-khac': 'Đề nghị khác', 'xac-nhan-sinh-vien': 'Giấy xác nhận sinh viên', 'duyet-de-cuong': 'Duyệt đề cương học phần', 'duyet-to-trinh': 'Duyệt tờ trình' }
const DAY = 864e5
const ago = (d) => new Date(Date.now() - d * DAY).toISOString()
const keyFrom = (path) => [...KEYS, 'de-nghi-khac'].find((k) => path.includes(`${k}%3A`) || path.includes(`${k}:`))
const element = (key, id) => byTag(parseXml(XML[key]), NS.bpmn, '*').find((e) => e.getAttribute('id') === id)

// Flowable's form-data of a BPMN element (RestFormProperty); value is the variable as text, else null.
function flowableForm(key, id, vars = {}) {
  return byTag(element(key, id), NS.flowable, 'formProperty').map((p) => {
    const at = (name) => p.getAttribute(name)
    return { id: at('id'), name: at('name'), type: at('type') || 'string', value: vars[at('id')] == null ? null : String(vars[at('id')]),
      readable: at('readable') !== 'false', writable: at('writable') !== 'false', required: at('required') === 'true', datePattern: at('datePattern') || null,
      enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id'), name: v.getAttribute('name') })) }
  })
}

// What the BFF reads: one student's requests in every state, review tasks of three processes, a document, a budget.
const trail = (step, d, decision, comment = '') => ({ step, by: 'canbo.ctsv', byName: 'Trần Thị Bình', group: 'ctsv', at: ago(d), decision, comment })
const H = (id, key, startD, end = null) => ({ id, processDefinitionId: `${key}:1:1`, processDefinitionKey: key, processDefinitionName: NAMES[key],
  startTime: ago(startD), endTime: end ? ago(end[0]) : null, endActivityId: end ? end[1] : null })
const XN = 'xac-nhan-sinh-vien'
const base = { initiator: 'sv1', docType: 'vay-von', title: 'Vay vốn', note: 'Ghi chú', aiVerdict: 'hop-le', aiReview: 'Đủ điều kiện' }
const changes = [{ id: 'note', name: 'Ghi chú cho phòng CTSV', before: '', after: 'Em ở phường 7' }]
const LOOKED = { sv_found: true, sv_student_id: 'sv1', sv_full_name: 'Nguyễn Văn An', sv_class_name: 'K22', sv_faculty: 'CNTT', sv_status: 'dang-hoc', sv_disciplined: false,
  hm_found: true, hm_student_id: 'sv1', hm_so_giay_vay_von: 1, hm_so_giay_nvqs: 0, ruleOk: false, ruleReasons: 'Đã dùng hết 1 giấy vay vốn trong học kỳ' }
const DOC = '00000000-0000-4000-8000-000000000000'
const INSTANCES = {
  p1: { hist: H('p1', XN, 3), vars: { ...base, ...LOOKED, comment: 'Bảng điểm', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 2, 'bo-sung', 'Bảng điểm')]),
    revisionHistory: JSON.stringify([{ at: ago(1), actor: 'sv1', question: 'Bảng điểm', comment: 'Bảng điểm', changes }]), supplementChanges: JSON.stringify(changes) } },
  p2: { hist: H('p2', XN, 2), vars: { ...base, comment: 'Phường', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 1, 'bo-sung', 'Phường')]) } },
  p3: { hist: H('p3', XN, 0.1), vars: { initiator: 'sv1', docType: 'vay-von', title: 'Mới gửi' } },
  p4: { hist: H('p4', XN, 10, [8, 'end-approved']), vars: { ...base, documentId: DOC, approvers: ',canbo.ctsv,', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 8.1, 'duyet')]) } },
  p5: { hist: H('p5', XN, 12, [11, 'end-rejected']), vars: { ...base, approvers: ',canbo.ctsv,', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 11.1, 'tu-choi', 'Đã đủ')]) } },
  p6: { hist: H('p6', 'duyet-to-trinh', 1), vars: { initiator: 'nv1', title: 'Máy chiếu', hangMuc: 'thiet-bi', soTien: 12500000, aiVerdict: 'can-luu-y', aiReview: 'Lưu ý',
    approvers: ',canbo,', lyDoChuyenCap: 'Vượt ngưỡng', cb_found: true, cb_ma_cb: 'nv1', dm_found: true, dm_han_muc: 50000000, ruleOk: true, ruleReasons: '' } },
  p7: { hist: H('p7', 'duyet-de-cuong', 40), vars: { initiator: 'gv1', title: 'Đề cương', maHocPhan: 'INT3306', soTinChi: 3, cb_found: true, hp_found: false, ruleOk: false, ruleReasons: 'Không có học phần' } },
}
const task = (id, pid, tdk, name, assignee, groups) => ({ id, name, taskDefinitionKey: tdk, processInstanceId: pid, processDefinitionId: INSTANCES[pid].hist.processDefinitionId,
  createTime: ago(pid === 'p1' ? 4 : 0.5), assignee, groups })
const TASKS = [task('t1', 'p1', 'ctsvReview', 'Phòng CTSV duyệt', null, ['ctsv']), task('t2', 'p2', 'supplement', 'Bổ sung thông tin', 'sv1', []),
  task('t6', 'p6', 'tpReview', 'Trưởng phòng duyệt', null, ['tp-hcth']), task('t7', 'p7', 'pdtReview', 'Phòng Đào tạo duyệt', null, ['phong-dao-tao'])]
const vars = (o) => Object.entries(o).map(([name, value]) => ({ name, value }))
const DOCS = [{ id: DOC, holder_id: 'sv1', process_key: XN, doc_type: 'vay-von', issued_at: ago(8), status: 'hop-le', issuer_group: 'ctsv', template: 'giay-xac-nhan' }]

async function real(user, { empty = false, other = false } = {}) {
  const instances = empty ? {} : INSTANCES
  const tasks = empty ? [] : TASKS
  const gw = async (_token, path, opts = {}) => {
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    let m
    if (opts.raw) return XML[keyFrom(path)]
    if (path.includes('/identitylinks')) return [{ type: 'candidate', group: path.includes('process-definitions') ? 'sinh-vien' : tasks.find((t) => path.includes(`/${t.id}/`))?.groups[0], user: null }]
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return KEYS.includes(q.get('key')) ? { total: 1, data: [{ id: `${q.get('key')}:1:1`, key: q.get('key'), name: NAMES[q.get('key')] }] } : { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 3, data: (other ? [...KEYS, 'de-nghi-khac'] : KEYS).map((key) => ({ id: `${key}:1:1`, key, name: NAMES[key], version: 1, deploymentId: `dep-${key}` })) }
    if (path.startsWith('/workflow/repository/deployments/')) return { id: 'dep', deploymentTime: ago(2) }
    if (path.startsWith('/workflow/runtime/process-instances?processDefinitionKey=')) return { total: 4, data: [] }
    if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: flowableForm(keyFrom(path), 'start') }
    if (path.startsWith('/workflow/form/form-data?taskId')) { const t = tasks.find((x) => x.id === q.get('taskId')); return { formProperties: flowableForm(keyFrom(t.processDefinitionId), t.taskDefinitionKey, instances[t.processInstanceId].vars) } }
    if ((m = path.match(/^\/workflow\/runtime\/tasks\/([^/?]+)$/))) { const { groups, ...t } = tasks.find((x) => x.id === m[1]); return t }
    if ((m = path.match(/^\/workflow\/runtime\/process-instances\/([^/?]+)\/variables$/))) return vars(instances[m[1]].vars)
    if ((m = path.match(/^\/workflow\/runtime\/process-instances\/([^/?]+)$/))) return instances[m[1]].hist
    if ((m = path.match(/^\/workflow\/history\/historic-process-instances\/([^/?]+)$/))) return instances[m[1]].hist
    if (path.startsWith('/workflow/history/historic-variable-instances?')) return { data: vars(instances[q.get('processInstanceId')].vars).map((variable) => ({ variable })) }
    if (path.startsWith('/workflow/runtime/tasks?')) { const t = tasks.find((x) => x.processInstanceId === q.get('processInstanceId')); return { total: t ? 1 : 0, data: t ? [t] : [] } }
    if (path === '/workflow/query/tasks') {
      const b = opts.body
      const rows = tasks.filter((t) => (b.assignee ? t.assignee === b.assignee : !b.candidateGroupIn || t.groups.some((g) => b.candidateGroupIn.includes(g)))
        && (!b.processDefinitionKey || keyFrom(t.processDefinitionId) === b.processDefinitionKey))
        .map(({ groups, ...t }) => ({ ...t, variables: vars(instances[t.processInstanceId].vars) }))
      return { total: rows.length, data: rows }
    }
    if (path === '/workflow/query/historic-process-instances') {
      const b = opts.body
      let rows = Object.values(instances).map((i) => ({ ...i.hist, variables: vars(i.vars) }))
      if (b.processDefinitionKey) rows = rows.filter((r) => r.processDefinitionKey === b.processDefinitionKey)
      for (const v of b.variables ?? []) {
        rows = rows.filter((r) => { const x = r.variables.find((y) => y.name === v.name)?.value; return v.operation === 'equals' ? x === v.value : String(x ?? '').includes(v.value.replaceAll('%', '')) })
      }
      if (b.finished === false) rows = rows.filter((r) => !r.endTime)
      return { total: rows.length, data: rows }
    }
    if (path === '/data/vai_tro?order=ma') return F.roles()
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/document_events?')) return empty ? [] : [{ document_id: DOC, kind: 'cap', at: ago(8) }]
    if (path.startsWith('/data/document_list?')) return empty ? [] : DOCS
    if (path.startsWith('/data/documents?')) return empty ? [] : DOCS.map(({ status, ...d }) => ({ ...d, process_instance_id: 'p4' }))
    if (path === '/data/dinh_muc_con_lai') return empty ? [] : [{ don_vi: 'hcth', nam: 2026, han_muc: 50000000, da_duyet: 18500000, con_lai: 31500000 }]
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  // screening.js docTypeNames calls platform.gw itself: route its fetch to the same fake.
  const fetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => new Response(JSON.stringify(await gw('service', String(url).replace(/^https?:\/\/[^/]+/, ''), { method: init.method }), { status: 200 }))
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', verifyUser: async () => ({ token: 'user', ...user }) })
  return {
    get: async (url) => { const res = await app.inject({ method: 'GET', url, headers: { authorization: 'Bearer test' } }); assert.equal(res.statusCode, 200, `${url}: ${res.body}`); return res.json() },
    close: async () => { globalThis.fetch = fetch; await app.close() },
  }
}
const USER = {
  sv: { username: 'sv1', name: 'Nguyễn Văn An', roles: ['sinh-vien'] }, ctsv: { username: 'canbo.ctsv', name: 'Trần Thị Bình', roles: ['ctsv'] },
  lead: { username: 'bgd.hieutruong', name: 'Nguyễn Hiệu Trưởng', roles: ['ban-giam-doc'] }, admin: { username: 'qt.quytrinh', name: 'Lê Minh Châu', roles: ['ctsv', 'quan-tri-quy-trinh'] },
  tp: { username: 'tp.hcth', name: 'Phạm Trưởng Phòng', roles: ['nhan-vien', 'tp-hcth'] }, qtdt: { username: 'qt.daotao', name: 'Quản trị Đào tạo', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'] },
}
async function realAll(who, urls, options) {
  const app = await real(USER[who], options)
  try { return await Promise.all(urls.map(app.get)) } finally { await app.close() }
}

const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
function shape(v) {
  if (Array.isArray(v)) return { kinds: new Set(['array']), items: v.length ? v.map(shape).reduce(merge) : null }
  if (kind(v) === 'object') return { kinds: new Set(['object']), keys: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])), seen: 1, count: Object.fromEntries(Object.keys(v).map((k) => [k, 1])) }
  return { kinds: new Set([kind(v)]) }
}
function merge(a, b) {
  if (!a || !b) return a ?? b
  const out = { kinds: new Set([...a.kinds, ...b.kinds]) }
  if ('items' in a || 'items' in b) out.items = merge(a.items ?? null, b.items ?? null)
  if (a.keys || b.keys) {
    out.keys = { ...a.keys }
    for (const [k, x] of Object.entries(b.keys ?? {})) out.keys[k] = merge(out.keys[k], x)
    out.seen = (a.seen ?? 0) + (b.seen ?? 0)
    out.count = { ...a.count }
    for (const [k, n] of Object.entries(b.count ?? {})) out.count[k] = (out.count[k] ?? 0) + n
  }
  return out
}
// Each difference with its path: a kind the BFF never gives, a key on one side only, a key the BFF always sends but the mock sometimes drops.
function diff(r, m, path = '$', out = []) {
  if (!r || !m) return out
  if ([...m.kinds].some((k) => !r.kinds.has(k))) out.push(`${path}: mock ${[...m.kinds]} / real ${[...r.kinds]}`)
  if (r.keys && m.keys) {
    for (const k of Object.keys(r.keys)) if (!(k in m.keys)) out.push(`${path}.${k}: missing in the mock`)
    for (const k of Object.keys(m.keys)) if (!(k in r.keys)) out.push(`${path}.${k}: only in the mock`)
    for (const k of Object.keys(m.keys)) {
      if (!(k in r.keys)) continue
      if (r.count[k] === r.seen && m.count[k] < m.seen) out.push(`${path}.${k}: sometimes absent in the mock`)
      diff(r.keys[k], m.keys[k], `${path}.${k}`, out)
    }
  }
  if (r.items === null && m.items) out.push(`${path}[]: no real item to compare with`)
  else if (r.items && m.items) diff(r.items, m.items, `${path}[]`, out)
  return out
}
const sameShape = (reals, mocks) => assert.deepEqual(diff(reals.map(shape).reduce(merge), mocks.map(shape).reduce(merge)), [])

for (const [view, who, mockUsers] of [['requester', 'sv', ['sv']], ['reviewer', 'ctsv', ['ctsv', 'tp']], ['leader', 'lead', ['lead']], ['admin', 'admin', ['admin', 'qtdt']]]) {
  test(`the ${view} overview of the mock has the BFF's shape, with and without history`, async () => {
    const reals = await realAll(who, ['/api/overview?days=7', '/api/overview?days=30'])
    assert.ok(reals.every((r) => r.view === view))
    sameShape(reals, mockUsers.flatMap((u) => [7, 30, 90].map((days) => F.overview(u, days))))
    sameShape(await realAll(who, ['/api/overview?days=30'], { empty: true }), mockUsers.map((u) => F.overview(u, 30, true)))
  })
}

test('the requester progress rows include one where an automated step runs, with current, at and of null', async () => {
  const [realRows] = (await realAll('sv', ['/api/overview?days=30'])).map((o) => o.progress)
  const nulls = (rows) => rows.find((p) => p.current === null)
  assert.deepEqual(nulls(F.overview('sv', 30).progress) && Object.keys(nulls(F.overview('sv', 30).progress)), Object.keys(nulls(realRows)))
  assert.equal(nulls(F.overview('sv', 30).progress).at, null)
})

test('mock timelines have the BFF shape at a review, at the supplement step, while automated, and ended', async () => {
  const reals = await realAll('sv', ['p1', 'p2', 'p3', 'p4', 'p5'].map((p) => `/api/requests/${p}/timeline`))
  const mocks = F.requests().map((r) => F.timeline(r.process_instance_id))
  sameShape(reals, mocks)
  assert.ok(mocks.some((t) => t.progress === null && !t.done), 'an open request with no current step')
})

test('mock task details have the BFF shape: reviews with linked data and a rule, the supplement step with neither', async () => {
  const reviews = [...await realAll('ctsv', ['/api/tasks/t1']), ...await realAll('tp', ['/api/tasks/t6']), ...await realAll('qtdt', ['/api/tasks/t7'])]
  const mockReviews = ['ctsv', 'tp', 'qtdt', 'lead'].flatMap((u) => F.tasks(u)).map((t) => F.taskDetail(t.id))
  sameShape(reviews, mockReviews)
  const [supplement] = await realAll('sv', ['/api/tasks/t2'])
  const mockSupplement = F.taskDetail('task-supp')
  sameShape([supplement], [mockSupplement])
  assert.deepEqual([mockSupplement.linked, mockSupplement.rule], [[], null])
})

test('the mock inbox has the BFF shape', async () => {
  const reals = [...await realAll('ctsv', ['/api/tasks']), ...await realAll('sv', ['/api/tasks']), ...await realAll('tp', ['/api/tasks'])]
  sameShape(reals, ['ctsv', 'sv', 'tp', 'qtdt', 'lead'].map((u) => F.tasks(u)))
})

test('the mock catalog, forms and step names are those of the bundled BPMNs', async () => {
  const [catalog] = await realAll('sv', ['/api/processes'], { other: true })
  assert.deepEqual(catalog.map((p) => [p.key, p.department, p.document]).at(-1), ['de-nghi-khac', '', null])
  sameShape([catalog], [F.processes])
  for (const key of KEYS) {
    const p = F.processes.find((x) => x.key === key)
    assert.deepEqual(p.fields, flowableForm(key, 'start'), `${key} start form`)
    assert.deepEqual(p.steps, planSteps(flowGraph(parseXml(XML[key]))).map(({ id, name, state }) => ({ id, name, state })), `${key} steps`)
    assert.equal(p.name, NAMES[key])
  }
  for (const t of ['sv', 'ctsv', 'tp', 'qtdt', 'lead'].flatMap((u) => F.tasks(u))) {
    const detail = F.taskDetail(t.id)
    const strip = (form) => form.map(({ value, ...p }) => p)
    assert.deepEqual(strip(detail.form), strip(flowableForm(t.processKey, t.taskDefinitionKey)), `${t.id} form`)
    assert.equal(t.name, element(t.processKey, t.taskDefinitionKey).getAttribute('name'), `${t.id} name`)
    assert.ok(detail.form.every((p) => typeof p.value === 'string'), `${t.id} form values are text`)
  }
})
