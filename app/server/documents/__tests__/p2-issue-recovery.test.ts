// SPDX-License-Identifier: Apache-2.0
// Regression tests for P2 (technical failure during document issuing misrouting a normal request to bgdReview):
// Reproduces QA30-D30-02 (1,000,000 VND mua-sam within tpReview authority, 503 on GET /data/document_events),
// verifies transient retry recovery, committed-but-response-lost idempotency, deadletter visibility & operator
// recovery after retries exhaust, and preserved business-rule escalation/exception routing via notIssued.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { InjectOptions } from 'fastify'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { issueHandler, issue } from '../issuing.ts'
import * as workers from '../../workflow/workers.ts'
import type { FlowableJob, FlowableVariable } from '../../workflow/types.ts'
import { shown } from '../../../web/src/layout/nav.ts'

const MUA_SAM_XML = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8')
const NCC_XML = readFileSync(new URL('../../../processes/doanh-nghiep/dang-ky-nha-cung-cap.bpmn20.xml', import.meta.url), 'utf8')
const DEFINITIONS = [
  { id: 'mua-sam:1:def1', key: 'mua-sam', name: 'Đề nghị mua sắm', version: 1, deploymentId: 'dep1', xml: MUA_SAM_XML },
  { id: 'dang-ky-nha-cung-cap:1:def2', key: 'dang-ky-nha-cung-cap', name: 'Đăng ký nhà cung cấp mới', version: 1, deploymentId: 'dep2', xml: NCC_XML },
]
const FIXED_TECH_ERR = 'Lỗi kỹ thuật khi thực hiện bước tự động'
const enc = encodeURIComponent

type FaultSpec = string | ((n: number, p?: Record<string, unknown>) => string | null) | null
type SimJob = {
  id: string
  topic?: string
  processInstanceId: string
  processDefinitionId: string | null
  elementId: string
  elementName: string
  handlerType?: string
  retries?: number
  exceptionMessage: string | null
  createTime: string
  lockOwner?: string | null
  lockExpirationTime?: string | null
}
type SimProcess = {
  id: string
  processDefinitionId?: string
  processDefinitionKey?: string
  processDefinitionName?: string
  startTime?: string
  endTime?: string | null
  endActivityId?: string | null
  vars: Record<string, unknown>
  tpDecisions?: number
  bgdTasksCreated?: number
}
type SimTask = {
  id: string
  taskDefinitionKey: string
  name: string
  processInstanceId: string
  processDefinitionId: string
  candidateGroup: string
  assignee?: string
  candidateUser?: string
  createTime: string
}
type SimDoc = { id: string; process_instance_id: string; [key: string]: unknown }
type SimEvent = { seq: number; hash: string; document_id?: string; kind?: string }
type SimFailReport = { id: string; retries?: number; errorMessage?: string; [key: string]: unknown }

