// SPDX-License-Identifier: Apache-2.0
// Regression tests for P1 (completed decision missing its decision black box seal):
// fault injection at the POST /data/rpc/ghi_hop_den boundary for approvals, rejections,
// committed-but-response-lost drops, app restarts, mid-flight crashes, zero duplicate side effects,
// and pending-recovery observability.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import type { HopDenPayload, HopDenStore, LogLike } from '../types.ts'

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
const list = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))

type LocalVar = { name: string; value: unknown; type?: string; scope?: string }
type SimTask = { id: string; name: string; taskDefinitionKey: string; processInstanceId: string; processDefinitionId: string; assignee: string | null; group: string }
type SimHistoricTask = { id: string; processInstanceId: string; taskDefinitionKey: string; endTime: string | null; deleteReason: string | null; variables?: LocalVar[] }
type SimHopDenRow = HopDenPayload & {
  seq: number
  bam: string
  at: string
  hash: string
  noi_dung: {
    decidedAt?: string
    troLy?: unknown
    decider: { name: string }
    impact: null
    tinhToan: { budget: { approved: number; remaining: number } }
  }
}
type SimState = {
  version: number
  slice: ReturnType<typeof makeBudgetSlice>
  tasks: Map<string, SimTask>
  historicTasks: Map<string, SimHistoricTask>
  varsByPid: Map<string, Record<string, unknown>>
  completes: Array<{ taskId: string; pid: string; decision: unknown; by: unknown; localVars: LocalVar[] }>
  documents: Array<{ pid: string; taskId: string; by: unknown }>
  budgetDebits: Array<{ pid: string; amount: unknown }>
  sliceReads: number
  historicReads: number
  hopDenCalls: number
  hopDenRows: SimHopDenRow[]
  ledgerEvents: Array<{ seq: number; kind: string; task_id: string; actor: string; at: string; hash: string }>
  hopDenFault: string | null | ((p: HopDenPayload, calls: number) => string | null)
  flowableCompleteFault: string | null | ((taskId: string, body: unknown) => string | null)
  historicSequence: Map<string, Array<'404' | 'open' | 'ok'>>
  taskLocalVars: Map<string, LocalVar[]>
  now: () => number
  nextSeq: number
}
type MockUser = { username: string; name: string; roles: string[]; token: string }

function makeBudgetSlice(approvedAmount: number, version = 1) {
  return {
    budget: {
      key: 'Budget:mkt:2026',
      label: 'Ngân sách Phòng Marketing 2026',
      props: { unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000 },
    },
    nextBudget: null,
    unit: null,
    submitter: null,
    vendor: null,
    category: null,
    peers: approvedAmount > 0 ? [{
      key: `Request:import:BASE-${version}`,
      label: 'Đã chi trước đó',
      props: {
        unit: 'mkt', year: 2026, process: 'mua-sam', category: null, vendor: null,
        submitter: 'nv.mkt', status: 'approved', sentBack: false, reasons: [],
        amount: approvedAmount, submittedAt: '2026-03-01', decidedAt: '2026-03-01',
      },
    }] : [],
    vendorRecords: [],
    contacts: [],
    state: { version },
  }
}

