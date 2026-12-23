// SPDX-License-Identifier: Apache-2.0
// Regression tests for P3 (quick-approval filtering via isReview(form), permission-first batch authorization,
// concurrent handling by a second reviewer, and zero redundant detail/impact calls).
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { createChuanBi } from '../chuan-bi.ts'
import { docViecCho } from '../viec-cho.ts'
import { readAs } from '../routes.ts'
import { vietTraLoi } from '../../ekg/duong-tat.ts'
import { ketQuaDuyetNhanh } from '../../../web/src/features/tro-ly/lam-giup.ts'

const TAM_UNG_XML = readFileSync(new URL('../../../processes/doanh-nghiep/tam-ung.bpmn20.xml', import.meta.url), 'utf8')
const MUA_SAM_XML = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8')
const DEFS = [
  { id: 'tam-ung:1:tu1', key: 'tam-ung', name: 'Đề nghị tạm ứng', xml: TAM_UNG_XML },
  { id: 'mua-sam:1:ms1', key: 'mua-sam', name: 'Đề nghị mua sắm', xml: MUA_SAM_XML },
]

const REVIEW_FORM = [
  { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'tu-choi' }, { id: 'bo-sung' }] },
  { id: 'comment', name: 'Ý kiến', type: 'string', writable: true },
]
const SUPP_FORM = [
  { id: 'title', name: 'Mục đích tạm ứng', type: 'string', writable: true, required: true },
  { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true, required: true },
]

// Exact error shape produced by app/server/infra/platform.ts gw() for non-ok upstream HTTP responses.
function gwHttpError(method: string, path: string, status: number, body = ''): HttpError {
  const err = new HttpError(status === 404 || status === 403 ? status : 502, 'Nền tảng từ chối yêu cầu')
  err.detail = `${method} ${path} -> ${status} ${body}`
  return err
}

type MockTask = {
  id: string
  name: string
  taskDefinitionKey: string
  processInstanceId: string
  processDefinitionId: string
  assignee?: string | null
  createTime?: string
  groups?: string[]
  users?: string[]
  vars?: Record<string, unknown>
  form?: unknown[]
}

type MockUser = { username: string; name: string; roles: string[]; token: string }

type HarnessState = {
  tasks: Map<string, MockTask>
  completeCalls: string[]
  postCompleteAttempts: string[]
  taskFormCalls: Map<string, number>
  paths: Array<{ method: string; path: string }>
}