// Stateful simulator of Flowable (mua-sam BPMN after tpReview -> gwAfterTp -> issue -> gwIssued -> end-approved | bgdReview,
// plus Flowable 7.1.0 external worker retries 3 -> 2 -> 1 -> 0 -> deadletter-jobs & action="move") and PostgREST ledger/budget.
function createP2Platform({ initialBudget = 17_100_000, headFault = null, issueRpcFault = null, completeFault = null }: {
  initialBudget?: number
  headFault?: FaultSpec
  issueRpcFault?: FaultSpec
  completeFault?: FaultSpec
} = {}) {
  const state = {
    budgetRemaining: initialBudget,
    budgetDebits: [] as Array<{ pid: string; amount: number; docId: string }>,
    documents: [] as SimDoc[],
    documentEvents: [{ seq: 199, hash: 'ab'.repeat(32) }] as SimEvent[],
    headFault,
    issueRpcFault,
    completeFault,
    headReads: 0,
    issueRpcCalls: 0,
    renderCalls: 0,
    filePuts: 0,
    failReports: [] as SimFailReport[],
    completeCalls: 0,
    deadletterMoves: [] as string[],
    processes: new Map<string, SimProcess>(),
    tasks: [] as SimTask[],
    externalJobs: [] as SimJob[],
    deadletterJobs: [] as SimJob[],
    nextJobSeq: 1,
    nextDocSeq: 1,
  }

  function startApprovedByTp({ pid, title, amount = 1_000_000, unit = 'mkt', approver = 'tp.mkt', approverGroup = 'tp-mkt', rules = [], exceptionNote = '' }: {
    pid: string
    title: string
    amount?: number
    unit?: string
    approver?: string
    approverGroup?: string
    rules?: Array<{ reason: string }>
    exceptionNote?: string
  }) {
    const vars: Record<string, unknown> = {
      initiator: 'nv.mkt',
      title,
      loaiChi: 'van-phong-pham',
      soTien: amount,
      mstNcc: '0101234567',
      cb_found: true,
      cb_don_vi: unit,
      cb_nhom_truong_don_vi: approverGroup,
      dm_found: true,
      dm_con_lai: state.budgetRemaining,
      dm_nguong_truong_phong: 50_000_000,
      ncc_found: true,
      capDuyet: 'truong-phong',
      lyDoChuyenCap: '',
      decision: 'duyet',
      lastApprover: approver,
      lastApproverGroup: approverGroup,
      screeningRule: 'muaSam_dieuKien',
      muaSam_dieuKien: rules,
      exceptionNote,
      documentTemplate: 'phieu-phe-duyet',
      ledgerAmount: 'soTien',
      ledgerUnit: 'cb_don_vi',
      approvers: `,${approver},`,
      approvalTrail: JSON.stringify([{
        step: 'Trưởng phòng duyệt',
        by: approver,
        byName: 'Hoàng Thu Hà',
        group: approverGroup,
        at: '2026-11-23T08:05:49.000Z',
        decision: 'duyet',
        comment: '',
      }]),
    }
    const pi: SimProcess = {
      id: pid,
      processDefinitionId: 'mua-sam:1:def1',
      processDefinitionKey: 'mua-sam',
      processDefinitionName: 'Đề nghị mua sắm',
      startTime: '2026-11-23T08:05:31.000Z',
      endTime: null,
      endActivityId: null,
      vars,
      tpDecisions: 1,
      bgdTasksCreated: 0,
    }
    state.processes.set(pid, pi)
    // Flowable 7.1.0 creates external-worker job at <serviceTask id="issue"> with default retries=3
    state.externalJobs.push({
      id: `ext-job-${state.nextJobSeq++}`,
      topic: 'issue-document',
      processInstanceId: pid,
      processDefinitionId: pi.processDefinitionId!,
      elementId: 'issue',
      elementName: 'Cấp phiếu phê duyệt',
      handlerType: 'external-worker-complete',
      retries: 3,
      exceptionMessage: null,
      createTime: '2026-11-23T08:05:50.248Z',
      lockOwner: null,
      lockExpirationTime: null,
    })
    return pi
  }

  function commitIssueDocument(p: { id?: string; process_instance_id: string; issuer_group?: string; metadata?: { so_tien?: number; don_vi?: string } }) {
    const existing = state.documents.find((d) => d.process_instance_id === p.process_instance_id)
    if (existing) return existing.id
    const amount = p.metadata?.so_tien
    if (amount != null && p.issuer_group !== 'ban-giam-doc' && amount > state.budgetRemaining) {
      return { error: 400, body: JSON.stringify({ code: 'P0001', message: `dinh-muc: đơn vị ${p.metadata?.don_vi} còn ${state.budgetRemaining} đ, tờ trình ${amount} đ` }) }
    }
    const id = p.id || `doc-${state.nextDocSeq++}`
    state.documents.push({ id, ...p })
    state.documentEvents.push({ seq: state.documentEvents.at(-1)!.seq + 1, document_id: id, kind: 'cap', hash: 'cd'.repeat(32) })
    if (amount != null) {
      state.budgetRemaining -= amount
      state.budgetDebits.push({ pid: p.process_instance_id, amount, docId: id })
    }
    return id
  }

  // Simulates BPMN gwIssued right after Flowable completes <serviceTask id="issue">
  function finishIssueStep(pi: SimProcess, variables: FlowableVariable[] | undefined) {
    for (const v of variables ?? []) pi.vars[v.name] = v.value
    if (pi.vars.issued === true) {
      pi.endTime = '2026-11-23T08:06:00.000Z'
      pi.endActivityId = 'end-approved'
      return
    }
    // mua-sam.bpmn20.xml line 174-176: <exclusiveGateway id="gwIssued" default="notIssued"/> -> targetRef="bgdReview"
    pi.bgdTasksCreated!++
    state.tasks.push({
      id: `task-bgd-${pi.id}-${pi.bgdTasksCreated}`,
      taskDefinitionKey: 'bgdReview',
      name: 'Ban Giám đốc duyệt',
      processInstanceId: pi.id,
      processDefinitionId: pi.processDefinitionId!,
      candidateGroup: 'ban-giam-doc',
      createTime: '2026-11-23T08:05:51.000Z',
    })
  }

  // Unified handler used by both globalThis.fetch (platform.ts) and gw (buildApp)
  async function handleGateway(path: string, opts: { method?: string; body?: unknown; raw?: boolean } = {}): Promise<{ status: number; json?: unknown; text?: string }> {
    const method = opts.method ?? 'GET'
    const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body as Record<string, unknown> | undefined
    const [pathname, search = ''] = path.split('?')
    const q = new URLSearchParams(search)

    if (pathname === '/workflow-jobs/acquire/jobs' && method === 'POST') {
      const job = state.externalJobs.find((j) => j.topic === body!.topic && !j.lockOwner && j.retries! > 0)
      if (!job) return { status: 200, json: [] }
      job.lockOwner = body!.workerId as string
      return { status: 200, json: [{ ...job }] }
    }
    if (/^\/workflow-jobs\/acquire\/jobs\/([^/]+)\/fail$/.test(pathname) && method === 'POST') {
      const id = decodeURIComponent(pathname.split('/')[4])
      const idx = state.externalJobs.findIndex((j) => j.id === id)
      assert.ok(idx >= 0, `expected locked external job ${id}`)
      const job = state.externalJobs[idx]
      state.failReports.push({ id, ...body })
      job.retries = body!.retries as number
      job.exceptionMessage = body!.errorMessage as string
      job.lockOwner = null
      if (job.retries <= 0) {
        state.externalJobs.splice(idx, 1)
        state.deadletterJobs.push({ ...job, retries: 0 })
      }
      return { status: 204, json: null }
    }
    if (/^\/workflow-jobs\/acquire\/jobs\/([^/]+)\/complete$/.test(pathname) && method === 'POST') {
      state.completeCalls++
      const id = decodeURIComponent(pathname.split('/')[4])
      const idx = state.externalJobs.findIndex((j) => j.id === id)
      assert.ok(idx >= 0, `expected locked external job ${id}`)
      const fault = typeof state.completeFault === 'function' ? state.completeFault(state.completeCalls) : state.completeFault
      if (fault === '503-before-commit') {
        // Lock expires later in Flowable without spending a retry; release lock here so next poll simulates lock expiry
        state.externalJobs[idx].lockOwner = null
        return { status: 503, text: '503 Service Temporarily Unavailable' }
      }
      const [job] = state.externalJobs.splice(idx, 1)
      const pi = state.processes.get(job.processInstanceId)!
      finishIssueStep(pi, body!.variables as FlowableVariable[])
      return { status: 204, json: null }
    }
    if (pathname.startsWith('/workflow/runtime/process-instances/') && pathname.endsWith('/variables')) {
      const pid = decodeURIComponent(pathname.split('/')[4])
      const pi = state.processes.get(pid)
      return { status: 200, json: Object.entries(pi?.vars ?? {}).map(([name, value]) => ({ name, value })) }
    }
    if (pathname.startsWith('/workflow/repository/process-definitions/')) {
      const defId = decodeURIComponent(pathname.split('/')[4])
      const def = DEFINITIONS.find((d) => d.id === defId)
      if (!def) return { status: 404, text: 'definition not found' }
      if (opts.raw || pathname.endsWith('/resourcedata')) return { status: 200, text: def.xml }
      const { xml: _, ...meta } = def
      return { status: 200, json: meta }
    }
    if (pathname === '/workflow/repository/process-definitions') {
      const key = q.get('key')
      const rows = DEFINITIONS.filter((d) => !key || d.key === key).map(({ xml: _, ...meta }) => meta)
      return { status: 200, json: { total: rows.length, data: rows } }
    }
    if (pathname.startsWith('/workflow/repository/deployments/')) {
      const depId = decodeURIComponent(pathname.split('/')[4])
      return { status: 200, json: { id: depId, deploymentTime: '2026-11-20T00:00:00.000Z' } }
    }
    if (pathname === '/workflow/runtime/process-instances') {
      const open = [...state.processes.values()].filter((p) => !p.endTime).length
      return { status: 200, json: { total: open, data: [] } }
    }
    if (pathname === '/workflow/form/form-data') {
      return {
        status: 200,
        json: {
          formProperties: [
            { id: 'title', name: 'Nội dung đề nghị', type: 'string', writable: true },
            { id: 'loaiChi', name: 'Loại chi', type: 'enum', writable: true, enumValues: [{ id: 'van-phong-pham', name: 'Văn phòng phẩm' }] },
            { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true },
            { id: 'mstNcc', name: 'Mã số thuế nhà cung cấp', type: 'string', writable: true },
          ],
        },
      }
    }
    if (pathname === '/workflow/management/deadletter-jobs' && method === 'GET') {
      const defId = q.get('processDefinitionId')
      const pid = q.get('processInstanceId')
      const rows = state.deadletterJobs.filter((j) => (!defId || j.processDefinitionId === defId) && (!pid || j.processInstanceId === pid))
      return { status: 200, json: { total: rows.length, data: rows } }
    }
    if (/^\/workflow\/management\/deadletter-jobs\/([^/]+)$/.test(pathname)) {
      const id = decodeURIComponent(pathname.split('/')[4])
      const idx = state.deadletterJobs.findIndex((j) => j.id === id)
      if (idx < 0) return { status: 404, text: 'deadletter job not found' }
      if (method === 'GET') return { status: 200, json: state.deadletterJobs[idx] }
      if (method === 'POST' && body?.action === 'move') {
        const [job] = state.deadletterJobs.splice(idx, 1)
        state.deadletterMoves.push(id)
        // Flowable 7.1.0 resets retries to 3 and returns it to external worker queue
        state.externalJobs.push({ ...job, retries: 3, lockOwner: null, lockExpirationTime: null })
        return { status: 204, json: null }
      }
    }
    if (pathname === '/workflow/query/tasks' && method === 'POST') {
      let rows = state.tasks
      if (body!.candidateGroupIn) rows = rows.filter((t) => (body!.candidateGroupIn as string[]).includes(t.candidateGroup))
      if (body!.assignee) rows = rows.filter((t) => t.assignee === body!.assignee)
      if (body!.candidateUser) rows = rows.filter((t) => t.candidateUser === body!.candidateUser)
      if (body!.processDefinitionKey) rows = rows.filter((t) => t.processDefinitionId.startsWith(`${body!.processDefinitionKey}:`))
      return { status: 200, json: { total: rows.length, data: rows } }
    }
    if (pathname === '/workflow/query/historic-process-instances' && method === 'POST') {
      let rows = [...state.processes.values()]
      if (body!.finished === false) rows = rows.filter((p) => !p.endTime)
      return {
        status: 200,
        json: {
          total: rows.length,
          data: rows.map((p) => ({
            id: p.id,
            processDefinitionId: p.processDefinitionId,
            processDefinitionName: p.processDefinitionName,
            startTime: p.startTime,
            endTime: p.endTime,
            endActivityId: p.endActivityId,
            variables: Object.entries(p.vars).map(([name, value]) => ({ name, value })),
          })),
        },
      }
    }
    if (pathname === '/workflow/runtime/tasks' && method === 'GET') {
      const pid = q.get('processInstanceId')
      const rows = state.tasks.filter((t) => !pid || t.processInstanceId === pid)
      return { status: 200, json: { total: rows.length, data: rows } }
    }
    if (pathname === '/workflow/history/historic-variable-instances') {
      const pid = q.get('processInstanceId')
      const pi = state.processes.get(pid!)
      return { status: 200, json: { data: Object.entries(pi?.vars ?? {}).map(([name, value]) => ({ variable: { name, value } })) } }
    }

    // Tier 1 data (PostgREST)
    if (pathname === '/data/document_events') {
      state.headReads++
      const fault = typeof state.headFault === 'function' ? state.headFault(state.headReads) : state.headFault
      if (fault === '503') return { status: 503, text: '<html><title>503 Service Temporarily Unavailable</title></html>' }
      return { status: 200, json: [state.documentEvents.at(-1)] }
    }
    if (pathname === '/data/rpc/document_expiry') return { status: 200, json: '2026-12-31T16:59:59Z' }
    if (pathname === '/data/documents') {
      const pid = q.get('process_instance_id')?.replace(/^eq\./, '')
      return { status: 200, json: state.documents.filter((d) => !pid || d.process_instance_id === pid).map((d) => ({ id: d.id })) }
    }
    if (pathname === '/data/rpc/issue_document' && method === 'POST') {
      state.issueRpcCalls++
      const fault = typeof state.issueRpcFault === 'function' ? state.issueRpcFault(state.issueRpcCalls, body!.p as Record<string, unknown>) : state.issueRpcFault
      if (fault === 'quota') {
        return { status: 400, text: '{"code":"P0001","message":"quota: sinh viên nv.mkt đã có giấy vay-von còn hiệu lực trong học kỳ"}' }
      }
      if (fault === 'drop-after-commit') {
        const committed = commitIssueDocument(body!.p as Parameters<typeof commitIssueDocument>[0])
        if (committed && typeof committed === 'object' && committed.error) return { status: committed.error, text: committed.body }
        return { status: 504, text: '504 Gateway Time-out (committed in DB before connection drop)' }
      }
      const res = commitIssueDocument(body!.p as Parameters<typeof commitIssueDocument>[0])
      if (res && typeof res === 'object' && res.error) return { status: res.error, text: res.body }
      return { status: 200, json: res }
    }
    if (pathname === '/data/can_bo') return { status: 200, json: [{ ma_cb: 'nv.mkt', ho_ten: 'Vũ Đức Long', don_vi: 'mkt' }, { ma_cb: 'tp.mkt', ho_ten: 'Hoàng Thu Hà', don_vi: 'mkt' }] }
    if (pathname === '/data/ns_don_vi') return { status: 200, json: [{ ma_dv: 'mkt', ten: 'Phòng Marketing' }] }
    if (pathname === '/data/cau_hinh') return { status: 200, json: [] }
    if (pathname === '/data/cau_hinh_to_chuc') return { status: 200, json: [] }
    throw new Error(`Unexpected gateway path: ${method} ${path}`)
  }

  function installFetchMock(t: TestContext) {
    t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, opts: RequestInit = {}) => {
      const parsed = new URL(String(url))
      const pathname = decodeURIComponent(parsed.pathname)
      if (pathname.endsWith('/token')) return Response.json({ access_token: 'svc-tok', expires_in: 300 })
      if (pathname.startsWith('/storage/attachments/documents/')) {
        state.filePuts++
        return new Response(null, { status: 200 })
      }
      const res = await handleGateway(pathname + parsed.search, opts)
      if (res.status === 204) return new Response(null, { status: 204 })
      if (res.text !== undefined) return new Response(res.text, { status: res.status })
      return Response.json(res.json, { status: res.status })
    })
  }

  async function gw<T = unknown>(_token: string, path: string, opts: GwOptions = {}): Promise<T> {
    const res = await handleGateway(path, opts)
    if (res.status >= 400) {
      const err = new HttpError(res.status === 404 || res.status === 403 ? res.status : 502, 'Nền tảng từ chối yêu cầu')
      err.detail = `${opts.method ?? 'GET'} ${path} -> ${res.status} ${res.text ?? ''}`
      throw err
    }
    if (opts.raw) return res.text as T
    return res.json as T ?? null as T
  }

  const render = async () => { state.renderCalls++; return new Uint8Array([37, 80, 68, 70]) }

  // Runs one worker cycle for topic `issue-document` using the real issueHandler & worker loop logic.
  async function runIssueWorkerTick({ retry = true } = {}) {
    const log = { info() {}, warn() {}, error() {} }
    const handler = issueHandler(log, {
      findIssued: async (job) => {
        const [doc] = await gw<Array<{ id: string }>>('svc', `/data/documents?process_instance_id=eq.${enc(job.processInstanceId)}&select=id`)
        return doc?.id ?? null
      },
      issue: (job, vars) => issue(job, vars, { render }),
    })
    if (typeof workers.pollOnce === 'function') {
      return workers.pollOnce({ topic: 'issue-document', handler, log, workerId: 'test-worker', retry, gw, bffToken: async () => 'svc' })
    }
    // Pre-fix fallback so RED test executes against the exact pre-fix startWorker contract (retry=false on issue-document)
    const jobs = await gw<FlowableJob[]>('svc', '/workflow-jobs/acquire/jobs', {
      method: 'POST',
      body: { topic: 'issue-document', lockDuration: 'PT5M', numberOfTasks: 1, workerId: 'test-worker' },
    })
    for (const job of jobs) {
      const list = await gw<FlowableVariable[]>('svc', `/workflow/runtime/process-instances/${enc(job.processInstanceId)}/variables`)
      const vars = Object.fromEntries(list.map((v) => [v.name, v.value]))
      let variables
      try {
        variables = await handler(job, vars)
      } catch (e) {
        if (retry) {
          const retries = Math.max((job.retries ?? 3) - 1, 0)
          await gw('svc', `/workflow-jobs/acquire/jobs/${job.id}/fail`, {
            method: 'POST',
            body: { workerId: 'test-worker', errorMessage: String((e as Error).message).slice(0, 500), retries, retryTimeout: 'PT1M' },
          })
          continue
        }
        variables = [{ name: 'workerError', type: 'string', value: String((e as Error).message).slice(0, 500) }]
      }
      await gw('svc', `/workflow-jobs/acquire/jobs/${job.id}/complete`, {
        method: 'POST',
        body: { workerId: 'test-worker', variables },
      })
    }
  }

  return { state, startApprovedByTp, installFetchMock, gw, runIssueWorkerTick }
}