function makeTempSpool(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'placetflow-p1-hopden-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// Stateful simulated Tier 1 (Flowable + PostgREST/Postgres api.hop_den + ledger + budget/documents).
// Mirrors real SQL idempotency on api.ghi_hop_den while allowing targeted fault injection right at
// the /data/rpc/ghi_hop_den boundary (before DB write OR after DB commit before caller receives response).
function createSimulatedPlatform(overrides: Partial<SimState> = {}) {
  const state: SimState = {
    version: 1,
    slice: makeBudgetSlice(510_000_000, 1), // 90M remaining at decision time
    tasks: new Map(),
    historicTasks: new Map(),
    varsByPid: new Map(),
    completes: [],
    documents: [],
    budgetDebits: [],
    sliceReads: 0,
    historicReads: 0,
    hopDenCalls: 0,
    hopDenRows: [],
    ledgerEvents: [],
    // Fault modes for /data/rpc/ghi_hop_den:
    //   null                -> succeed normally
    //   '503'               -> fail before DB commit (simulates APISIX 503 / PostgREST outage)
    //   'drop-after-commit' -> commit to hop_den + ledger, then throw network error before returning
    //   (p) => ...          -> custom hook returning mode string or null
    hopDenFault: null,
    // Fault modes for POST /workflow/runtime/tasks/:id:
    //   null                -> succeed normally
    //   'drop-after-commit' -> commit task completion in Flowable, then throw 504 before returning
    //   (taskId, body) => ...
    flowableCompleteFault: null,
    // Optional per-task historic lookup sequence: Map<taskId, Array<'404' | 'open' | 'ok'>>
    historicSequence: new Map(),
    taskLocalVars: new Map(),
    now: Date.now,
    nextSeq: 100,
    ...overrides,
  }

  function addTask({ id, pid, title, amount, unit = 'mkt', processKey = 'mua-sam', group = 'tp-mkt' }: { id: string; pid: string; title: string; amount: number; unit?: string; processKey?: string; group?: string }) {
    state.tasks.set(id, {
      id,
      name: 'Trưởng phòng duyệt',
      taskDefinitionKey: 'tpReview',
      processInstanceId: pid,
      processDefinitionId: `${processKey}:1:5`,
      assignee: null,
      group,
    })
    state.varsByPid.set(pid, {
      initiator: 'nv.mkt',
      title,
      soTien: amount,
      donVi: unit,
      fieldMeanings: 'soTien=amount, donVi=unit',
      aiVerdict: 'hop-le',
    })
  }

  // Simulates idempotent PostgreSQL api.ghi_hop_den(p jsonb)
  function commitHopDen(p: HopDenPayload) {
    const bam = sha256(JSON.stringify(p.noi_dung))
    const existing = state.hopDenRows.find((r) => r.task_id === p.task_id)
    if (existing) {
      if (existing.process_instance_id !== p.process_instance_id || existing.quy_trinh !== p.quy_trinh
        || existing.quyet_dinh !== p.quyet_dinh || existing.nguoi !== p.nguoi || existing.bam !== bam) {
        const err = new HttpError(502, 'Nền tảng từ chối yêu cầu')
        err.detail = 'POST /data/rpc/ghi_hop_den -> 409 {"code":"23505"}'
        throw err
      }
      return { seq: existing.seq, hash: existing.hash, bam: existing.bam, at: existing.at }
    }
    const seq = state.nextSeq++
    const at = new Date(state.now()).toISOString()
    const hash = sha256(`ev|${seq}|${p.task_id}|${bam}`)
    state.ledgerEvents.push({ seq, kind: 'quyet-dinh', task_id: p.task_id, actor: p.nguoi, at, hash })
    state.hopDenRows.push({ seq, ...p, bam, at, hash } as SimHopDenRow)
    return { seq, hash, bam, at }
  }

  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    if (path === '/data/rpc/ghi_hop_den') {
      state.hopDenCalls++
      const p = (opts.body as { p?: HopDenPayload } | undefined)?.p!
      const fault = typeof state.hopDenFault === 'function' ? state.hopDenFault(p, state.hopDenCalls) : state.hopDenFault
      if (fault === '503') {
        const err = new HttpError(502, 'Nền tảng từ chối yêu cầu')
        err.detail = 'POST /data/rpc/ghi_hop_den -> 503 <html><title>503 Service Temporarily Unavailable</title></html>'
        throw err
      }
      if (fault === 'drop-after-commit') {
        commitHopDen(p)
        const err = new HttpError(502, 'Nền tảng từ chối yêu cầu')
        err.detail = 'POST /data/rpc/ghi_hop_den -> 504 Gateway Time-out (connection reset after commit)'
        throw err
      }
      return commitHopDen(p)
    }

    if (path.startsWith('/data/hop_den?select=*&seq=eq.')) {
      const seq = Number(/seq=eq\.(\d+)/.exec(path)?.[1])
      return state.hopDenRows.filter((r) => r.seq === seq)
    }
    if (path === '/data/rpc/kiem_hop_den') {
      const row = state.hopDenRows.find((r) => r.seq === (opts.body as { p?: { seq?: number } } | undefined)?.p?.seq)
      if (!row) return null
      return { seq: row.seq, at: row.at, bam_khop: true, so_khop: true, chuoi_khop: true, dau_so: { seq: row.seq, hash: row.hash.slice(0, 32) } }
    }

    if (path.startsWith('/workflow/runtime/tasks/') && path.endsWith('/identitylinks')) {
      const id = decodeURIComponent(path.split('/')[4])
      const task = state.tasks.get(id)
      if (!task) throw new HttpError(404, 'Not found')
      return [{ type: 'candidate', group: task.group }]
    }

    if (path.startsWith('/workflow/runtime/tasks/')) {
      const id = decodeURIComponent(path.split('/')[4])
      const task = state.tasks.get(id)
      if (!task) {
        const err = new HttpError(404, 'Not found')
        err.detail = `POST /workflow/runtime/tasks/${id} -> 404`
        throw err
      }
      if (opts.method === 'POST') {
        const decision = (opts.body as { variables: LocalVar[] }).variables.find((v) => v.name === 'decision')?.value
        const by = (opts.body as { variables: LocalVar[] }).variables.find((v) => v.name === 'lastApprover')?.value
        const localVars = (opts.body as { variables: LocalVar[] }).variables.filter((v) => v.scope === 'local')
        const globalVars = (opts.body as { variables: LocalVar[] }).variables.filter((v) => v.scope !== 'local')
        state.completes.push({ taskId: id, pid: task.processInstanceId, decision, by, localVars })
        state.tasks.delete(id)
        const vars = { ...state.varsByPid.get(task.processInstanceId), ...Object.fromEntries(globalVars.map((v) => [v.name, v.value])) }
        state.varsByPid.set(task.processInstanceId, vars)
        state.taskLocalVars.set(id, localVars)
        state.historicTasks.set(id, {
          id,
          processInstanceId: task.processInstanceId,
          taskDefinitionKey: task.taskDefinitionKey,
          endTime: new Date(state.now()).toISOString(),
          deleteReason: null,
          variables: localVars,
        })
        // Simulate downstream issuing & budget debit ONLY when Flowable completes an approval
        if (decision === 'duyet') {
          state.documents.push({ pid: task.processInstanceId, taskId: id, by })
          state.budgetDebits.push({ pid: task.processInstanceId, amount: vars.soTien })
        }
        const fFault = typeof state.flowableCompleteFault === 'function' ? state.flowableCompleteFault(id, opts.body) : state.flowableCompleteFault
        if (fFault === 'drop-after-commit') {
          const err = new HttpError(502, 'Nền tảng từ chối yêu cầu')
          err.detail = `POST /workflow/runtime/tasks/${id} -> 504 Gateway Time-out (committed in Flowable)`
          throw err
        }
        return null
      }
      return task
    }

    if (path.startsWith('/workflow/history/historic-task-instances?')) {
      state.historicReads++
      const q = new URLSearchParams(path.split('?')[1])
      const id = q.get('taskId')!
      const seq = state.historicSequence.get(id)
      const mode = seq?.length ? seq.shift() : 'ok'
      if (mode === '404') return { data: [] }
      const h = state.historicTasks.get(id)
      if (!h) return { data: [] }
      if (mode === 'open') return { data: [{ ...h, endTime: null, variables: [] }] }
      const withVars = q.get('includeTaskLocalVariables') === 'true' ? (state.taskLocalVars.get(id) ?? h.variables ?? []) : []
      return { data: [{ ...h, variables: withVars }] }
    }

    if (path.startsWith('/workflow/history/historic-task-instances/')) {
      const id = decodeURIComponent(path.split('/').at(-1)!)
      const seq = state.historicSequence.get(id)
      const mode = seq?.length ? seq.shift() : 'ok'
      if (mode === '404') throw new HttpError(404, 'Not found')
      const h = state.historicTasks.get(id)
      if (!h) throw new HttpError(404, 'Not found')
      if (mode === 'open') return { ...h, endTime: null, variables: [] }
      return h
    }

    if (path.startsWith('/workflow/history/historic-variable-instances?')) {
      const q = new URLSearchParams(path.split('?')[1])
      if (q.has('taskId')) {
        const id = q.get('taskId')!
        return { data: (state.taskLocalVars.get(id) ?? []).map((v) => ({ taskId: id, variable: v })) }
      }
      const pid = q.get('processInstanceId')!
      return { data: Object.entries(state.varsByPid.get(pid) ?? {}).map(([name, value]) => ({ variable: { name, value } })) }
    }

    if (path.startsWith('/workflow/form/form-data?processDefinitionId=')) {
      return { formProperties: [{ id: 'title', name: 'Nội dung', type: 'string', writable: true }, { id: 'soTien', name: 'Số tiền', type: 'long', writable: true }] }
    }

    if (path.startsWith('/workflow/runtime/process-instances/') && !path.endsWith('/variables')) {
      const pid = decodeURIComponent(path.split('/').at(-1)!)
      return { id: pid, processDefinitionId: 'mua-sam:1:5', processDefinitionName: 'Mua sắm' }
    }

    if (path.startsWith('/workflow/form/form-data?taskId=')) {
      return {
        formProperties: [
          { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'tu-choi' }, { id: 'bo-sung' }] },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true },
        ],
      }
    }

    if (path.startsWith('/workflow/runtime/process-instances/') && path.endsWith('/variables')) {
      const pid = decodeURIComponent(path.split('/')[4])
      return list(state.varsByPid.get(pid) ?? {})
    }

    if (path.startsWith('/workflow/history/historic-process-instances/')) {
      const pid = decodeURIComponent(path.split('/').at(-1)!)
      return { id: pid, startTime: '2026-11-23T01:00:00.000Z' }
    }

    if (path === '/data/rpc/ekg_state') return { version: state.version, syncedAt: '2026-11-23T02:00:00Z', error: null, errorAt: null }
    if (path === '/data/rpc/ekg_slice') {
      state.sliceReads++
      return state.slice
    }
    if (path.startsWith('/data/nguon_ngoai?') || path.startsWith('/data/ekg_nguon?')) return []
    if (path.startsWith('/data/cau_hinh?')) return []
    if (path === '/data/') return {}
    if (path === '/data/ns_can_bo?select=ho_ten&ma_cb=eq.tp.mkt') return [{ ho_ten: 'Hoàng Thu Hà' }]
    if (path === '/workflow/management/engine') return { name: 'default', version: '7.1.0' }
    if (path === '/data/webhook_trang_thai') return [{ cho: 0, loi: 0, gui_cuoi: null }]
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      return { total: 2, data: [{ id: 'mua-sam:1:5', key: 'mua-sam', name: 'Mua sắm' }, { id: 'thanh-toan:1:5', key: 'thanh-toan', name: 'Thanh toán' }] }
    }
    if (opts.raw) {
      const mgr = path.includes('mua-sam') ? 'qt-mua' : 'qt-tt'
      return `<?xml version="1.0" encoding="UTF-8"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="x" isExecutable="true"><dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${mgr}</flowable:value></extensionElements></dataObject><startEvent id="s"/></process></definitions>`
    }
    throw new Error(`Unexpected gateway request: ${opts.method ?? 'GET'} ${path}`)
  }

  return { state, addTask, gw }
}