function createHarness({ tasks, users, failLinksFor = new Set<string>(), failXml = false, failTaskFormFor = new Set<string>(), completeErrorFor = new Map<string, Error>(), onComplete = null, onTaskGet = null, onTaskForm = null, failSlice = false }: {
  tasks?: MockTask[]
  users?: Record<string, MockUser>
  failLinksFor?: Set<string>
  failXml?: boolean
  failTaskFormFor?: Set<string>
  completeErrorFor?: Map<string, Error>
  onComplete?: ((id: string, state: HarnessState, pathname: string) => unknown) | null
  onTaskGet?: ((id: string, state: HarnessState) => unknown) | null
  onTaskForm?: ((tid: string, count: number, state: HarnessState, path: string) => unknown) | null
  failSlice?: boolean
} = {}) {
  const state: HarnessState = {
    tasks: new Map(tasks!.map((t) => [t.id, { ...t }])),
    completeCalls: [],
    postCompleteAttempts: [],
    taskFormCalls: new Map(),
    paths: [],
  }

  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    const method = opts.method ?? 'GET'
    state.paths.push({ method, path })
    const [pathname, search = ''] = path.split('?')
    const q = new URLSearchParams(search)

    if (pathname === '/workflow/repository/process-definitions') {
      return { total: DEFS.length, data: DEFS.map(({ xml: _, ...d }) => d) }
    }
    if (pathname.startsWith('/workflow/repository/process-definitions/') && opts.raw) {
      if (failXml) throw new HttpError(502, 'xml down')
      const id = decodeURIComponent(pathname.split('/')[4])
      const d = DEFS.find((x) => x.id === id)
      if (!d) throw new HttpError(404, 'not found')
      return d.xml
    }
    if (pathname === '/workflow/query/tasks' && method === 'POST') {
      const b = opts.body as { assignee?: string; candidateGroupIn?: string[]; candidateUser?: string } ?? {}
      const list = [...state.tasks.values()].filter((t) => {
        if (b.assignee) return t.assignee === b.assignee
        if (b.candidateGroupIn) return (t.groups ?? []).some((g) => b.candidateGroupIn!.includes(g))
        if (b.candidateUser) return (t.users ?? []).includes(b.candidateUser)
        return false
      })
      return {
        total: list.length,
        data: list.map((t) => ({
          id: t.id,
          name: t.name,
          taskDefinitionKey: t.taskDefinitionKey,
          processInstanceId: t.processInstanceId,
          processDefinitionId: t.processDefinitionId,
          assignee: t.assignee ?? null,
          createTime: t.createTime ?? '2026-11-23T08:00:00.000Z',
          variables: Object.entries(t.vars ?? {}).map(([name, value]) => ({ name, value })),
        })),
      }
    }
    if (/^\/workflow\/runtime\/tasks\/([^/]+)\/identitylinks$/.test(pathname)) {
      const id = decodeURIComponent(pathname.split('/')[4])
      if (failLinksFor.has(id)) throw new HttpError(404, 'identitylinks endpoint missing')
      const t = state.tasks.get(id)
      if (!t) throw new HttpError(404, 'task not found')
      return [
        ...(t.groups ?? []).map((group) => ({ type: 'candidate', group, user: null })),
        ...(t.users ?? []).map((user) => ({ type: 'candidate', group: null, user })),
      ]
    }
    if (/^\/workflow\/runtime\/tasks\/([^/]+)$/.test(pathname)) {
      const id = decodeURIComponent(pathname.split('/')[4])
      if (method === 'GET') {
        if (onTaskGet) {
          const custom = onTaskGet(id, state)
          if (custom !== undefined) return custom
        }
        const t = state.tasks.get(id)
        if (!t) throw gwHttpError('GET', pathname, 404, '{"message":"Not found"}')
        return {
          id: t.id,
          name: t.name,
          taskDefinitionKey: t.taskDefinitionKey,
          processInstanceId: t.processInstanceId,
          processDefinitionId: t.processDefinitionId,
          assignee: t.assignee ?? null,
          createTime: t.createTime ?? '2026-11-23T08:00:00.000Z',
        }
      }
      if (method === 'POST' && (opts.body as { action?: string } | undefined)?.action === 'complete') {
        state.postCompleteAttempts.push(id)
        if (onComplete) {
          const custom = onComplete(id, state, pathname)
          if (custom !== undefined) return custom
        }
        const t = state.tasks.get(id)
        if (!t) throw gwHttpError('POST', pathname, 404, '{"message":"Not found"}')
        if (completeErrorFor.has(id)) throw completeErrorFor.get(id)
        state.completeCalls.push(id)
        state.tasks.delete(id)
        return null
      }
    }
    if (pathname === '/workflow/form/form-data') {
      const tid = q.get('taskId')
      if (tid) {
        const count = (state.taskFormCalls.get(tid) ?? 0) + 1
        state.taskFormCalls.set(tid, count)
        if (onTaskForm) {
          const custom = onTaskForm(tid, count, state, path)
          if (custom !== undefined) return custom
        }
        if (failTaskFormFor.has(tid)) throw new HttpError(502, 'form down')
        const t = state.tasks.get(tid)
        if (!t) throw gwHttpError('GET', path, 404, '{"message":"Not found"}')
        return { formProperties: t.form ?? (t.taskDefinitionKey === 'supplement' ? SUPP_FORM : REVIEW_FORM) }
      }
      return { formProperties: SUPP_FORM }
    }
    if (pathname.startsWith('/workflow/runtime/process-instances/') && pathname.endsWith('/variables')) {
      const pid = decodeURIComponent(pathname.split('/')[4])
      const t = [...state.tasks.values()].find((x) => x.processInstanceId === pid)
      return Object.entries(t?.vars ?? {}).map(([name, value]) => ({ name, value }))
    }
    if (pathname.startsWith('/workflow/runtime/process-instances/')) {
      const pid = decodeURIComponent(pathname.split('/')[4])
      const t = [...state.tasks.values()].find((x) => x.processInstanceId === pid)
      return { id: pid, processDefinitionId: t?.processDefinitionId ?? 'mua-sam:1:ms1', processDefinitionName: 'Đề nghị mua sắm' }
    }
    if (pathname.startsWith('/workflow/history/historic-process-instances/')) {
      const pid = decodeURIComponent(pathname.split('/')[4])
      const t = [...state.tasks.values()].find((x) => x.processInstanceId === pid)
      return { id: pid, processDefinitionId: t?.processDefinitionId ?? 'mua-sam:1:ms1', startTime: '2026-11-23T07:30:00.000Z', endTime: null }
    }
    if (pathname.startsWith('/data/cau_hinh')) return []
    if (pathname === '/data/nguon_du_lieu') return []
    if (pathname === '/data/nguon_ngoai') return []
    if (pathname === '/data/ekg_nguon') return []
    if (pathname === '/data/vai_tro') return []
    if (pathname === '/data/ns_don_vi') return []
    if (pathname === '/data/rpc/ghi_hop_den') return null
    if (pathname === '/data/rpc/ekg_state') return { version: 1, syncedAt: '2026-11-23T08:00:00.000Z', error: null, errorAt: null }
    if (pathname === '/data/rpc/ekg_slice') {
      if (failSlice) throw gwHttpError('POST', pathname, 503, 'ekg unavailable')
      return {
        budget: { key: 'Budget:kho:2026', label: 'Ngân sách Phòng Kho 2026', props: { unit: 'kho', year: 2026, limit: 100_000_000, headThreshold: 30_000_000 } },
        nextBudget: null,
        unit: { key: 'Unit:kho', label: 'Phòng Kho', props: { code: 'kho', head: 'tp-kho' } },
        submitter: null,
        vendor: null,
        category: null,
        peers: [{ key: 'Request:import:KHO-1', label: 'Khoản chi KHO-1', props: {
          unit: 'kho', year: 2026, process: 'mua-sam', category: null, vendor: null, vendorName: null, submitter: 'nv.kho',
          status: 'approved', sentBack: false, reasons: [], amount: 20_000_000, submittedAt: '2026-03-01', decidedAt: '2026-03-02', title: '' } }],
        vendorRecords: [],
        contacts: [],
        state: { version: 1, syncedAt: '2026-11-23T08:00:00.000Z', error: null, errorAt: null },
      }
    }
    throw new Error(`Unexpected gateway call: ${method} ${path}`)
  }

  return { state, gw, users }
}