async function bootApp(t: TestContext, sim: ReturnType<typeof createP2Platform>) {
  const users: Record<string, Partial<AuthUser>> = {
    'nv.mkt': { username: 'nv.mkt', name: 'Vũ Đức Long', roles: ['nhan-vien'], token: 'tok-nv' },
    'tp.mkt': { username: 'tp.mkt', name: 'Hoàng Thu Hà', roles: ['tp-mkt'], token: 'tok-tp' },
    giamdoc: { username: 'giamdoc', name: 'Đỗ Minh Quân', roles: ['ban-giam-doc'], token: 'tok-gd' },
    'qt.tc': { username: 'qt.tc', name: 'Quản trị tài chính', roles: ['quan-tri-quy-trinh', 'qt-tai-chinh'], token: 'tok-qtc' },
    'qt.mh': { username: 'qt.mh', name: 'Quản trị Mua hàng', roles: ['quan-tri-quy-trinh', 'tp-mh'], token: 'tok-qmh' },
    'qt.khac': { username: 'qt.khac', name: 'Quản trị nhóm khác', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'tok-qk' },
    'qt.ht': { username: 'qt.ht', name: 'Quản trị hệ thống', roles: ['quan-tri-he-thong'], token: 'tok-ht' },
  }
  const app = await buildApp({
    logger: false,
    gw: sim.gw,
    bffToken: async () => 'svc',
    ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    verifyUser: async (header) => {
      const key = header?.replace(/^Bearer\s+/, '')
      if (!key || !users[key]) throw new HttpError(401, 'Chưa đăng nhập')
      return users[key] as AuthUser
    },
  })
  t.after(() => app.close())
  const call = (method: InjectOptions['method'], url: string, payload?: InjectOptions['payload'], as = 'qt.tc') =>
    app.inject({ method, url, headers: { authorization: `Bearer ${as}` }, ...(payload !== undefined ? { payload } : {}) })
  return { app, call }
}