type BootOpts = {
  spoolDir?: string
  user?: MockUser
  now?: () => number
  hopDenStore?: HopDenStore
  hopDenLog?: LogLike
}

async function bootApp(t: TestContext, sim: ReturnType<typeof createSimulatedPlatform>, { spoolDir, user, now = Date.now, hopDenStore, hopDenLog }: BootOpts = {}) {
  const users: Record<string, MockUser> = {
    'tp.mkt': { username: 'tp.mkt', name: 'Hoàng Thu Hà', roles: ['tp-mkt'], token: 'tok-tp' },
    'nv.mkt': { username: 'nv.mkt', name: 'Vũ Đức Long', roles: ['nhan-vien'], token: 'tok-nv' },
    giamdoc: { username: 'giamdoc', name: 'Đỗ Minh Quân', roles: ['ban-giam-doc'], token: 'tok-gd' },
    'qt.ht': { username: 'qt.ht', name: 'Quản trị hệ thống', roles: ['quan-tri-he-thong'], token: 'tok-ht' },
    'qt.mua': { username: 'qt.mua', name: 'Quản trị mua sắm', roles: ['quan-tri-quy-trinh', 'qt-mua'], token: 'tok-qm' },
  }
  const activeUser = user ?? users['tp.mkt']
  const app = await buildApp({
    logger: false,
    gw: sim.gw,
    bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    narrateImpact: async () => ({ text: 'Tóm tắt', by: 'template' }),
    verifyUser: async (header: string | undefined) => {
      const key = header?.replace(/^Bearer\s+/, '')
      if (!key) throw new HttpError(401, 'Chưa đăng nhập')
      return users[key] as AuthUser ?? activeUser as AuthUser
    },
    fetch: async (url: string | URL) => {
      if (String(url).endsWith('/data/')) return { status: 401, ok: false }
      if (String(url).includes('/models')) return { status: 200, ok: true, json: async () => ({ data: [{ id: 'qwen3:4b-instruct' }] }) }
      return { status: 200, ok: true, json: async () => ({}) }
    },
    hopDenSpoolDir: spoolDir,
    hopDenStore,
    hopDenNow: now,
    hopDenLog,
  } as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: string | object, as = 'tp.mkt') =>
    app.inject({ method, url, headers: { authorization: `Bearer ${as}` }, ...(payload !== undefined ? { payload } : {}) })
  return { app, call }
}

test('P1 approval (duyet): 503 at ghi_hop_den queues decision-time snapshot, exposes pending status, and recovers exact 1 seal without re-deciding or using later budget', async (t) => {
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: '503' })
  sim.addTask({ id: 'task-approve-1', pid: 'pi-approve-1', title: 'Mua giấy in A4', amount: 15_000_000 })

  const { app, call } = await bootApp(t, sim, { spoolDir })
  const res = await call('POST', '/api/tasks/task-approve-1', { values: { decision: 'duyet', comment: 'Đồng ý chi' } }, 'tp.mkt')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(sim.state.completes.length, 1, 'Flowable completed once')
  assert.equal(sim.state.documents.length, 1, 'document issued once')
  assert.equal(sim.state.budgetDebits.length, 1, 'budget debited once')
  assert.equal(sim.state.hopDenRows.length, 0, 'hop_den write failed with 503')

  // Observability MUST detect the pending seal immediately
  const statusRes = await call('GET', '/api/admin/status', undefined, 'qt.ht')
  assert.equal(statusRes.statusCode, 200, statusRes.body)
  assert.equal(statusRes.json().hopDen?.pending, 1, 'admin status reports 1 pending black box seal')

  const pendingRes = await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')
  assert.equal(pendingRes.statusCode, 200, pendingRes.body)
  assert.equal(pendingRes.json().pending, 1)
  assert.equal(pendingRes.json().items[0].taskId, 'task-approve-1')
  assert.equal(pendingRes.json().items[0].decision, 'duyet')
  assert.equal(pendingRes.json().items[0].by, 'tp.mkt')

  // Mutate current budget AFTER the decision (590M already spent -> only 10M left, completely different from decision time!)
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(590_000_000, 2)
  const sliceReadsBeforeRecovery = sim.state.sliceReads

  // Service recovers; run recovery flush
  sim.state.hopDenFault = null
  assert.ok(app.hopDenOutbox, 'app must expose hopDenOutbox for recovery')
  await app.hopDenOutbox.flush({ force: true })

  // Exactly 1 seal with decision-time facts (90M available before 15M -> 75M remaining, NOT current 10M!)
  assert.equal(sim.state.hopDenRows.length, 1)
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.task_id, 'task-approve-1')
  assert.equal(seal.process_instance_id, 'pi-approve-1')
  assert.equal(seal.quyet_dinh, 'duyet')
  assert.equal(seal.nguoi, 'tp.mkt')
  assert.equal(seal.noi_dung.decider.name, 'Hoàng Thu Hà')
  assert.equal(seal.noi_dung.tinhToan.budget.approved, 510_000_000, 'must preserve exact decision-time approved budget')
  assert.equal(seal.noi_dung.tinhToan.budget.remaining, 75_000_000, 'must preserve exact decision-time remaining budget')

  // Zero duplicate side effects & zero re-reads of current EKG budget
  assert.equal(sim.state.completes.length, 1, 'recovery must not complete Flowable task again')
  assert.equal(sim.state.documents.length, 1, 'recovery must not issue document again')
  assert.equal(sim.state.budgetDebits.length, 1, 'recovery must not debit budget again')
  assert.equal(sim.state.sliceReads, sliceReadsBeforeRecovery, 'recovery must not recompute impact from current budget')

  // Pending queue is now empty
  const pendingAfter = await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')
  assert.equal(pendingAfter.json().pending, 0)
  assert.deepEqual(pendingAfter.json().items, [])
})

test('P1 rejection (tu-choi): 503 at ghi_hop_den recovers exact 1 rejection seal with 0 documents and 0 budget debits', async (t) => {
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: '503' })
  sim.addTask({ id: 'task-reject-1', pid: 'pi-reject-1', title: 'Mua file càng cua', amount: 1_200_000 })

  const { app, call } = await bootApp(t, sim, { spoolDir })
  const res = await call('POST', '/api/tasks/task-reject-1', { values: { decision: 'tu-choi', comment: 'Chưa cần thiết' } }, 'tp.mkt')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(sim.state.completes.length, 1)
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetDebits.length, 0)
  assert.equal(sim.state.hopDenRows.length, 0)

  sim.state.hopDenFault = null
  await app.hopDenOutbox.flush({ force: true })

  assert.equal(sim.state.hopDenRows.length, 1)
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.task_id, 'task-reject-1')
  assert.equal(seal.process_instance_id, 'pi-reject-1')
  assert.equal(seal.quyet_dinh, 'tu-choi')
  assert.equal(seal.nguoi, 'tp.mkt')
  assert.equal(seal.noi_dung.tinhToan.budget.approved, 510_000_000)
  assert.equal(sim.state.completes.length, 1)
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetDebits.length, 0)
})