async function boot(t: TestContext, h: ReturnType<typeof createHarness>) {
  const users: Record<string, MockUser> = h.users ?? {
    'tp.kho': { username: 'tp.kho', name: 'Ngô Thị Lan', roles: ['nhan-vien', 'tp-kho'], token: 'tok-kho' },
    'tp.kho2': { username: 'tp.kho2', name: 'Phó phòng Kho', roles: ['nhan-vien', 'tp-kho'], token: 'tok-kho2' },
    'tp.mkt': { username: 'tp.mkt', name: 'Hoàng Thu Hà', roles: ['nhan-vien', 'tp-mkt'], token: 'tok-mkt' },
  }
  const app = await buildApp({
    logger: false,
    gw: h.gw,
    bffToken: async () => 'svc',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => {
      const u = users[header?.replace(/^Bearer\s+/, '')!]
      if (!u) throw new HttpError(401, 'Chưa đăng nhập')
      return u
    },
  } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: Record<string, unknown>, as = 'tp.kho') =>
    app.inject({ method, url, headers: { authorization: `Bearer ${as}` }, ...(payload !== undefined ? { payload } : {}) })
  return { app, call }
}

test('P3: supplement task stays in Việc cần làm for tp.kho but disappears from all 3 quick-approve paths; eligible review task still appears with zero redundant detail/impact calls on supplement', async (t) => {
  const h = createHarness({
    tasks: [
      {
        id: 't-supp-1',
        name: 'Bổ sung đề nghị tạm ứng',
        taskDefinitionKey: 'supplement',
        processInstanceId: 'pi-supp-1',
        processDefinitionId: 'tam-ung:1:tu1',
        assignee: 'tp.kho',
        groups: [],
        vars: { title: 'Tạm ứng chi phí đào tạo an toàn lao động', initiator: 'tp.kho', aiVerdict: 'hop-le', soTien: 9_000_000, cb_don_vi: 'kho', ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi' },
      },
      {
        id: 't-rev-1',
        name: 'Trưởng phòng duyệt',
        taskDefinitionKey: 'tpReview',
        processInstanceId: 'pi-rev-1',
        processDefinitionId: 'mua-sam:1:ms1',
        assignee: null,
        groups: ['tp-kho'],
        vars: { title: 'Mua 2 thùng băng keo đóng gói', initiator: 'nv.kho', aiVerdict: 'hop-le', soTien: 1_200_000, cb_don_vi: 'kho', ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi' },
      },
    ],
  })
  const { app, call } = await boot(t, h)

  // 1) GET /api/tasks still includes supplement task so tp.kho can handle it in Việc cần làm, with review=false vs review=true
  const inboxRes = await call('GET', '/api/tasks')
  assert.equal(inboxRes.statusCode, 200, inboxRes.body)
  const inbox = inboxRes.json()
  assert.deepEqual(
    inbox.map((x: { id: string; review: boolean }) => [x.id, x.review]).sort(),
    [['t-rev-1', true], ['t-supp-1', false]],
  )

  // Track internal assistant reads via readAs
  const seenUrls: string[] = []
  const baseGet = readAs(app, 'Bearer tp.kho')
  const trackedGet = async (p: string) => { seenUrls.push(p); return baseGet(p) }

  // 2) Path 1: chuan-bi.duyetNhanh -> ONLY t-rev-1 in muc; t-supp-1 excluded from quick-approve list
  const cb = createChuanBi({ get: trackedGet, post: async () => null })
  const card = await cb.duyetNhanh({ text: 'Duyệt giúp tôi các hồ sơ hợp lệ', tien: {} })
  assert.equal(card.viec, 'duyet-nhanh')
  assert.deepEqual(card.muc!.map((m) => m.id), ['t-rev-1'])
  assert.ok(!card.muc!.some((m) => m.id === 't-supp-1'), 'supplement task must not be in quick-approve list')
  assert.ok(card.boQua!.some((b) => b.id === 't-supp-1' && /không phải bước duyệt/i.test(b.lyDo)))

  // No redundant /api/tasks/:id detail call or /impact call for the supplement task!
  assert.ok(!seenUrls.some((u) => u === '/api/tasks/t-supp-1'), 'must not fetch full detail for supplement task when form/review is already known')
  assert.ok(!seenUrls.some((u) => u === '/api/tasks/t-supp-1/impact?gon=1'), 'must not fetch impact for supplement task')
  assert.ok(!seenUrls.some((u) => u === '/api/tasks/t-rev-1'), 'must not fetch full detail for review task when review is already known')

  // 3) Path 2: viec-cho.docViecCho -> t-supp-1 is NOT nhom='nhanh'; t-rev-1 IS nhom='nhanh'
  const vc = await docViecCho(trackedGet)
  const suppOrder = vc!.thuTu.find((x) => x.id === 't-supp-1')
  const revOrder = vc!.thuTu.find((x) => x.id === 't-rev-1')
  assert.notEqual(suppOrder!.nhom, 'nhanh', 'viec-cho must not mark supplement task as quick-approvable')
  assert.match(suppOrder!.lyDo, /không phải bước duyệt|mở hồ sơ/i)
  assert.equal(revOrder!.nhom, 'nhanh', 'eligible review task remains quick-approvable in viec-cho')

  // 4) Path 3: duong-tat.vietTraLoi(viec_cho loc=nhanh) -> ONLY t-rev-1 listed as quick-approvable
  const quickAnswer = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vc!.facts }])!
  assert.match(quickAnswer.text, /Mua 2 thùng băng keo đóng gói/)
  assert.ok(!quickAnswer.text.includes('Tạm ứng chi phí đào tạo an toàn lao động'), 'duong-tat must not claim supplement task is quick-approvable')
  assert.deepEqual(quickAnswer.trichDan, ['viec-cho:tong', 'Task:t-rev-1'])
})