test('P2 Case 1 (QA30-D30-02): transient 503 on GET /data/document_events retries via worker and recovers -> 1 doc, 1 debit, 1 tpReview, 0 bgdReview', async (t) => {
  // Fail 2 reads of document_events with 503, then recover on read 3
  const sim = createP2Platform({ initialBudget: 17_100_000, headFault: (n) => (n <= 2 ? '503' : null) })
  sim.installFetchMock(t)
  const pi = sim.startApprovedByTp({ pid: 'pi-d30-02', title: '[QA30-D30-02] Mua bút ký và sổ tay 1 triệu', amount: 1_000_000 })

  // Attempt 1: 503 on GET /data/document_events -> MUST fail job for retry, NOT return issued=false -> bgdReview!
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(pi.bgdTasksCreated, 0, 'transient 503 must NOT route a 1M tpReview request to bgdReview')
  assert.equal(sim.state.tasks.length, 0, 'no bgdReview task created')
  assert.equal(sim.state.failReports.length, 1, 'worker reported failure back to Flowable for retry')
  assert.equal(sim.state.failReports[0].retries, 2, 'retries decremented 3 -> 2')
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetRemaining, 17_100_000)

  // Attempt 2: still 503 -> retries 2 -> 1, still 0 bgdReview
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(pi.bgdTasksCreated, 0)
  assert.equal(sim.state.failReports.length, 2)
  assert.equal(sim.state.failReports[1].retries, 1)

  // Attempt 3: 503 clears -> recovers cleanly!
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(pi.endActivityId, 'end-approved', 'request finished end-approved')
  assert.equal(pi.tpDecisions, 1, 'exact 1 tpReview decision')
  assert.equal(pi.bgdTasksCreated, 0, '0 bgdReview tasks created')
  assert.equal(sim.state.tasks.length, 0)
  assert.equal(sim.state.documents.length, 1, 'exact 1 document issued')
  assert.equal(sim.state.documentEvents.filter((e) => e.kind === 'cap').length, 1, 'exact 1 cap ledger event')
  assert.equal(sim.state.budgetDebits.length, 1, 'exact 1 budget debit')
  assert.equal(sim.state.budgetRemaining, 16_100_000, 'budget debited once by 1,000,000')
  assert.equal(sim.state.deadletterJobs.length, 0)
})