test('P1 committed-but-response-lost: ghi_hop_den commits in DB then drops response; recovery retries safely and leaves exact 1 seal & 1 ledger event', async (t) => {
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: 'drop-after-commit' })
  sim.addTask({ id: 'task-drop-1', pid: 'pi-drop-1', title: 'Thanh toán hóa đơn', amount: 1_700_000, processKey: 'thanh-toan' })

  const { app, call } = await bootApp(t, sim, { spoolDir })
  const res = await call('POST', '/api/tasks/task-drop-1', { values: { decision: 'duyet' } }, 'tp.mkt')
  assert.equal(res.statusCode, 200, res.body)

  // DB already committed row #1, yet caller saw an error and kept it pending
  assert.equal(sim.state.hopDenRows.length, 1, 'DB committed before response dropped')
  assert.equal(sim.state.ledgerEvents.length, 1)
  const origSeq = sim.state.hopDenRows[0].seq
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().pending, 1)

  // Network recovers -> retry calls ghi_hop_den again -> idempotent DB returns original seal, NO duplicate row!
  sim.state.hopDenFault = null
  await app.hopDenOutbox.flush({ force: true })

  assert.equal(sim.state.hopDenCalls, 2, 'retry was attempted after missed response')
  assert.equal(sim.state.hopDenRows.length, 1, 'must still have exactly 1 hop_den row')
  assert.equal(sim.state.ledgerEvents.length, 1, 'must still have exactly 1 ledger event')
  assert.equal(sim.state.hopDenRows[0].seq, origSeq, 'original seal preserved')
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().pending, 0)
  assert.equal(sim.state.completes.length, 1)
  assert.equal(sim.state.documents.length, 1)
  assert.equal(sim.state.budgetDebits.length, 1)
})

test('P1 app restart durability: pending seals (duyet, tu-choi, batch troLy) survive full app restart and recover cleanly on new instance', async (t) => {
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: '503' })
  sim.addTask({ id: 'task-r1', pid: 'pi-r1', title: 'Đơn duyệt trước restart', amount: 2_000_000 })
  sim.addTask({ id: 'task-r2', pid: 'pi-r2', title: 'Đơn từ chối trước restart', amount: 3_000_000 })

  // Instance 1 completes both decisions while ghi_hop_den returns 503, then shuts down
  const inst1 = await bootApp(t, sim, { spoolDir })
  assert.equal((await inst1.call('POST', '/api/tasks/batch', {
    ids: ['task-r1'],
    troLy: { viec: 'duyet-nhanh', cau: 'duyệt giúp hồ sơ hợp lệ' },
  }, 'tp.mkt')).json().done.length, 1)
  assert.equal((await inst1.call('POST', '/api/tasks/task-r2', { values: { decision: 'tu-choi', comment: 'Hủy' } }, 'tp.mkt')).statusCode, 200)
  assert.equal(sim.state.hopDenRows.length, 0)
  assert.equal(sim.state.completes.length, 2)
  assert.equal(sim.state.documents.length, 1)
  assert.equal(sim.state.budgetDebits.length, 1)
  await inst1.app.close()

  // Budget changes drastically while app is down
  sim.state.version = 3
  sim.state.slice = makeBudgetSlice(595_000_000, 3)

  // Instance 2 starts fresh against the same spoolDir after service recovers
  sim.state.hopDenFault = null
  const inst2 = await bootApp(t, sim, { spoolDir })
  assert.equal((await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().pending, 2, 'new app instance sees both persisted seals before flush')

  await inst2.app.hopDenOutbox.flush({ onStartup: true })

  assert.equal(sim.state.hopDenRows.length, 2)
  const r1 = sim.state.hopDenRows.find((r) => r.task_id === 'task-r1')
  const r2 = sim.state.hopDenRows.find((r) => r.task_id === 'task-r2')
  assert.ok(r1 && r2)
  assert.equal(r1.quyet_dinh, 'duyet')
  assert.deepEqual(r1.noi_dung.troLy, { viec: 'duyet-nhanh', cau: 'duyệt giúp hồ sơ hợp lệ' })
  assert.equal(r1.noi_dung.tinhToan.budget.approved, 510_000_000, 'preserved decision-time budget across restart')
  assert.equal(r2.quyet_dinh, 'tu-choi')
  assert.equal(r2.nguoi, 'tp.mkt')
  assert.equal(sim.state.completes.length, 2, 'no duplicate Flowable complete across restart')
  assert.equal(sim.state.documents.length, 1, 'no duplicate document across restart')
  assert.equal(sim.state.budgetDebits.length, 1, 'no duplicate budget debit across restart')
  assert.equal((await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().pending, 0)
})

test('P1 mid-flight crash recovery: seals only matching winner, discards ONLY on definitive evidence (cancelled or other winning attemptId), keeps uncertain history in reconciling', async (t) => {
  let clock = Date.parse('2026-11-23T03:00:00.000Z')
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ now })
  sim.addTask({ id: 'task-committed', pid: 'pi-c1', title: 'Đã xong trong Flowable', amount: 1_000_000 })
  sim.addTask({ id: 'task-unconfirmed', pid: 'pi-c2', title: 'Chưa thấy lịch sử Flowable', amount: 1_000_000 })
  sim.addTask({ id: 'task-cancelled', pid: 'pi-c3', title: 'Đã bị hủy trong Flowable', amount: 1_000_000 })
  sim.addTask({ id: 'task-other-winner', pid: 'pi-c4', title: 'Đã có lần bấm khác thắng', amount: 1_000_000 })

  const inst1 = await bootApp(t, sim, { spoolDir, now })
  assert.ok(inst1.app.hopDenOutbox, 'app must expose hopDenOutbox')

  // Simulate four mid-flight staging files left behind by an abrupt crash during Flowable complete
  const committedAttemptId = await inst1.app.hopDenOutbox.stage({
    process_instance_id: 'pi-c1', task_id: 'task-committed', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt',
    noi_dung: { v: 1, request: { pid: 'pi-c1', title: 'Đã xong trong Flowable' }, decider: { username: 'tp.mkt', name: 'Hoàng Thu Hà' }, impact: { budget: { approved: 510_000_000 } } },
  })
  await inst1.app.hopDenOutbox.stage({
    process_instance_id: 'pi-c2', task_id: 'task-unconfirmed', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt',
    noi_dung: { v: 1, request: { pid: 'pi-c2', title: 'Chưa thấy lịch sử Flowable' }, decider: { username: 'tp.mkt', name: 'Hoàng Thu Hà' } },
  })
  await inst1.app.hopDenOutbox.stage({
    process_instance_id: 'pi-c3', task_id: 'task-cancelled', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt',
    noi_dung: { v: 1, request: { pid: 'pi-c3', title: 'Đã bị hủy trong Flowable' }, decider: { username: 'tp.mkt', name: 'Hoàng Thu Hà' } },
  })
  await inst1.app.hopDenOutbox.stage({
    process_instance_id: 'pi-c4', task_id: 'task-other-winner', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt',
    noi_dung: { v: 1, request: { pid: 'pi-c4', title: 'Đã có lần bấm khác thắng' }, decider: { username: 'tp.mkt', name: 'Hoàng Thu Hà' } },
  })

  // Flowable outcomes:
  // 1) task-committed finished with matching attemptId -> promote & seal
  sim.state.taskLocalVars.set('task-committed', [{ name: 'hopDenAttemptId', type: 'string', value: committedAttemptId, scope: 'local' }])
  sim.state.historicTasks.set('task-committed', { id: 'task-committed', processInstanceId: 'pi-c1', taskDefinitionKey: 'tpReview', endTime: '2026-11-23T03:00:00Z', deleteReason: null })
  // 2) task-unconfirmed has no history record -> MUST NOT be auto-discarded even after 3+ misses
  // 3) task-cancelled was definitively cancelled -> discard immediately
  sim.state.historicTasks.set('task-cancelled', { id: 'task-cancelled', processInstanceId: 'pi-c3', taskDefinitionKey: 'tpReview', endTime: '2026-11-23T03:00:01Z', deleteReason: 'deleted' })
  // 4) task-other-winner finished with a DIFFERENT hopDenAttemptId -> discard immediately
  sim.state.taskLocalVars.set('task-other-winner', [{ name: 'hopDenAttemptId', type: 'string', value: 'winning-other-attempt-id', scope: 'local' }])
  sim.state.historicTasks.set('task-other-winner', { id: 'task-other-winner', processInstanceId: 'pi-c4', taskDefinitionKey: 'tpReview', endTime: '2026-11-23T03:00:02Z', deleteReason: null })
  await inst1.app.close()

  const warnings: Array<{ obj: { task?: string; verifyMisses?: number }; msg?: string }> = []
  const fakeLog: LogLike = { info() {}, warn(obj: Record<string, unknown> | string, msg?: string) { warnings.push({ obj, msg } as { obj: { task?: string; verifyMisses?: number }; msg?: string }) }, error() {} }
  const inst2 = await bootApp(t, sim, { spoolDir, now, hopDenLog: fakeLog })
  // Before flush, all 4 orphaned staging files are immediately visible as reconciling
  assert.equal((await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().reconciling, 4)

  await inst2.app.hopDenOutbox.flush({ onStartup: true })
  assert.equal(sim.state.hopDenRows.length, 1, 'only task-committed must be sealed')
  assert.equal(sim.state.hopDenRows[0].task_id, 'task-committed')
  // task-cancelled and task-other-winner were definitively discarded; ONLY task-unconfirmed remains reconciling
  const after1 = (await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(after1.reconciling, 1)
  assert.equal(after1.items[0].taskId, 'task-unconfirmed')
  assert.equal(after1.items[0].verifyMisses, 1)

  // After 3+ consecutive misses without definitive business evidence, task-unconfirmed STILL stays in reconciling & emits a warning
  clock += 10_000
  await inst2.app.hopDenOutbox.flush({ force: true })
  clock += 20_000
  await inst2.app.hopDenOutbox.flush({ force: true })
  clock += 35_000
  await inst2.app.hopDenOutbox.flush({ force: true })

  assert.equal(sim.state.hopDenRows.length, 1)
  const after4 = (await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(after4.reconciling, 1, 'uncertain task without definitive cancellation/other-winner must stay in reconciling')
  assert.equal(after4.items[0].taskId, 'task-unconfirmed')
  assert.equal(after4.items[0].verifyMisses, 4)
  assert.equal(after4.items[0].ageMs, 65_000)
  assert.ok(warnings.some((w) => w.obj?.task === 'task-unconfirmed' && w.obj?.verifyMisses! >= 3), 'repeated misses emit operator warning')
})

test('P1 observability access control: /api/hop-den/cho refuses plain staff and scopes process admins to managed processes', async (t) => {
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: '503' })
  sim.addTask({ id: 'task-m1', pid: 'pi-m1', title: 'Đơn mua sắm', amount: 1_000_000, processKey: 'mua-sam' })
  sim.addTask({ id: 'task-t1', pid: 'pi-t1', title: 'Đơn thanh toán', amount: 1_000_000, processKey: 'thanh-toan' })

  const { call } = await bootApp(t, sim, { spoolDir })
  await call('POST', '/api/tasks/task-m1', { values: { decision: 'duyet' } }, 'tp.mkt')
  await call('POST', '/api/tasks/task-t1', { values: { decision: 'duyet' } }, 'tp.mkt')

  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'nv.mkt')).statusCode, 403)
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().pending, 2)
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'qt.ht')).json().pending, 2)
  // Process admin managing only mua-sam sees only mua-sam pending seal
  const qm = await call('GET', '/api/hop-den/cho', undefined, 'qt.mua')
  assert.equal(qm.statusCode, 200, qm.body)
  assert.equal(qm.json().pending, 1)
  assert.equal(qm.json().items[0].processKey, 'mua-sam')
})