test('P3: when tp.kho has ONLY supplement task, quick-approve returns no card and guides user to open the request', async (t) => {
  const h = createHarness({
    tasks: [
      {
        id: 't-supp-only',
        name: 'Bổ sung đề nghị tạm ứng',
        taskDefinitionKey: 'supplement',
        processInstanceId: 'pi-supp-only',
        processDefinitionId: 'tam-ung:1:tu1',
        assignee: 'tp.kho',
        groups: [],
        vars: { title: 'Tạm ứng chi phí đào tạo an toàn lao động', initiator: 'tp.kho', aiVerdict: 'hop-le' },
      },
    ],
  })
  const { app } = await boot(t, h)
  const get = readAs(app, 'Bearer tp.kho')
  const cb = createChuanBi({ get, post: async () => null })
  const res = await cb.duyetNhanh({ text: 'Duyệt giúp tôi các hồ sơ hợp lệ', tien: {} })
  assert.equal(res.viec, undefined, 'must not emit quick-approve card')
  assert.match(res.khongCo!, /Chưa có hồ sơ nào duyệt nhanh được/)
  assert.match(res.khongCo!, /Tạm ứng chi phí đào tạo an toàn lao động/)

  const xep = await cb.xepViec()
  assert.equal(xep.phu, undefined, 'xepViec must not offer quick-approve button when only supplement exists')

  const vc = await docViecCho(get)
  const quickAnswer = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vc!.facts }])!
  assert.match(quickAnswer.text, /Chưa có việc nào.*duyệt nhanh được/)
  assert.match(quickAnswer.text, /không phải bước duyệt|mở hồ sơ/i)
})

test('P3: missing form data fails closed across all 3 paths and guides user to open the request', async () => {
  const tasks = [{ id: 't-unknown', name: 'Bước lạ', title: 'Hồ sơ chưa rõ bước', initiator: 'nv.kho', aiVerdict: 'hop-le', processKey: 'mua-sam', process: 'Đề nghị mua sắm', impactLevel: 'thap', impactFailed: false, createTime: '2026-11-23T08:00:00.000Z' }]
  const get = async (p: string) => (p === '/api/tasks' ? tasks : null)

  const cb = createChuanBi({ get, post: async () => null })
  const res = await cb.duyetNhanh({ text: 'Duyệt giúp', tien: {} })
  assert.equal(res.viec, undefined)
  assert.match(res.khongCo!, /mở hồ sơ/i)

  const vc = await docViecCho(get)
  assert.notEqual(vc!.thuTu[0].nhom, 'nhanh')
  assert.match(vc!.thuTu[0].lyDo, /mở hồ sơ/i)

  const ans = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vc!.facts }])!
  assert.match(ans.text, /Chưa có việc nào.*duyệt nhanh được/)
  assert.match(ans.text, /mở hồ sơ/i)
})