test('P2 Case 2a (committed-but-response-lost at issue_document): retry finds already-issued doc -> 1 doc, 1 debit, 1 tpReview, 0 bgdReview', async (t) => {
  const sim = createP2Platform({ initialBudget: 17_100_000, issueRpcFault: (n) => (n === 1 ? 'drop-after-commit' : null) })
  sim.installFetchMock(t)
  const pi = sim.startApprovedByTp({ pid: 'pi-drop-doc', title: 'Cấp phiếu đã commit nhưng rớt phản hồi', amount: 1_000_000 })

  // Attempt 1: issue_document commits in DB then drops response with 504 -> worker fails job for retry (NO bgdReview!)
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(sim.state.documents.length, 1, 'document committed in DB before response drop')
  assert.equal(sim.state.budgetDebits.length, 1, 'budget debited once in DB')
  assert.equal(sim.state.budgetRemaining, 16_100_000)
  assert.equal(pi.bgdTasksCreated, 0, 'lost response must NOT route to bgdReview')
  assert.equal(sim.state.failReports.length, 1)
  const docId = sim.state.documents[0].id
  const renderCallsAfter1 = sim.state.renderCalls
  const rpcCallsAfter1 = sim.state.issueRpcCalls

  // Attempt 2: retry finds existing document via findIssued and finishes without re-issuing or double-debiting!
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(pi.endActivityId, 'end-approved')
  assert.equal(pi.vars.documentId, docId, 'process receives exact original documentId')
  assert.equal(pi.tpDecisions, 1)
  assert.equal(pi.bgdTasksCreated, 0)
  assert.equal(sim.state.documents.length, 1, 'still exact 1 document')
  assert.equal(sim.state.documentEvents.filter((e) => e.kind === 'cap').length, 1, 'still exact 1 cap event')
  assert.equal(sim.state.budgetDebits.length, 1, 'still exact 1 budget debit')
  assert.equal(sim.state.budgetRemaining, 16_100_000)
  assert.equal(sim.state.renderCalls, renderCallsAfter1, 'did not re-render PDF on retry')
  assert.equal(sim.state.issueRpcCalls, rpcCallsAfter1, 'did not re-call issue_document on retry')
})

test('P2 Case 2b (committed doc, Flowable /complete drops with 503): retry re-uses existing doc -> 1 doc, 1 debit, 0 bgdReview', async (t) => {
  const sim = createP2Platform({ initialBudget: 17_100_000, completeFault: (n) => (n === 1 ? '503-before-commit' : null) })
  sim.installFetchMock(t)
  const pi = sim.startApprovedByTp({ pid: 'pi-drop-complete', title: 'Cấp xong nhưng mất phản hồi complete', amount: 1_000_000 })

  // Attempt 1: issue succeeds, then /complete fails with 503 (lock expires and job becomes acquirable again)
  await sim.runIssueWorkerTick({ retry: true }).catch(() => {})
  assert.equal(sim.state.documents.length, 1)
  assert.equal(pi.endTime, null, 'Flowable did not receive complete yet')
  assert.equal(pi.bgdTasksCreated, 0)

  // Attempt 2: worker re-acquires, findIssued finds existing doc, completes cleanly
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(pi.endActivityId, 'end-approved')
  assert.equal(sim.state.documents.length, 1)
  assert.equal(sim.state.documentEvents.filter((e) => e.kind === 'cap').length, 1)
  assert.equal(sim.state.budgetDebits.length, 1)
  assert.equal(sim.state.budgetRemaining, 16_100_000)
  assert.equal(pi.bgdTasksCreated, 0)
})