test('P1 concurrent race: losing 409 caller discards only its own staging file and never erases the winner\'s pending seal', async (t) => {
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: '503' })
  sim.addTask({ id: 'task-race-1', pid: 'pi-race-1', title: 'Đơn hai tab bấm cùng lúc', amount: 1_100_000 })

  const { app, call } = await bootApp(t, sim, { spoolDir })
  const winnerPayload = {
    process_instance_id: 'pi-race-1', task_id: 'task-race-1', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt',
    noi_dung: { v: 1, request: { pid: 'pi-race-1' }, decider: { username: 'tp.mkt', name: 'Hoàng Thu Hà' }, impact: { budget: { approved: 510_000_000 } } },
  }
  const loserPayload = {
    process_instance_id: 'pi-race-1', task_id: 'task-race-1', quy_trinh: 'mua-sam', quyet_dinh: 'tu-choi', nguoi: 'tp.mkt2',
    noi_dung: { v: 1, request: { pid: 'pi-race-1' }, decider: { username: 'tp.mkt2', name: 'Người thứ hai' } },
  }
  // Both stage concurrently before Flowable decides the winner
  const winnerStage = await app.hopDenOutbox.stage(winnerPayload)
  const loserStage = await app.hopDenOutbox.stage(loserPayload)
  // Winner commits in Flowable, gets 503 on ghi_hop_den; loser gets 409 and discards its own stage
  await app.hopDenOutbox.confirm(winnerStage, winnerPayload)
  await app.hopDenOutbox.discard(loserStage)

  sim.state.hopDenFault = null
  await app.hopDenOutbox.flush({ force: true })

  assert.equal(sim.state.hopDenRows.length, 1)
  assert.equal(sim.state.hopDenRows[0].nguoi, 'tp.mkt')
  assert.equal(sim.state.hopDenRows[0].quyet_dinh, 'duyet')
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().pending, 0)
})

test('P1 staging write failure: refusing before Flowable complete leaves task untouched with 0 documents and 0 debits', async (t) => {
  const sim = createSimulatedPlatform()
  sim.addTask({ id: 'task-stage-fail', pid: 'pi-stage-fail', title: 'Đơn lỗi ghi đĩa staging', amount: 4_000_000 })
  const brokenStore = {
    async write() { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }) },
    async remove() {},
    async list() { return [] },
  }
  const { call } = await bootApp(t, sim, { hopDenStore: brokenStore })
  const res = await call('POST', '/api/tasks/task-stage-fail', { values: { decision: 'duyet' } }, 'tp.mkt')
  assert.equal(res.statusCode, 503, `expected 503 when staging fails, got ${res.statusCode}: ${res.body}`)
  assert.equal(sim.state.completes.length, 0, 'Flowable must NOT complete when staging write fails')
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetDebits.length, 0)
  assert.equal(sim.state.tasks.has('task-stage-fail'), true, 'task stays open for retry')
})

test('P1 lost response after Flowable commit: staging is preserved as reconciling, visible in status, and recovered via attemptId after restart', async (t) => {
  let clock = Date.parse('2026-11-23T07:50:00.000Z')
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ flowableCompleteFault: 'drop-after-commit', now })
  sim.addTask({ id: 'task-fl-drop', pid: 'pi-fl-drop', title: 'Mất phản hồi sau Flowable commit', amount: 8_000_000 })

  const inst1 = await bootApp(t, sim, { spoolDir, now })
  const res = await inst1.call('POST', '/api/tasks/task-fl-drop', { values: { decision: 'duyet', comment: 'Duyệt trước khi rớt mạng' } }, 'tp.mkt')
  assert.equal(res.statusCode, 502, 'uncertain Flowable timeout surfaces 502 to caller')
  assert.equal(sim.state.completes.length, 1, 'Flowable DID commit once')
  assert.equal(sim.state.documents.length, 1)
  assert.equal(sim.state.budgetDebits.length, 1)
  assert.equal(sim.state.hopDenRows.length, 0)
  // Flowable must have received the click's unique attemptId as a task-local variable
  assert.ok(sim.state.completes[0].localVars.some((v) => v.name === 'hopDenAttemptId' && v.value), 'winning Flowable complete carries task-local hopDenAttemptId')

  // Operational status MUST detect the unreconciled record immediately
  const st1 = (await inst1.call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(st1.hopDen.reconciling, 1, 'admin status reports 1 record awaiting reconciliation')
  assert.equal(st1.hopDen.total, 1)
  const cho1 = (await inst1.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(cho1.reconciling, 1)
  assert.equal(cho1.items.length, 1)
  assert.equal(cho1.items[0].stage, 'reconciling')
  assert.equal(cho1.items[0].taskId, 'task-fl-drop')
  await inst1.app.close()

  // Budget changes drastically and 25 minutes pass before restart recovery
  clock += 25 * 60_000
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(595_000_000, 2)
  sim.state.flowableCompleteFault = null

  const inst2 = await bootApp(t, sim, { spoolDir, now })
  await inst2.app.hopDenOutbox.flush({ onStartup: true })

  assert.equal(sim.state.hopDenRows.length, 1)
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.task_id, 'task-fl-drop')
  assert.equal(seal.quyet_dinh, 'duyet')
  assert.equal(seal.nguoi, 'tp.mkt')
  assert.equal(seal.noi_dung.tinhToan.budget.approved, 510_000_000, 'preserved decision-time budget')
  assert.equal(sim.state.completes.length, 1, 'no re-complete on recovery')
  assert.equal(sim.state.documents.length, 1, 'no re-issue on recovery')
  assert.equal(sim.state.budgetDebits.length, 1, 'no double debit on recovery')
  const st2 = (await inst2.call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(st2.hopDen.pending, 0)
  assert.equal(st2.hopDen.reconciling, 0)
  assert.equal(st2.hopDen.total, 0)
})