test('P3 batch authorization: 403 rejects whole batch with 0 completions even when batch also has a closed task; identitylinks 404 is not misclassified as closed; non-closed 409 is not marked closed', async (t) => {
  // (a) Mixed batch: 1 already-closed task + 1 unauthorized task (tp-mkt) + 1 valid task (tp-kho) -> MUST return 403 and 0 completeCalls!
  {
    const h = createHarness({
      tasks: [
        { id: 't-valid', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-v', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Hợp lệ', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
        { id: 't-other-dept', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-o', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-mkt'], vars: { title: 'Phòng khác', initiator: 'nv.mkt', aiVerdict: 'hop-le' } },
      ],
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-already-closed', 't-other-dept', 't-valid'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 403, `expected 403, got ${res.statusCode}: ${res.body}`)
    assert.equal(h.state.completeCalls.length, 0, 'must complete 0 tasks when any task in batch is unauthorized')
    assert.ok(h.state.tasks.has('t-valid'), 'valid task must remain untouched')
  }

  // (b) 404 from /identitylinks while /tasks/:id still exists (200) must NOT be treated as "already handled" in skipped
  {
    const h = createHarness({
      tasks: [
        { id: 't-link-404', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-l', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Lỗi đọc quyền', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      failLinksFor: new Set(['t-link-404']),
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-link-404'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.notEqual(res.statusCode, 200, '404 on identitylinks while task exists must not return 200 skipped as already handled')
    assert.equal(h.state.completeCalls.length, 0)
  }

  // (c) Generic 409 during completeTask (not task-closed) must NOT set closed: true
  {
    const generic409 = new HttpError(409, 'Quy trình vừa được cập nhật')
    const h = createHarness({
      tasks: [
        { id: 't-409-other', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-409', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Lỗi 409 khác', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      completeErrorFor: new Map([['t-409-other', generic409]]),
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-409-other'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 200, res.body)
    assert.deepEqual(res.json().done, [])
    assert.equal(res.json().skipped.length, 1)
    assert.notEqual(res.json().skipped[0].closed, true, 'generic 409 must not set closed: true')
  }
})

test('P3 batch concurrent handling: 2 eligible tasks, second reviewer handles 1 first -> batch approves remaining 1/2, marks closed task skipped with closed=true, each task completed once', async (t) => {
  const h = createHarness({
    tasks: [
      { id: 't-1', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-1', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Hồ sơ 1', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      { id: 't-2', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-2', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Hồ sơ 2', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
    ],
  })
  const { call } = await boot(t, h)

  // Second session (tp.kho2) approves t-2 before first session confirms batch of [t-1, t-2]
  const otherRes = await call('POST', '/api/tasks/t-2', { values: { decision: 'duyet' } }, 'tp.kho2')
  assert.equal(otherRes.statusCode, 200, otherRes.body)
  assert.deepEqual(h.state.completeCalls, ['t-2'])

  // First session confirms batch [t-1, t-2] -> done: ['t-1'], skipped: [{ id: 't-2', closed: true, message: '...' }]
  const batchRes = await call('POST', '/api/tasks/batch', { ids: ['t-1', 't-2'], values: { decision: 'duyet' } }, 'tp.kho')
  assert.equal(batchRes.statusCode, 200, batchRes.body)
  const body = batchRes.json()
  assert.deepEqual(body.done, ['t-1'])
  assert.equal(body.skipped.length, 1)
  assert.equal(body.skipped[0].id, 't-2')
  assert.equal(body.skipped[0].closed, true)
  assert.match(body.skipped[0].message, /đã được xử lý|không còn chờ duyệt/i)
  assert.deepEqual(h.state.completeCalls, ['t-2', 't-1'], 'each task completed exactly once')

  // If confirming again when both are already closed -> done: [], skipped: 2 with closed=true
  const zeroRes = await call('POST', '/api/tasks/batch', { ids: ['t-1', 't-2'], values: { decision: 'duyet' } }, 'tp.kho')
  assert.equal(zeroRes.statusCode, 200, zeroRes.body)
  assert.deepEqual(zeroRes.json().done, [])
  assert.equal(zeroRes.json().skipped.length, 2)
  assert.ok(zeroRes.json().skipped.every((s: { closed?: boolean }) => s.closed === true))
  assert.deepEqual(h.state.completeCalls, ['t-2', 't-1'])
})

test('P3 review 1: POST complete commits on Flowable then BFF loses response -> per-item unconfirmed outcome, mixed batch keeps confirmed count, exactly 1 completion', async (t) => {
  // (a) Mixed 2-item batch: t-ok commits & returns; t-lost COMMITS on Flowable then transport drops (TypeError: fetch failed)
  {
    const h = createHarness({
      tasks: [
        { id: 't-ok', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-ok', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Mua băng keo', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
        { id: 't-lost', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-lost', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Mua hộp mực', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      onComplete: (id, state) => {
        if (id === 't-lost') {
          // Flowable COMMITS the completion before response is lost on the wire!
          state.completeCalls.push(id)
          state.tasks.delete(id)
          throw new TypeError('fetch failed')
        }
      },
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-ok', 't-lost'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.deepEqual(body.done, ['t-ok'])
    assert.deepEqual(body.skipped, [])
    assert.equal(body.unconfirmed?.length, 1)
    assert.equal(body.unconfirmed[0].id, 't-lost')
    assert.match(body.unconfirmed[0].message, /Chưa xác nhận được kết quả.*Làm mới Việc cần làm|Chưa xác nhận được kết quả.*làm mới Việc cần làm/i)
    assert.deepEqual(h.state.completeCalls, ['t-ok', 't-lost'], 'each task must be completed exactly once with 0 retries')

    const card = {
      viec: 'duyet-nhanh',
      muc: [
        { id: 't-ok', dong: 'Mua băng keo · nv.kho · 1.000.000 đ', href: '#/viec/t-ok' },
        { id: 't-lost', dong: 'Mua hộp mực · nv.kho · 1.500.000 đ', href: '#/viec/t-lost' },
      ],
    }
    const ui = ketQuaDuyetNhanh(card, card.muc, body)
    assert.equal(ui.trangThai, 'chua-ro')
    assert.equal(ui.daDuyet, 1)
    assert.equal(ui.daChon, 2)
    assert.equal(ui.canLamMoi, true)
    assert.equal(ui.text, 'Đã xác nhận duyệt 1/2 hồ sơ. Một hồ sơ cần làm mới Việc cần làm để kiểm tra.')
    assert.deepEqual(ui.chuaRoIds, ['t-lost'])
    assert.equal(ui.chuaRoChiTiet.length, 1)
    assert.equal(ui.chuaRoChiTiet[0].ten, 'Mua hộp mực · nv.kho · 1.500.000 đ')
  }

  // (b) Single-item batch: t-504 COMMITS on Flowable then gateway answers 504 (real gw() error shape)
  {
    const h = createHarness({
      tasks: [
        { id: 't-504', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-504', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Mua giấy in', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      onComplete: (id, state, pathname) => {
        if (id === 't-504') {
          state.completeCalls.push(id)
          state.tasks.delete(id)
          throw gwHttpError('POST', pathname, 504, 'Gateway Timeout')
        }
      },
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-504'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.deepEqual(body.done, [])
    assert.deepEqual(body.skipped, [])
    assert.equal(body.unconfirmed?.length, 1)
    assert.equal(body.unconfirmed[0].id, 't-504')
    assert.deepEqual(h.state.completeCalls, ['t-504'], 'must complete exactly once')

    const card = { viec: 'duyet-nhanh', muc: [{ id: 't-504', dong: 'Mua giấy in · nv.kho', href: '#/viec/t-504' }] }
    const ui = ketQuaDuyetNhanh(card, card.muc, body)
    assert.equal(ui.trangThai, 'chua-ro')
    assert.equal(ui.daDuyet, 0)
    assert.equal(ui.daChon, 1)
    assert.equal(ui.canLamMoi, true)
    assert.equal(ui.text, 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.')
  }
})

test('P3 review 2: real gw() 409 on complete sets closed=true ONLY when follow-up read proves task disappeared; open task keeps link without closed; failed check reports unconfirmed', async (t) => {
  // (a) Real gw() 409 while task is STILL OPEN -> NOT closed, stays in skipped without closed:true, UI keeps Mở ↗ link
  {
    const h = createHarness({
      tasks: [
        { id: 't-409-open', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-409-open', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Xung đột đang mở', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      onComplete: (id, _state, pathname) => {
        if (id === 't-409-open') throw gwHttpError('POST', pathname, 409, '{"message":"Conflict"}')
      },
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-409-open'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.deepEqual(body.done, [])
    assert.equal(body.unconfirmed, undefined)
    assert.equal(body.skipped.length, 1)
    assert.equal(body.skipped[0].id, 't-409-open')
    assert.equal(body.skipped[0].closed, undefined, '409 with task still open must NOT attach closed: true')
    assert.doesNotMatch(body.skipped[0].message, /đã được xử lý|không còn chờ duyệt/i)

    const card = { viec: 'duyet-nhanh', muc: [{ id: 't-409-open', dong: 'Xung đột đang mở · nv.kho', href: '#/viec/t-409-open' }] }
    const ui = ketQuaDuyetNhanh(card, card.muc, body)
    assert.equal(ui.trangThai, 'khong')
    assert.equal(ui.text, 'Chưa duyệt được hồ sơ nào.')
    assert.equal(ui.boQuaChiTiet[0].daXuLy, false)
    assert.equal(ui.boQuaChiTiet[0].href, '#/viec/t-409-open')
    assert.equal(ui.canLamMoi, false)
  }

  // (b) Real gw() 409 AND task disappeared before follow-up GET (404) -> closed: true, stale link hidden, guides refresh
  {
    const h = createHarness({
      tasks: [
        { id: 't-409-gone', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-409-gone', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Đã bị duyệt song song', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      onComplete: (id, state, pathname) => {
        if (id === 't-409-gone') {
          state.tasks.delete(id)
          throw gwHttpError('POST', pathname, 409, '{"message":"Conflict"}')
        }
      },
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-409-gone'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.deepEqual(body.done, [])
    assert.equal(body.unconfirmed, undefined)
    assert.equal(body.skipped.length, 1)
    assert.equal(body.skipped[0].id, 't-409-gone')
    assert.equal(body.skipped[0].closed, true, '409 with verified 404 on follow-up GET must attach closed: true')
    assert.match(body.skipped[0].message, /đã được xử lý|không còn chờ duyệt/i)

    const card = { viec: 'duyet-nhanh', muc: [{ id: 't-409-gone', dong: 'Đã bị duyệt song song · nv.kho', href: '#/viec/t-409-gone' }] }
    const ui = ketQuaDuyetNhanh(card, card.muc, body)
    assert.equal(ui.trangThai, 'khong')
    assert.equal(ui.boQuaChiTiet[0].daXuLy, true)
    assert.equal(ui.boQuaChiTiet[0].href, null)
    assert.equal(ui.canLamMoi, true)
  }

  // (c) Real gw() 409 AND follow-up GET /tasks/:id ALSO errors (503) -> unconfirmed outcome (NO closed: true)
  {
    let afterComplete = false
    const h = createHarness({
      tasks: [
        { id: 't-409-err', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'pi-409-err', processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: 'Đối chiếu bị lỗi', initiator: 'nv.kho', aiVerdict: 'hop-le' } },
      ],
      onComplete: (id, _state, pathname) => {
        if (id === 't-409-err') {
          afterComplete = true
          throw gwHttpError('POST', pathname, 409, '{"message":"Conflict"}')
        }
      },
      onTaskGet: (id) => {
        if (id === 't-409-err' && afterComplete) {
          throw gwHttpError('GET', `/workflow/runtime/tasks/${id}`, 503, 'Service Unavailable')
        }
      },
    })
    const { call } = await boot(t, h)
    const res = await call('POST', '/api/tasks/batch', { ids: ['t-409-err'], values: { decision: 'duyet' } }, 'tp.kho')
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.deepEqual(body.done, [])
    assert.deepEqual(body.skipped, [])
    assert.equal(body.unconfirmed?.length, 1)
    assert.equal(body.unconfirmed[0].id, 't-409-err')
    assert.equal(body.unconfirmed[0].closed, undefined)

    const card = { viec: 'duyet-nhanh', muc: [{ id: 't-409-err', dong: 'Đối chiếu bị lỗi · nv.kho', href: '#/viec/t-409-err' }] }
    const ui = ketQuaDuyetNhanh(card, card.muc, body)
    assert.equal(ui.trangThai, 'chua-ro')
    assert.equal(ui.canLamMoi, true)
    assert.equal(ui.text, 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.')
  }
})

test('P3 review 3: "Việc nào duyệt nhanh được?" reuses computed eligibility on impactFailed=true, matches action card, and never claims "tác động Thấp" or "trong ngân sách" without corresponding data', async (t) => {
  // (a) Same dataset: review=true, aiVerdict='hop-le', impactFailed=true, impactLevel=null -> BOTH question and card guide user to inspect separately
  const failedRow = {
    id: 't-impact-fail',
    name: 'Trưởng phòng duyệt',
    taskDefinitionKey: 'tpReview',
    title: 'Mua thiết bị lỗi tính tác động',
    initiator: 'nv.kho',
    processKey: 'mua-sam',
    process: 'Đề nghị mua sắm',
    createTime: '2026-11-23T08:00:00.000Z',
    aiVerdict: 'hop-le',
    impactFailed: true,
    impactLevel: null,
    review: true,
  }
  const getFailed = async (p: string) => (p === '/api/tasks' ? [failedRow] : null)
  const cb = createChuanBi({ get: getFailed, post: async () => null })
  const cardRes = await cb.duyetNhanh({ text: 'Duyệt giúp tôi các hồ sơ hợp lệ', tien: {} })
  assert.equal(cardRes.viec, undefined, 'action card must not propose quick approval when impactFailed=true')
  assert.match(cardRes.khongCo!, /Chưa có hồ sơ nào duyệt nhanh được/)
  assert.match(cardRes.khongCo!, /xem riêng/i)
  assert.match(cardRes.khongCo!, /Chưa tính được tác động/i)

  const vcFailed = await docViecCho(getFailed)
  assert.notEqual(vcFailed!.thuTu[0].nhom, 'nhanh', 'viec-cho must not classify impactFailed=true as quick')
  assert.match(vcFailed!.thuTu[0].lyDo, /xem riêng/i)
  const qFailed = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vcFailed!.facts }])!
  assert.match(qFailed.text, /Chưa có việc nào trong 1 việc đang chờ duyệt nhanh được/)
  assert.match(qFailed.text, /chưa tính được tác động.*xem riêng/i)
  assert.doesNotMatch(qFailed.text, /tác động Thấp|trong ngân sách/)

  // (b) Eligible non-expense task (impactLevel=null, impactFailed=false, no budget): NEVER claims "tác động Thấp" or "trong ngân sách"
  const nonExpenseRow = {
    id: 't-no-data',
    name: 'Phòng HCTH duyệt',
    taskDefinitionKey: 'hcthReview',
    title: 'Đề nghị mượn hội trường',
    initiator: 'nv.kho',
    processKey: 'de-nghi-khac',
    process: 'Đề nghị khác',
    createTime: '2026-11-23T08:00:00.000Z',
    aiVerdict: 'hop-le',
    impactFailed: false,
    impactLevel: null,
    review: true,
  }
  const vcNoData = await docViecCho(async (p) => (p === '/api/tasks' ? [nonExpenseRow] : null))
  assert.equal(vcNoData!.thuTu[0].nhom, 'nhanh')
  assert.doesNotMatch(vcNoData!.thuTu[0].lyDo, /tác động Thấp|trong ngân sách/)
  const qNoData = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vcNoData!.facts }])!
  assert.match(qNoData.text, /1 trong 1 việc đang chờ duyệt nhanh được \(AI đánh giá Hợp lệ\):/)
  assert.doesNotMatch(qNoData.text, /tác động Thấp|trong ngân sách/)

  // (c) Eligible task with impactLevel='thap' but NO budget data -> mentions "tác động Thấp", NOT "trong ngân sách"
  const lowNoBudget = { ...nonExpenseRow, id: 't-low-nobudget', title: 'Mua bút không có số ngân sách', impactLevel: 'thap' }
  const vcLowNoBudget = await docViecCho(async (p) => (p === '/api/tasks' ? [lowNoBudget] : null))
  const qLowNoBudget = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vcLowNoBudget!.facts }])!
  assert.match(qLowNoBudget.text, /\(AI đánh giá Hợp lệ, tác động Thấp\):/)
  assert.doesNotMatch(qLowNoBudget.text, /trong ngân sách/)

  // (d) Eligible task with impactLevel='trung-binh' WITH budget remaining -> mentions "trong ngân sách", NOT "tác động Thấp"
  const medWithBudget = { ...nonExpenseRow, id: 't-med-budget', title: 'Mua mực tác động trung bình', impactLevel: 'trung-binh' }
  const vcMedBudget = await docViecCho(async (p) => (p === '/api/tasks' ? [medWithBudget] : { budget: { amount: 1.5e6, remaining: 50e6 } }))
  assert.equal(vcMedBudget!.thuTu[0].nhom, 'nhanh')
  assert.doesNotMatch(vcMedBudget!.thuTu[0].lyDo, /tác động Thấp/)
  const qMedBudget = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vcMedBudget!.facts }])!
  assert.match(qMedBudget.text, /\(AI đánh giá Hợp lệ, trong ngân sách\):/)
  assert.doesNotMatch(qMedBudget.text, /tác động Thấp/)

  // (e) Eligible task with BOTH impactLevel='thap' AND budget remaining -> mentions BOTH
  const lowWithBudget = { ...nonExpenseRow, id: 't-low-budget', title: 'Mua băng keo đủ số liệu', impactLevel: 'thap' }
  const vcLowBudget = await docViecCho(async (p) => (p === '/api/tasks' ? [lowWithBudget] : { budget: { amount: 1e6, remaining: 50e6 } }))
  const qLowBudget = vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: vcLowBudget!.facts }])!
  assert.match(qLowBudget.text, /\(AI đánh giá Hợp lệ, tác động Thấp, trong ngân sách\):/)
})

test('P3 form-data 404 cross-check: at both batch read and completeTask read, verifies exact taskId (closed=true on 404, form error & keep link on open, refresh guidance without closed on check failure), always 0 POST complete calls', async (t) => {
  for (const stage of ['batch', 'completeTask']) {
    const failOnCall = stage === 'batch' ? 1 : 2

    // (1) form-data 404 + follow-up GET /tasks/:id 404 -> skipped with closed: true, UI hides Mở ↗ and shows Làm mới Việc cần làm, 0 POST complete
    {
      const id = `t-form-gone-${stage}`
      const h = createHarness({
        tasks: [
          { id, name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: `pi-gone-${stage}`, processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: `Đã đóng lúc đọc form (${stage})`, initiator: 'nv.kho', aiVerdict: 'hop-le' } },
        ],
        onTaskForm: (tid, callNum, state, fullPath) => {
          if (tid === id && callNum === failOnCall) {
            state.tasks.delete(id)
            throw gwHttpError('GET', fullPath, 404, '{"message":"Not found"}')
          }
        },
      })
      const { call } = await boot(t, h)
      const res = await call('POST', '/api/tasks/batch', { ids: [id], values: { decision: 'duyet' } }, 'tp.kho')
      assert.equal(res.statusCode, 200, res.body)
      const body = res.json()
      assert.deepEqual(body.done, [])
      assert.equal(body.unconfirmed, undefined)
      assert.equal(body.skipped.length, 1)
      assert.equal(body.skipped[0].id, id)
      assert.equal(body.skipped[0].closed, true, `${stage}: verified 404 task must attach closed: true`)
      assert.match(body.skipped[0].message, /đã được xử lý|không còn chờ duyệt/i)
      assert.equal(h.state.postCompleteAttempts.length, 0, `${stage}: must send 0 POST complete calls`)
      assert.equal(h.state.taskFormCalls.get(id), failOnCall)

      const card = { viec: 'duyet-nhanh', muc: [{ id, dong: `Hồ sơ ${stage}`, href: `#/viec/${id}` }] }
      const ui = ketQuaDuyetNhanh(card, card.muc, body)
      assert.equal(ui.trangThai, 'khong')
      assert.equal(ui.boQuaChiTiet[0].daXuLy, true)
      assert.equal(ui.boQuaChiTiet[0].href, null, `${stage}: stale Mở ↗ link must be hidden`)
      assert.equal(ui.canLamMoi, true, `${stage}: must show Làm mới Việc cần làm`)
    }

    // (2) Counter-case: form-data 404 BUT follow-up GET /tasks/:id returns 200 (task STILL OPEN) -> form error, NO closed: true, UI keeps Mở ↗, 0 POST complete
    {
      const id = `t-form-open-${stage}`
      const h = createHarness({
        tasks: [
          { id, name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: `pi-open-${stage}`, processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: `Form 404 nhưng việc còn mở (${stage})`, initiator: 'nv.kho', aiVerdict: 'hop-le' } },
        ],
        onTaskForm: (tid, callNum, _state, fullPath) => {
          if (tid === id && callNum === failOnCall) {
            throw gwHttpError('GET', fullPath, 404, '{"message":"Form data not found"}')
          }
        },
      })
      const { call } = await boot(t, h)
      const res = await call('POST', '/api/tasks/batch', { ids: [id], values: { decision: 'duyet' } }, 'tp.kho')
      assert.equal(res.statusCode, 200, res.body)
      const body = res.json()
      assert.deepEqual(body.done, [])
      assert.equal(body.unconfirmed, undefined)
      assert.equal(body.skipped.length, 1)
      assert.equal(body.skipped[0].id, id)
      assert.equal(body.skipped[0].closed, undefined, `${stage}: open task must NOT attach closed: true`)
      assert.equal(body.skipped[0].refresh, undefined, `${stage}: open task does not ask to refresh as if closed`)
      assert.match(body.skipped[0].message, /biểu mẫu/i)
      assert.equal(h.state.postCompleteAttempts.length, 0, `${stage}: must send 0 POST complete calls`)
      assert.equal(h.state.taskFormCalls.get(id), failOnCall)

      const card = { viec: 'duyet-nhanh', muc: [{ id, dong: `Hồ sơ mở ${stage}`, href: `#/viec/${id}` }] }
      const ui = ketQuaDuyetNhanh(card, card.muc, body)
      assert.equal(ui.trangThai, 'khong')
      assert.equal(ui.boQuaChiTiet[0].daXuLy, false)
      assert.equal(ui.boQuaChiTiet[0].href, `#/viec/${id}`, `${stage}: open task must keep Mở ↗ link`)
      assert.equal(ui.canLamMoi, false)
    }

    // (3) form-data 404 AND follow-up GET /tasks/:id FAILS (503) -> guide refresh, NO closed: true, 0 POST complete
    {
      const id = `t-form-err-${stage}`
      let formFailed = false
      const h = createHarness({
        tasks: [
          { id, name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: `pi-err-${stage}`, processDefinitionId: 'mua-sam:1:ms1', groups: ['tp-kho'], vars: { title: `Đối chiếu form lỗi (${stage})`, initiator: 'nv.kho', aiVerdict: 'hop-le' } },
        ],
        onTaskForm: (tid, callNum, _state, fullPath) => {
          if (tid === id && callNum === failOnCall) {
            formFailed = true
            throw gwHttpError('GET', fullPath, 404, '{"message":"Not found"}')
          }
        },
        onTaskGet: (tid) => {
          if (tid === id && formFailed) {
            throw gwHttpError('GET', `/workflow/runtime/tasks/${tid}`, 503, 'Service Unavailable')
          }
        },
      })
      const { call } = await boot(t, h)
      const res = await call('POST', '/api/tasks/batch', { ids: [id], values: { decision: 'duyet' } }, 'tp.kho')
      assert.equal(res.statusCode, 200, res.body)
      const body = res.json()
      assert.deepEqual(body.done, [])
      assert.equal(body.unconfirmed, undefined)
      assert.equal(body.skipped.length, 1)
      assert.equal(body.skipped[0].id, id)
      assert.equal(body.skipped[0].closed, undefined, `${stage}: failed verification must NOT attach closed: true`)
      assert.equal(body.skipped[0].refresh, true, `${stage}: failed verification must guide refresh`)
      assert.match(body.skipped[0].message, /làm mới Việc cần làm/i)
      assert.equal(h.state.postCompleteAttempts.length, 0, `${stage}: must send 0 POST complete calls`)
      assert.equal(h.state.taskFormCalls.get(id), failOnCall)

      const card = { viec: 'duyet-nhanh', muc: [{ id, dong: `Hồ sơ lỗi đối chiếu ${stage}`, href: `#/viec/${id}` }] }
      const ui = ketQuaDuyetNhanh(card, card.muc, body)
      assert.equal(ui.trangThai, 'khong')
      assert.equal(ui.boQuaChiTiet[0].daXuLy, false)
      assert.equal(ui.boQuaChiTiet[0].href, `#/viec/${id}`)
      assert.equal(ui.canLamMoi, true, `${stage}: failed verification must show Làm mới Việc cần làm`)
    }
  }
})