test('P2 Case 3 (prolonged 503 exhausts all 3 retries): parks in deadletter, visible to ops, recoverable via API, keeps tpReview authority with 0 bgdReview', async (t) => {
  const sim = createP2Platform({ initialBudget: 17_100_000, headFault: '503' })
  sim.installFetchMock(t)
  const pi = sim.startApprovedByTp({ pid: 'pi-dead-1', title: 'Lỗi 503 kéo dài hết lượt thử', amount: 1_000_000 })

  // Exhaust all 3 attempts (retries: 3 -> 2 -> 1 -> 0 -> deadletter)
  await sim.runIssueWorkerTick({ retry: true })
  await sim.runIssueWorkerTick({ retry: true })
  await sim.runIssueWorkerTick({ retry: true })

  assert.equal(sim.state.externalJobs.length, 0)
  assert.equal(sim.state.deadletterJobs.length, 1, 'job parked in Flowable deadletter after 3 failures')
  assert.equal(pi.bgdTasksCreated, 0, 'prolonged outage NEVER escalates 1M request to bgdReview')
  assert.equal(sim.state.tasks.length, 0)
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetRemaining, 17_100_000)

  const { call } = await bootApp(t, sim)

  // 1) Ban Giám đốc sees 0 tasks
  assert.equal((await call('GET', '/api/tasks', undefined, 'giamdoc')).json().length, 0)

  // 2) Process health shows deadLetters = 1
  const procRows = (await call('GET', '/api/admin/processes', undefined, 'qt.tc')).json()
  assert.equal(procRows[0].health.deadLetters, 1, 'admin process health flags 1 stuck automated step')

  // 3) Operator sees exact stuck issuing step & sanitized error; access control enforced
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'nv.mkt')).statusCode, 403)
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'tp.mkt')).statusCode, 403)
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.khac')).statusCode, 403)

  const dlRes = await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.tc')
  assert.equal(dlRes.statusCode, 200, dlRes.body)
  const dlItems = dlRes.json()
  assert.equal(dlItems.length, 1)
  assert.equal(dlItems[0].processInstanceId, 'pi-dead-1')
  assert.equal(dlItems[0].elementId, 'issue')
  assert.equal(dlItems[0].elementName, 'Cấp phiếu phê duyệt')
  assert.equal(dlItems[0].title, 'Lỗi 503 kéo dài hết lượt thử')
  assert.equal(dlItems[0].error, `${FIXED_TECH_ERR} (HTTP 503)`)

  // System admin (quan-tri-he-thong only) has no #/quan-ly entry and gets 403 consistently on deadletter APIs
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.ht')).statusCode, 403)

  // Unauthorized roles cannot trigger recovery (0 Flowable move calls)
  const jobId = dlItems[0].id
  assert.equal((await call('POST', `/api/admin/deadletters/${jobId}/retry`, {}, 'nv.mkt')).statusCode, 403)
  assert.equal((await call('POST', `/api/admin/deadletters/${jobId}/retry`, {}, 'qt.khac')).statusCode, 403)
  assert.equal((await call('POST', `/api/admin/deadletters/${jobId}/retry`, {}, 'qt.ht')).statusCode, 403)
  assert.equal(sim.state.deadletterMoves.length, 0)

  // 4) Outage clears; operator triggers recovery -> moves deadletter back to external worker queue
  sim.state.headFault = null
  const retryRes = await call('POST', `/api/admin/deadletters/${jobId}/retry`, {}, 'qt.tc')
  assert.equal(retryRes.statusCode, 200, retryRes.body)
  assert.equal(retryRes.json().ok, true)
  assert.deepEqual(sim.state.deadletterMoves, [jobId])
  assert.equal(sim.state.deadletterJobs.length, 0)
  assert.equal(sim.state.externalJobs.length, 1)
  assert.equal(sim.state.externalJobs[0].retries, 3)

  // 5) Worker runs recovered job -> exact 1 doc, 1 debit, 1 tpReview, 0 bgdReview, end-approved!
  await sim.runIssueWorkerTick({ retry: true })
  assert.equal(pi.endActivityId, 'end-approved')
  assert.equal(pi.tpDecisions, 1)
  assert.equal(pi.bgdTasksCreated, 0)
  assert.equal(sim.state.documents.length, 1)
  assert.equal(sim.state.documentEvents.filter((e) => e.kind === 'cap').length, 1)
  assert.equal(sim.state.budgetDebits.length, 1)
  assert.equal(sim.state.budgetRemaining, 16_100_000)
  assert.equal((await call('GET', '/api/admin/processes', undefined, 'qt.tc')).json()[0].health.deadLetters, 0)
})