test('P1 delayed Flowable history: history missing then open then appearing later still recovers exact seal without premature discard', async (t) => {
  let clock = Date.parse('2026-11-23T08:00:00.000Z')
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ flowableCompleteFault: 'drop-after-commit', now })
  sim.addTask({ id: 'task-lag-1', pid: 'pi-lag-1', title: 'Lịch sử Flowable trễ', amount: 3_500_000 })
  // Check 1: history not visible yet (404/empty); Check 2: still shows open (endTime null); Check 3: materialized!
  sim.state.historicSequence.set('task-lag-1', ['404', 'open', 'ok'])

  const { app, call } = await bootApp(t, sim, { spoolDir, now })
  assert.equal((await call('POST', '/api/tasks/task-lag-1', { values: { decision: 'tu-choi', comment: 'Từ chối' } }, 'tp.mkt')).statusCode, 502)

  // Flush #1 -> history returns empty; must NOT discard, must stay visible in reconciling status
  await app.hopDenOutbox.flush({ force: true })
  assert.equal(sim.state.hopDenRows.length, 0)
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().reconciling, 1, 'kept after 1st miss')

  // Flush #2 -> history returns endTime: null; still must NOT discard
  clock += 10_000
  await app.hopDenOutbox.flush({ force: true })
  assert.equal(sim.state.hopDenRows.length, 0)
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().reconciling, 1, 'kept after 2nd miss')

  // Flush #3 -> history now materialized with winning hopDenAttemptId -> recovers exact rejection seal!
  clock += 20_000
  await app.hopDenOutbox.flush({ force: true })
  assert.equal(sim.state.hopDenRows.length, 1, 'recovered once history materialized')
  assert.equal(sim.state.hopDenRows[0].task_id, 'task-lag-1')
  assert.equal(sim.state.hopDenRows[0].quyet_dinh, 'tu-choi')
  assert.equal(sim.state.hopDenRows[0].nguoi, 'tp.mkt')
  assert.equal((await call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().total, 0)
})

test('P1 same account two tabs opposite decisions (2nd click wins): recovers 2nd click snapshot, NOT 1st file-ordered click', async (t) => {
  let clock = Date.parse('2026-11-23T09:00:00.000Z')
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ now })
  sim.addTask({ id: 'task-2tab', pid: 'pi-2tab', title: 'Hai tab cùng tài khoản trái ngược', amount: 6_000_000 })

  const inst1 = await bootApp(t, sim, { spoolDir, now })
  // Tab 1 (tp.mkt) clicks DUYET at T1 (earlier capturedAt -> sorts FIRST on disk!), with earlier budget 510M
  const tab1Payload = {
    process_instance_id: 'pi-2tab', task_id: 'task-2tab', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt',
    noi_dung: { v: 1, decidedAt: new Date(clock).toISOString(), request: { pid: 'pi-2tab', title: 'Hai tab cùng tài khoản trái ngược' },
      decider: { username: 'tp.mkt', name: 'Hoàng Thu Hà' }, impact: { level: 'thap', budget: { approved: 510_000_000, amount: 6_000_000, limit: 600_000_000 } } },
  }
  const tab1StageId = await inst1.app.hopDenOutbox.stage(tab1Payload)
  // Simulate Tab 1 suffering an uncertain timeout before Flowable accepted it (so its staging file stays on disk!)
  await inst1.app.hopDenOutbox.markReconciling(tab1StageId, new HttpError(502, 'timeout'))

  // 5 seconds later, budget updated slightly (515M) and Tab 2 (SAME user tp.mkt!) clicks TU-CHOI and WINS Flowable, then loses response!
  clock += 5_000
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(515_000_000, 2)
  sim.state.flowableCompleteFault = 'drop-after-commit'
  const tab2Res = await inst1.call('POST', '/api/tasks/task-2tab', { values: { decision: 'tu-choi', comment: 'Tab 2 từ chối' } }, 'tp.mkt')
  assert.equal(tab2Res.statusCode, 502)
  assert.equal(sim.state.completes.length, 1)
  assert.equal(sim.state.completes[0].decision, 'tu-choi', 'Tab 2 won Flowable')
  assert.equal(sim.state.documents.length, 0, 'rejection issues 0 documents')
  assert.equal(sim.state.budgetDebits.length, 0, 'rejection debits 0 budget')

  // Both staging files exist on disk for the same task & same user; Tab 1 sorts first by capturedAt!
  const before = (await inst1.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(before.reconciling, 2, 'both staged attempts exist before reconciliation')
  await inst1.app.close()

  // Restart & recover -> MUST pick Tab 2 (tu-choi, 515M snapshot), discard Tab 1 (duyet, 510M snapshot)!
  clock += 60_000
  sim.state.flowableCompleteFault = null
  const inst2 = await bootApp(t, sim, { spoolDir, now })
  await inst2.app.hopDenOutbox.flush({ onStartup: true })

  assert.equal(sim.state.hopDenRows.length, 1, 'exactly one seal written')
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.task_id, 'task-2tab')
  assert.equal(seal.nguoi, 'tp.mkt')
  assert.equal(seal.quyet_dinh, 'tu-choi', 'must seal Tab 2 winning decision (tu-choi), NOT Tab 1 (duyet)')
  assert.equal(seal.noi_dung.tinhToan.budget.approved, 515_000_000, 'must seal Tab 2 exact snapshot (515M), NOT Tab 1 (510M)')
  assert.equal(seal.noi_dung.decidedAt, '2026-11-23T09:00:05.000Z', 'decidedAt must match Tab 2 click time')
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetDebits.length, 0)
  assert.equal((await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json().total, 0)
})