test('P2 deadletter retry authorization: missing processDefinitionId, out-of-scope process, and in-scope process (0 move calls when refused)', async (t) => {
  const sim = createP2Platform()
  sim.installFetchMock(t)
  sim.state.deadletterJobs.push(
    { id: 'dl-missing-null', processDefinitionId: null, processInstanceId: 'pi-orphan-1', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', createTime: '2026-11-23T08:10:00.000Z', exceptionMessage: 'HTTP 503' },
    { id: 'dl-missing-empty', processDefinitionId: '', processInstanceId: 'pi-orphan-2', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', createTime: '2026-11-23T08:10:01.000Z', exceptionMessage: 'HTTP 503' },
    { id: 'dl-missing-colon', processDefinitionId: ':1:broken', processInstanceId: 'pi-orphan-3', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', createTime: '2026-11-23T08:10:02.000Z', exceptionMessage: 'HTTP 503' },
    { id: 'dl-unknown-proc', processDefinitionId: 'khong-ton-tai:1:def9', processInstanceId: 'pi-orphan-4', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', createTime: '2026-11-23T08:10:03.000Z', exceptionMessage: 'HTTP 503' },
    { id: 'dl-foreign-ncc', processDefinitionId: 'dang-ky-nha-cung-cap:1:def2', processInstanceId: 'pi-ncc-1', elementId: 'write1', elementName: 'Ghi vào danh sách nhà cung cấp', createTime: '2026-11-23T08:10:04.000Z', exceptionMessage: 'HTTP 502' },
    { id: 'dl-own-muasam', processDefinitionId: 'mua-sam:1:def1', processInstanceId: 'pi-own-1', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', createTime: '2026-11-23T08:10:05.000Z', exceptionMessage: 'HTTP 503' },
  )
  const { call } = await bootApp(t, sim)

  // 1) Missing / empty / malformed / unresolvable processDefinitionId -> 403 BEFORE move (0 Flowable move calls)
  for (const jobId of ['dl-missing-null', 'dl-missing-empty', 'dl-missing-colon', 'dl-unknown-proc']) {
    const res = await call('POST', `/api/admin/deadletters/${jobId}/retry`, {}, 'qt.tc')
    assert.equal(res.statusCode, 403, `${jobId} must be refused when owning process cannot be determined`)
  }
  assert.equal(sim.state.deadletterMoves.length, 0, 'missing processDefinitionId must trigger 0 Flowable move calls')

  // 2) Job belonging to out-of-scope process (dang-ky-nha-cung-cap, managed by tp-mh) -> 403 BEFORE move (0 Flowable move calls)
  assert.equal((await call('GET', '/api/admin/processes/dang-ky-nha-cung-cap/deadletters', undefined, 'qt.tc')).statusCode, 403)
  assert.equal((await call('POST', '/api/admin/deadletters/dl-foreign-ncc/retry', {}, 'qt.tc')).statusCode, 403)
  assert.equal(sim.state.deadletterMoves.length, 0, 'out-of-scope process must trigger 0 Flowable move calls')

  // 3) Job belonging to in-scope process (mua-sam, managed by qt-tai-chinh) -> 200 and exactly 1 move call
  const ownList = await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.tc')
  assert.equal(ownList.statusCode, 200, ownList.body)
  assert.deepEqual(ownList.json().map((j: { id: string }) => j.id), ['dl-own-muasam'])
  const ownRetry = await call('POST', '/api/admin/deadletters/dl-own-muasam/retry', {}, 'qt.tc')
  assert.equal(ownRetry.statusCode, 200, ownRetry.body)
  assert.deepEqual(sim.state.deadletterMoves, ['dl-own-muasam'])

  // 4) Single-process manager qt.mh (manages ONLY dang-ky-nha-cung-cap): cannot access mua-sam or missing processDefinitionId, can retry own job
  assert.equal((await call('POST', '/api/admin/deadletters/dl-missing-null/retry', {}, 'qt.mh')).statusCode, 403)
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.mh')).statusCode, 403)
  assert.deepEqual(sim.state.deadletterMoves, ['dl-own-muasam'])
  const nccRetry = await call('POST', '/api/admin/deadletters/dl-foreign-ncc/retry', {}, 'qt.mh')
  assert.equal(nccRetry.statusCode, 200, nccRetry.body)
  assert.deepEqual(sim.state.deadletterMoves, ['dl-own-muasam', 'dl-foreign-ncc'])
})

test('P2 UI/API entry consistency: quan-tri-he-thong only vs single-process quan-tri-quy-trinh (no expanded deploy/edit rights)', async (t) => {
  const sim = createP2Platform()
  sim.installFetchMock(t)
  sim.state.deadletterJobs.push(
    { id: 'dl-ncc-only', processDefinitionId: 'dang-ky-nha-cung-cap:1:def2', processInstanceId: 'pi-ncc-2', elementId: 'write1', elementName: 'Ghi vào danh sách nhà cung cấp', createTime: '2026-11-23T08:11:00.000Z', exceptionMessage: 'HTTP 503' },
    { id: 'dl-ms-only', processDefinitionId: 'mua-sam:1:def1', processInstanceId: 'pi-ms-2', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', createTime: '2026-11-23T08:11:01.000Z', exceptionMessage: 'HTTP 503' },
  )
  const { call } = await bootApp(t, sim)

  // Account with ONLY quan-tri-he-thong: no admin UI entry, cannot list/deploy processes, cannot view/retry deadletters (0 move calls)
  assert.equal(shown('admin', { roles: ['quan-tri-he-thong'] }), false)
  assert.equal(shown('system', { roles: ['quan-tri-he-thong'] }), true)
  assert.equal((await call('GET', '/api/admin/processes', undefined, 'qt.ht')).statusCode, 403)
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.ht')).statusCode, 403)
  assert.equal((await call('POST', '/api/admin/deadletters/dl-ms-only/retry', {}, 'qt.ht')).statusCode, 403)
  assert.equal(sim.state.deadletterMoves.length, 0)

  // Account managing ONLY one process (qt.mh -> dang-ky-nha-cung-cap): sees only that 1 process with deadLetters=1, can inspect & retry only it
  assert.equal(shown('admin', { roles: ['quan-tri-quy-trinh', 'tp-mh'] }), true)
  const procsRes = await call('GET', '/api/admin/processes', undefined, 'qt.mh')
  assert.equal(procsRes.statusCode, 200, procsRes.body)
  assert.deepEqual(procsRes.json().map((p: { key: string; health: { deadLetters: number } }) => [p.key, p.health.deadLetters]), [['dang-ky-nha-cung-cap', 1]])
  assert.equal((await call('GET', '/api/admin/processes/dang-ky-nha-cung-cap/deadletters', undefined, 'qt.mh')).statusCode, 200)
  assert.equal((await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.mh')).statusCode, 403)
  assert.equal((await call('POST', '/api/admin/deadletters/dl-ms-only/retry', {}, 'qt.mh')).statusCode, 403)
  assert.equal(sim.state.deadletterMoves.length, 0)
})

test('P2 fixed operational technical error message: worker output and legacy raw deadletter exceptionMessage never leak raw details', async (t) => {
  // 1) Worker error formatter produces fixed message + HTTP status when available
  const gw503 = Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), {
    detail: 'GET http://postgrest:3000/data/document_events?limit=1 -> 503 <html><title>503</title>token=secret</html>',
  })
  assert.equal(workers.workerErrorMessage(gw503), `${FIXED_TECH_ERR} (HTTP 503)`)
  assert.equal(workers.workerErrorMessage(new Error('S3 put: HTTP 500 http://storage:8333/attachments/k')), `${FIXED_TECH_ERR} (HTTP 500)`)
  assert.equal(workers.workerErrorMessage(new Error('connect ECONNREFUSED 172.18.0.5:5432 password=topsecret')), FIXED_TECH_ERR)

  // 2) Legacy deadletter jobs already storing raw exceptionMessage still return ONLY fixed operational text from list API
  const sim = createP2Platform()
  sim.installFetchMock(t)
  sim.state.processes.set('pi-legacy-1', { id: 'pi-legacy-1', vars: { title: 'Hồ sơ job cũ lỗi 503 thô' } })
  sim.state.processes.set('pi-legacy-2', { id: 'pi-legacy-2', vars: { title: 'Hồ sơ job cũ lỗi 500 S3' } })
  sim.state.processes.set('pi-legacy-3', { id: 'pi-legacy-3', vars: { title: 'Hồ sơ job cũ lỗi mạng/DB không mã HTTP' } })
  sim.state.processes.set('pi-legacy-4', { id: 'pi-legacy-4', vars: { title: 'Hồ sơ job cũ không có thông báo' } })
  sim.state.deadletterJobs.push(
    {
      id: 'dl-legacy-503',
      processDefinitionId: 'mua-sam:1:def1',
      processInstanceId: 'pi-legacy-1',
      elementId: 'issue',
      elementName: 'Cấp phiếu phê duyệt',
      createTime: '2026-11-23T08:01:00.000Z',
      exceptionMessage: 'POST http://postgrest:3000/data/document_events -> 503 <html><title>503</title></html> bearer=eyJhbGciOi',
    },
    {
      id: 'dl-legacy-500',
      processDefinitionId: 'mua-sam:1:def1',
      processInstanceId: 'pi-legacy-2',
      elementId: 'issue',
      elementName: 'Cấp phiếu phê duyệt',
      createTime: '2026-11-23T08:02:00.000Z',
      exceptionMessage: 'S3 put: HTTP 500 Internal Server Error\n    at putFile (/app/server/infra/platform.ts:100:25)',
    },
    {
      id: 'dl-legacy-raw',
      processDefinitionId: 'mua-sam:1:def1',
      processInstanceId: 'pi-legacy-3',
      elementId: 'issue',
      elementName: 'Cấp phiếu phê duyệt',
      createTime: '2026-11-23T08:03:00.000Z',
      exceptionMessage: 'connect ECONNREFUSED 172.18.0.5:5432 database="placetflow" password=secret\n    at TCPConnectWrap.afterConnect',
    },
    {
      id: 'dl-legacy-empty',
      processDefinitionId: 'mua-sam:1:def1',
      processInstanceId: 'pi-legacy-4',
      elementId: 'issue',
      elementName: 'Cấp phiếu phê duyệt',
      createTime: '2026-11-23T08:04:00.000Z',
      exceptionMessage: null,
    },
  )

  const { call } = await bootApp(t, sim)
  const res = await call('GET', '/api/admin/processes/mua-sam/deadletters', undefined, 'qt.tc')
  assert.equal(res.statusCode, 200, res.body)
  const items = res.json()
  assert.deepEqual(
    items.map((j: { id: string; error: string | null }) => [j.id, j.error]),
    [
      ['dl-legacy-503', `${FIXED_TECH_ERR} (HTTP 503)`],
      ['dl-legacy-500', `${FIXED_TECH_ERR} (HTTP 500)`],
      ['dl-legacy-raw', FIXED_TECH_ERR],
      ['dl-legacy-empty', null],
    ],
  )
  const body = res.body
  for (const leaked of ['postgrest', 'document_events', '<html>', 'bearer', 'eyJhbGciOi', 'putFile', 'platform.ts', 'ECONNREFUSED', '172.18.0.5', '5432', 'password', 'secret', 'TCPConnectWrap', 'S3 put', 'http://']) {
    assert.ok(!body.includes(leaked), `deadletter API leaked raw substring: ${leaked}`)
  }
})

test('P2 business refusals (dinh-muc, quota, ruleBlock) still return issued=false and route via notIssued for exception/escalation', async (t) => {
  // 1) Budget drained concurrently -> dinh-muc -> MUST escalate to bgdReview (no deadletter, no retry)
  {
    const sim = createP2Platform({ initialBudget: 500_000 }) // less than 1,000,000!
    sim.installFetchMock(t)
    const pi = sim.startApprovedByTp({ pid: 'pi-biz-budget', title: 'Hết ngân sách đồng thời', amount: 1_000_000 })
    await sim.runIssueWorkerTick({ retry: true })
    assert.equal(sim.state.failReports.length, 0, 'business refusal must NOT burn retries')
    assert.equal(sim.state.deadletterJobs.length, 0)
    assert.equal(pi.vars.issued, false)
    assert.match(pi.vars.issueError as string, /cấp duyệt cao hơn/)
    assert.equal(pi.bgdTasksCreated, 1, 'real budget exhaustion still escalates to bgdReview')
    assert.equal(sim.state.documents.length, 0)
  }

  // 2) Quota exceeded -> returns issued=false with quota message -> routes via notIssued
  {
    const sim = createP2Platform({ initialBudget: 17_100_000, issueRpcFault: 'quota' })
    sim.installFetchMock(t)
    const pi = sim.startApprovedByTp({ pid: 'pi-biz-quota', title: 'Vượt hạn mức giấy', amount: 1_000_000 })
    await sim.runIssueWorkerTick({ retry: true })
    assert.equal(sim.state.failReports.length, 0)
    assert.equal(pi.vars.issued, false)
    assert.match(pi.vars.issueError as string, /tối đa 1 giấy/)
    assert.equal(pi.bgdTasksCreated, 1)
  }

  // 3) Recheck rule failed without exceptionNote -> returns issued=false with rule reasons -> routes via notIssued
  {
    const sim = createP2Platform({ initialBudget: 17_100_000 })
    sim.installFetchMock(t)
    const pi = sim.startApprovedByTp({
      pid: 'pi-biz-rule',
      title: 'Thiếu điều kiện sau tra lại',
      amount: 1_000_000,
      rules: [{ reason: 'Nhà cung cấp chưa đăng ký' }],
      exceptionNote: '',
    })
    await sim.runIssueWorkerTick({ retry: true })
    assert.equal(sim.state.failReports.length, 0)
    assert.equal(pi.vars.issued, false)
    assert.match(pi.vars.issueError as string, /Nhà cung cấp chưa đăng ký/)
    assert.equal(pi.bgdTasksCreated, 1)
  }
})

test('P2 production worker wiring: server/index.ts starts issue-document with { retry: true }', () => {
  const src = readFileSync(new URL('../../index.ts', import.meta.url), 'utf8')
  assert.match(src, /startWorker\(\s*'issue-document'[\s\S]*?\{\s*retry:\s*true\s*\}/, 'issue-document worker must enable retry: true')
})