test('P1 process loops back to same review step (tpReview round 1 vs round 2): round 1 still reconciles accurately after round 2 overwrote process variables', async (t) => {
  let clock = Date.parse('2026-11-23T10:00:00.000Z')
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ now })
  sim.addTask({ id: 'task-loop-r1', pid: 'pi-loop-1', title: 'Đơn quay lại bước Trưởng phòng duyệt', amount: 9_000_000 })

  const { app, call } = await bootApp(t, sim, { spoolDir, now })
  // Round 1: tp.mkt returns for supplement (bo-sung), Flowable commits then drops response
  sim.state.flowableCompleteFault = 'drop-after-commit'
  assert.equal((await call('POST', '/api/tasks/task-loop-r1', { values: { decision: 'bo-sung', comment: 'Thiếu báo giá' } }, 'tp.mkt')).statusCode, 502)

  // Before Round 1 reconciles, requester supplements and process returns to SAME taskDefinitionKey 'tpReview' (new task id!)
  clock += 10 * 60_000
  sim.state.flowableCompleteFault = null
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(540_000_000, 2)
  sim.addTask({ id: 'task-loop-r2', pid: 'pi-loop-1', title: 'Đơn quay lại bước Trưởng phòng duyệt', amount: 9_000_000, group: 'ban-giam-doc' })
  // Round 2 is decided by giamdoc (OVERWRITES process-level tpReview_by, lastApprover, decision!)
  assert.equal((await call('POST', '/api/tasks/task-loop-r2', { values: { decision: 'duyet', comment: 'Đã đủ báo giá' } }, 'giamdoc')).statusCode, 200)
  assert.equal(sim.state.hopDenRows.length, 1, 'round 2 sealed immediately')
  assert.equal(sim.state.varsByPid.get('pi-loop-1')!.tpReview_by, 'giamdoc', 'process-level variable overwritten by round 2')

  // Now Round 1 reconciles -> MUST match task-loop-r1's own task-local attemptId despite round 2 overwriting process vars!
  clock += 5 * 60_000
  await app.hopDenOutbox.flush({ force: true })

  assert.equal(sim.state.hopDenRows.length, 2, 'both round 1 and round 2 sealed')
  const r1 = sim.state.hopDenRows.find((r) => r.task_id === 'task-loop-r1')
  const r2 = sim.state.hopDenRows.find((r) => r.task_id === 'task-loop-r2')
  assert.ok(r1 && r2)
  assert.equal(r1.nguoi, 'tp.mkt')
  assert.equal(r1.quyet_dinh, 'bo-sung')
  assert.equal(r1.noi_dung.tinhToan.budget.approved, 510_000_000, 'round 1 kept its own 510M snapshot')
  assert.equal(r2.nguoi, 'giamdoc')
  assert.equal(r2.quyet_dinh, 'duyet')
  assert.equal(r2.noi_dung.tinhToan.budget.approved, 540_000_000, 'round 2 kept its own 540M snapshot')
})

test('P1 late recovery timestamps: preserves distinct decidedAt (decision time) and at (ledger seal time) on record and API', async (t) => {
  const T0 = '2026-11-23T07:50:00.000Z'
  const T1 = '2026-11-23T08:25:00.000Z'
  let clock = Date.parse(T0)
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ hopDenFault: '503', now })
  sim.addTask({ id: 'task-late-ts', pid: 'pi-late-ts', title: 'Đơn phục hồi muộn 35 phút', amount: 5_000_000 })

  const { app, call } = await bootApp(t, sim, { spoolDir, now })
  assert.equal((await call('POST', '/api/tasks/task-late-ts', { values: { decision: 'duyet' } }, 'tp.mkt')).statusCode, 200)

  const stBefore = (await call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(stBefore.hopDen.pending, 1)
  assert.equal(stBefore.hopDen.reconciling, 0)
  assert.equal(stBefore.hopDen.oldestAt, T0)
  assert.equal(stBefore.hopDen.lastRecoveredAt, null)

  // Advance clock 35 minutes and change budget before recovery
  clock = Date.parse(T1)
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(585_000_000, 2)
  sim.state.hopDenFault = null
  await app.hopDenOutbox.flush({ force: true })

  assert.equal(sim.state.hopDenRows.length, 1)
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.noi_dung.decidedAt, T0, 'noi_dung.decidedAt preserves exact original decision timestamp')
  assert.equal(seal.at, T1, 'api.hop_den.at records actual ledger sealing timestamp')

  const rec = (await call('GET', `/api/hop-den/${seal.seq}`, undefined, 'giamdoc')).json()
  assert.equal(rec.decidedAt, T0, 'GET /api/hop-den/:seq exposes original decision time')
  assert.equal(rec.at, T1, 'GET /api/hop-den/:seq exposes ledger seal time')
  assert.equal(rec.body.tinhToan.budget.approved, 510_000_000)

  const stAfter = (await call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(stAfter.hopDen.pending, 0)
  assert.equal(stAfter.hopDen.reconciling, 0)
  assert.equal(stAfter.hopDen.total, 0)
  assert.equal(stAfter.hopDen.lastRecoveredAt, T1)
})

test('P1 not-completed empty history 3x + app restart -> 4th read matches hopDenAttemptId: never auto-discards, backs off, exposes age, seals original snapshot once with 0 re-complete', async (t) => {
  const T0 = '2026-11-23T11:00:00.000Z'
  let clock = Date.parse(T0)
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ flowableCompleteFault: 'drop-after-commit', now })
  sim.addTask({ id: 'task-empty-3x', pid: 'pi-empty-3x', title: 'Lịch sử rỗng 3 lần rồi mới hiện sau restart', amount: 15_000_000 })
  sim.state.historicSequence.set('task-empty-3x', ['404', '404', '404', 'ok'])

  const warnings: Array<{ obj: { task?: string; verifyMisses?: number }; msg?: string }> = []
  const fakeLog: LogLike = { info() {}, warn(obj: Record<string, unknown> | string, msg?: string) { warnings.push({ obj, msg } as { obj: { task?: string; verifyMisses?: number }; msg?: string }) }, error() {} }
  const inst1 = await bootApp(t, sim, { spoolDir, now, hopDenLog: fakeLog })

  // Flowable commits decision with task-local hopDenAttemptId, then app loses response (504 -> 502)
  const res = await inst1.call('POST', '/api/tasks/task-empty-3x', { values: { decision: 'duyet', comment: 'Duyệt trước khi rớt phản hồi' } }, 'tp.mkt')
  assert.equal(res.statusCode, 502)
  assert.equal(sim.state.completes.length, 1, 'Flowable committed once')
  assert.equal(sim.state.documents.length, 1)
  assert.equal(sim.state.budgetDebits.length, 1)
  assert.equal(sim.state.hopDenRows.length, 0)
  const sliceReadsAtDecision = sim.state.sliceReads

  // Read #1 (at T0): empty -> kept in reconciling, nextTry = T0 + 5s
  await inst1.app.hopDenOutbox.flush()
  assert.equal(sim.state.historicReads, 1)
  let cho = (await inst1.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(cho.reconciling, 1)
  assert.equal(cho.items[0].verifyMisses, 1)
  const delay1 = Date.parse(cho.items[0].nextTry) - clock
  assert.equal(delay1, 5_000, '1st miss schedules +5s backoff')

  // Regular flush before nextTry (+4s) must NOT hit Flowable history
  clock += 4_000
  await inst1.app.hopDenOutbox.flush()
  assert.equal(sim.state.historicReads, 1, 'backoff respected before 2nd read')

  // Read #2 (at T0 + 5s): empty -> kept in reconciling, nextTry grows to +15s
  clock += 1_000
  await inst1.app.hopDenOutbox.flush()
  assert.equal(sim.state.historicReads, 2)
  cho = (await inst1.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(cho.reconciling, 1)
  assert.equal(cho.items[0].verifyMisses, 2)
  const delay2 = Date.parse(cho.items[0].nextTry) - clock
  assert.equal(delay2, 15_000, '2nd miss increases backoff to +15s')
  assert.ok(delay2 > delay1, 'backoff strictly increases between retries')

  // Regular flush before nextTry (+10s) must NOT hit Flowable history
  clock += 10_000
  await inst1.app.hopDenOutbox.flush()
  assert.equal(sim.state.historicReads, 2, 'backoff respected before 3rd read')

  // Read #3 (at T0 + 20s): empty -> STILL kept in reconciling (NEVER deleted!), nextTry grows to +30s, warning emitted
  clock += 5_000
  await inst1.app.hopDenOutbox.flush()
  assert.equal(sim.state.historicReads, 3)
  cho = (await inst1.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(cho.reconciling, 1, 'must NOT discard after 3rd empty history read')
  assert.equal(cho.items[0].verifyMisses, 3)
  const delay3 = Date.parse(cho.items[0].nextTry) - clock
  assert.equal(delay3, 30_000, '3rd miss increases backoff to +30s')
  assert.ok(delay3 > delay2, 'backoff strictly increases again on 3rd miss')
  assert.ok(warnings.some((w) => w.obj?.task === 'task-empty-3x' && w.obj?.verifyMisses === 3), '3rd miss logs operator warning')

  // Close instance 1, advance 10 minutes, and change current budget dramatically before restart
  await inst1.app.close()
  clock += 10 * 60_000
  const expectedAgeMs = clock - Date.parse(T0)
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(590_000_000, 2)
  sim.state.flowableCompleteFault = null

  // Boot instance 2 on same spoolDir: BEFORE 4th read, operational status MUST still show 1 reconciling & snapshot age
  const inst2 = await bootApp(t, sim, { spoolDir, now, hopDenLog: fakeLog })
  const stBefore4 = (await inst2.call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(stBefore4.hopDen.reconciling, 1, 'before 4th read after restart, admin status still shows 1 reconciling')
  assert.equal(stBefore4.hopDen.pending, 0)
  assert.equal(stBefore4.hopDen.total, 1)
  assert.equal(stBefore4.hopDen.oldestAt, T0, 'admin status exposes original snapshot timestamp')
  assert.equal(stBefore4.hopDen.oldestAgeMs, expectedAgeMs, 'admin status exposes snapshot age')

  const choBefore4 = (await inst2.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(choBefore4.reconciling, 1)
  assert.equal(choBefore4.oldestAt, T0)
  assert.equal(choBefore4.oldestAgeMs, expectedAgeMs)
  assert.equal(choBefore4.items[0].ageMs, expectedAgeMs)
  assert.equal(choBefore4.items[0].verifyMisses, 3)

  // Read #4 (after restart): history now returns matching hopDenAttemptId -> recovers exact 1 seal with original snapshot!
  await inst2.app.hopDenOutbox.flush({ onStartup: true })
  assert.equal(sim.state.historicReads, 4)
  assert.equal(sim.state.hopDenRows.length, 1, 'exact 1 black box seal created')
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.task_id, 'task-empty-3x')
  assert.equal(seal.quyet_dinh, 'duyet')
  assert.equal(seal.nguoi, 'tp.mkt')
  assert.equal(seal.noi_dung.decidedAt, T0, 'original decision timestamp preserved')
  assert.equal(seal.noi_dung.tinhToan.budget.approved, 510_000_000, 'original decision-time budget preserved (not 590M)')
  assert.equal(seal.noi_dung.tinhToan.budget.remaining, 75_000_000, 'original decision-time remaining preserved')
  assert.equal(sim.state.completes.length, 1, 'Flowable complete MUST NOT be called a second time')
  assert.equal(sim.state.documents.length, 1, 'no duplicate document issued')
  assert.equal(sim.state.budgetDebits.length, 1, 'no duplicate budget debit')
  assert.equal(sim.state.sliceReads, sliceReadsAtDecision, 'no recomputation from current budget')

  const stAfter4 = (await inst2.call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(stAfter4.hopDen.reconciling, 0)
  assert.equal(stAfter4.hopDen.pending, 0)
  assert.equal(stAfter4.hopDen.total, 0)
})

test('P1 not-completed endTime:null 3x + app restart -> 4th read completes with hopDenAttemptId: stays reconciling, exposes age, seals original snapshot once with 0 re-complete', async (t) => {
  const T0 = '2026-11-23T12:00:00.000Z'
  let clock = Date.parse(T0)
  const now = () => clock
  const spoolDir = makeTempSpool(t)
  const sim = createSimulatedPlatform({ flowableCompleteFault: 'drop-after-commit', now })
  sim.addTask({ id: 'task-open-3x', pid: 'pi-open-3x', title: 'Lịch sử trả endTime null 3 lần rồi mới xong', amount: 12_000_000 })
  sim.state.historicSequence.set('task-open-3x', ['open', 'open', 'open', 'ok'])

  const warnings: Array<{ obj: { task?: string; verifyMisses?: number }; msg?: string }> = []
  const fakeLog: LogLike = { info() {}, warn(obj: Record<string, unknown> | string, msg?: string) { warnings.push({ obj, msg } as { obj: { task?: string; verifyMisses?: number }; msg?: string }) }, error() {} }
  const inst1 = await bootApp(t, sim, { spoolDir, now, hopDenLog: fakeLog })

  const res = await inst1.call('POST', '/api/tasks/task-open-3x', { values: { decision: 'tu-choi', comment: 'Chưa đủ chứng từ' } }, 'tp.mkt')
  assert.equal(res.statusCode, 502)
  assert.equal(sim.state.completes.length, 1)
  assert.equal(sim.state.hopDenRows.length, 0)

  // Three consecutive reads where historic task exists with endTime: null -> backoff 5s -> 15s -> 30s, never discarded
  await inst1.app.hopDenOutbox.flush() // read 1 (+5s)
  clock += 5_000
  await inst1.app.hopDenOutbox.flush() // read 2 (+15s)
  clock += 15_000
  await inst1.app.hopDenOutbox.flush() // read 3 (+30s)
  assert.equal(sim.state.historicReads, 3)

  const cho3 = (await inst1.call('GET', '/api/hop-den/cho', undefined, 'giamdoc')).json()
  assert.equal(cho3.reconciling, 1, 'endTime:null 3x must stay in reconciling')
  assert.equal(cho3.items[0].verifyMisses, 3)
  assert.equal(Date.parse(cho3.items[0].nextTry) - clock, 30_000)
  assert.ok(warnings.some((w) => w.obj?.task === 'task-open-3x' && w.obj?.verifyMisses === 3))
  await inst1.app.close()

  // Restart 15 minutes later with mutated budget
  clock += 15 * 60_000
  const expectedAgeMs = clock - Date.parse(T0)
  sim.state.version = 2
  sim.state.slice = makeBudgetSlice(580_000_000, 2)
  sim.state.flowableCompleteFault = null

  const inst2 = await bootApp(t, sim, { spoolDir, now, hopDenLog: fakeLog })
  const stBefore4 = (await inst2.call('GET', '/api/admin/status', undefined, 'qt.ht')).json()
  assert.equal(stBefore4.hopDen.reconciling, 1, 'before 4th read after restart, still 1 reconciling')
  assert.equal(stBefore4.hopDen.oldestAt, T0)
  assert.equal(stBefore4.hopDen.oldestAgeMs, expectedAgeMs)

  // 4th read sees completed task with matching hopDenAttemptId -> recovers exact 1 seal with original snapshot
  await inst2.app.hopDenOutbox.flush({ onStartup: true })
  assert.equal(sim.state.historicReads, 4)
  assert.equal(sim.state.hopDenRows.length, 1)
  const [seal] = sim.state.hopDenRows
  assert.equal(seal.task_id, 'task-open-3x')
  assert.equal(seal.quyet_dinh, 'tu-choi')
  assert.equal(seal.nguoi, 'tp.mkt')
  assert.equal(seal.noi_dung.decidedAt, T0)
  assert.equal(seal.noi_dung.tinhToan.budget.approved, 510_000_000, 'preserved original 510M snapshot')
  assert.equal(sim.state.completes.length, 1, 'Flowable complete not called again')
  assert.equal(sim.state.documents.length, 0)
  assert.equal(sim.state.budgetDebits.length, 0)
  assert.equal((await inst2.call('GET', '/api/admin/status', undefined, 'qt.ht')).json().hopDen.total, 0)
})
