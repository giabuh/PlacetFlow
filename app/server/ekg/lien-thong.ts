// SPDX-License-Identifier: Apache-2.0
// The confirmations of spec 2 (C3, C6): each proposal or conflict is one task of the platform's own process in the owning
// head's inbox, and the ekg-lien-thong worker applies the head's decision in the database. ekg.de_xuat holds the content;
// Flowable carries only its id, kind, title and the head group.
import { HttpError } from '../errors.ts'
import { LIEN_THONG, isSystemProcess } from '../workflow/system.ts'
import { ADMIN_UNIT, qualityOf } from './quality.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import { viewOf } from './phieu.ts'
import type { PhieuRoute } from './phieu.ts'
import type {
  BffTokenFn,
  EkgLog,
  ErrorWithDetail,
  FlowableJob,
  FlowableTask,
  FlowableVariable,
  GwFn,
  LinkRow,
  PhieuRow,
  PhieuView,
  RegistryEntry,
  UnitRow,
} from './types.ts'

const enc = encodeURIComponent
// The decisions of each kind, as the process's form enum lists them; REST completion does not enforce the enum.
const DECISIONS: Record<string, string[]> = { nguon: ['duyet', 'tra-lai'], gop: ['dong-y', 'khong-phai'], 'xung-dot': ['da-sua', 'chap-nhan'] }
const filled = (v: unknown): boolean => String(v ?? '').trim() !== ''
// The steps that carry a data change ticket (Liên thông, luồng ghi): the state its ticket must be in and the decisions they take.
const TICKET_STEPS: Record<string, { state: string; decisions: string[] }> = { confirmTicket: { state: 'cho-xac-nhan', decisions: ['ap-dung', 'tu-choi'] },
  applyFile: { state: 'dang-ap-dung', decisions: ['da-sua'] }, applyOwn: { state: 'dang-ap-dung', decisions: ['da-sua'] } }
type RouteVar = { name: string; type: 'string'; value: string }
// What the gateway after the worker reads; '' leaves no task.
const routeVars = (r: Pick<PhieuRoute, 'muc' | 'nguoi'> | null | undefined): RouteVar[] => [{ name: 'mucApDung', type: 'string', value: r?.muc ?? '' }, { name: 'nguoiApDung', type: 'string', value: r?.nguoi ?? '' }]

export type DeXuatRecord = {
  id: number
  loai: string
  trang_thai: string
  don_vi?: string
  noi_dung: {
    title?: string
    buoc?: string
    phieu?: PhieuView
    master?: unknown
    values?: string[]
    candidates?: Array<{ key: string }>
    [key: string]: unknown
  }
  ket_qua?: unknown
}

export type LienThongTask = Pick<FlowableTask, 'id' | 'name' | 'processInstanceId'> & {
  taskDefinitionKey?: string
  processDefinitionId?: string
}

export type LienThongPhieuDep = {
  decide: (svc: string, input: { id: number; pid: string; decision: string; by: string; note: string }) => Promise<Pick<PhieuRoute, 'muc' | 'nguoi' | 'nhom'> | null>
  fromConflict: (svc: string, input: { deXuatId: number; pid: string; decision: string; by: string; note: string; giaTri: string | null }) => Promise<Pick<PhieuRoute, 'muc' | 'nguoi' | 'nhom'> | null>
}

export interface LienThongService {
  reconcile(svc: string, rows: { units?: UnitRow[]; registry: RegistryEntry[]; records: Record<string, Array<Record<string, unknown>>>; links?: LinkRow[] }, readAt?: string): Promise<void>
  proposalOf(svc: string, task: LienThongTask): Promise<DeXuatRecord>
  check(svc: string, task: LienThongTask, values?: Record<string, unknown>): Promise<DeXuatRecord>
  decide(job: unknown, vars: unknown): Promise<RouteVar[]>
  register(svc: string, entry: Record<string, unknown> & { noi_dung?: { title?: string } }, group: string, confirmedBy?: string): Promise<{ id: number; confirmed: boolean }>
  unregister(svc: string, view: string): Promise<boolean>
}

export function createLienThong({ gw, bffToken, log, touch = () => {}, phieu = null }: {
  gw: GwFn
  bffToken: BffTokenFn
  log: EkgLog
  touch?: () => void
  phieu?: LienThongPhieuDep | null
}): LienThongService {
  const rpc = <T = unknown>(svc: string, fn: string, p: Record<string, unknown>): Promise<T> => gw(svc, `/data/rpc/${fn}`, { method: 'POST', body: { p } }) as Promise<T>

  // An instance already gone (finished, or removed by an earlier attempt) is not an error.
  async function close(svc: string, pids: string[] | null | undefined): Promise<void> {
    for (const pid of pids ?? []) {
      await gw(svc, `/workflow/runtime/process-instances/${enc(pid)}`, { method: 'DELETE' }).catch((err: ErrorWithDetail) => {
        if (err.status !== 404) log.warn({ err, detail: err.detail, pid }, 'ekg: instance not closed')
      })
    }
  }

  async function startOne(svc: string, item: { id: number; loai: string; title?: string }, group: string): Promise<string | null> {
    const variables = [['loai', item.loai], ['deXuatId', String(item.id)], ['title', item.title ?? ''], ['nhomXuLy', group]]
      .map(([name, value]) => ({ name, type: 'string', value }))
    const pi = await gw(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionKey: LIEN_THONG, variables } }) as { id: string }
    // Two starts raced, or the proposal closed meanwhile: the first instance stays, this one goes.
    if (await rpc(svc, 'ekg_de_xuat_gan', { id: item.id, pid: pi.id })) return pi.id
    await close(svc, [pi.id])
    return null
  }

  async function reconcile(svc: string, rows: { units?: UnitRow[]; registry: RegistryEntry[]; records: Record<string, Array<Record<string, unknown>>>; links?: LinkRow[] }, readAt?: string): Promise<void> {
    const heads = new Map((rows.units ?? []).filter((u) => u.nhom_truong).map((u) => [u.ma_dv, u.nhom_truong!]))
    const { start = [], close: gone = [] } = await rpc<{ start?: Array<{ id: number; loai: string; don_vi: string; title?: string }>; close?: string[] }>(svc, 'ekg_de_xuat_dong_bo', { items: qualityOf(rows), readAt })
    await close(svc, gone)
    for (const item of start) {
      const group = item.don_vi === ADMIN_UNIT ? SYSTEM_ADMIN : heads.get(item.don_vi)
      if (!group) { log.warn({ id: item.id, unit: item.don_vi }, 'ekg: no head group for a proposal'); continue }
      // The proposal stays open without an instance: the next sync returns it in `start` again.
      await startOne(svc, item, group).catch((err: ErrorWithDetail) => log.warn({ err, detail: err.detail, id: item.id }, 'ekg: confirmation task not started'))
    }
  }

  async function proposalOf(svc: string, task: LienThongTask): Promise<DeXuatRecord> {
    if (TICKET_STEPS[task.taskDefinitionKey!]) {
      const [r] = await gw(svc, `/data/phieu_du_lieu?process_instance_id=eq.${enc(task.processInstanceId)}&select=*&order=id.desc&limit=1`) as PhieuRow[]
      if (!r) throw new HttpError(404, 'Không còn phiếu thay đổi dữ liệu cho việc này')
      return { id: r.id, loai: 'phieu', trang_thai: r.trang_thai, noi_dung: { title: task.name, buoc: task.taskDefinitionKey, phieu: viewOf(r) } }
    }
    const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`) as FlowableVariable[]
    const id = Number(vars.find((v) => v.name === 'deXuatId')?.value)
    const [found] = Number.isInteger(id)
      ? await gw(svc, `/data/ekg_de_xuat?id=eq.${id}&process_instance_id=eq.${enc(task.processInstanceId)}&select=id,loai,trang_thai,don_vi,noi_dung,ket_qua`) as DeXuatRecord[]
      : [] as DeXuatRecord[]
    if (!found) throw new HttpError(404, 'Không còn nội dung cần xác nhận cho việc này')
    return found
  }

  // Form properties cannot say "required when": the completion route asks here first (spec 2, C6).
  async function check(svc: string, task: LienThongTask, values: Record<string, unknown> = {}): Promise<DeXuatRecord> {
    // A task whose proposal is closed or gone is one a failed close() left behind: remove it, or it never leaves the inbox.
    const dead = (): Promise<void> => close(svc, [task.processInstanceId])
    // Only proposalOf's own not-found (no gateway detail): a gateway 404 says nothing about the proposal.
    const d = await proposalOf(svc, task).catch(async (e: ErrorWithDetail) => { if (e.status === 404 && !e.detail) await dead(); throw e })
    const step = TICKET_STEPS[task.taskDefinitionKey!]
    if (step) {
      if (d.trang_thai !== step.state) { await dead(); throw new HttpError(409, 'Phiếu này đã được xử lý') }
      if (!step.decisions.includes(values.decision as string)) throw new HttpError(400, 'Quyết định không hợp lệ cho việc này')
      if (values.decision === 'tu-choi' && !filled(values.lyDo)) throw new HttpError(400, 'Hãy ghi lý do không đồng ý')
      return d
    }
    if (d.trang_thai !== 'mo') { await dead(); throw new HttpError(409, 'Nội dung này đã được xử lý') }
    if (!DECISIONS[d.loai]?.includes(values.decision as string)) throw new HttpError(400, 'Quyết định không hợp lệ cho việc này')
    if (d.loai === 'nguon' && values.decision === 'tra-lai' && !filled(values.yKien)) throw new HttpError(400, 'Hãy ghi ý kiến khi trả lại')
    if (d.loai === 'xung-dot' && values.decision === 'chap-nhan' && !filled(values.lyDo)) throw new HttpError(400, 'Hãy ghi lý do khác biệt là đúng')
    if (d.loai === 'xung-dot' && values.decision === 'da-sua' && !d.noi_dung?.master && !(d.noi_dung?.values ?? []).includes(values.giaTriDung as string)) {
      throw new HttpError(400, 'Hãy chọn giá trị đúng trong các giá trị đang lệch')
    }
    if (d.loai === 'gop' && values.decision === 'dong-y' && !(d.noi_dung?.candidates ?? []).some((c) => c.key === values.ungVien)) {
      throw new HttpError(400, 'Hãy chọn một nhà cung cấp trong danh sách gợi ý')
    }
    return d
  }

  // The worker of topic ekg-lien-thong, which uploads cannot use (validate.ts TOPICS); the database binds the decision to
  // the instance that carries the proposal (42501 otherwise) and applies it once.
  async function decide(job: FlowableJob, vars: Record<string, unknown>): Promise<RouteVar[]> {
    if (!isSystemProcess(job.processDefinitionId)) throw new Error(`ekg-lien-thong: job ${job.id} is not from a system process`)
    const svc = await bffToken()
    const by = (vars.lastApprover as string | undefined) ?? ''
    const note = String(vars.yKien || vars.lyDo || '')
    if (vars.loai === 'phieu') return routeVars(await phieu?.decide(svc, { id: Number(vars.phieuId), pid: job.processInstanceId, decision: vars.decision as string, by, note }))
    let out: { applied?: boolean; reason?: string } | null
    try {
      out = await rpc(svc, 'ekg_quyet_dinh', { id: Number(vars.deXuatId), pid: job.processInstanceId, decision: vars.decision, by, note, vendor: vars.ungVien || null })
    } catch (e) {
      // Only the two refusals ekg_quyet_dinh raises on purpose (another instance, an invalid decision) are final; anything else is retried.
      if (!/"code":\s*"(42501|22023)"/.test((e as ErrorWithDetail).detail as string ?? '')) throw e
      log.error!({ err: e, detail: (e as ErrorWithDetail).detail, job: job.id, id: vars.deXuatId }, 'ekg: decision refused')
      return routeVars(null)
    }
    if (out?.applied) touch()
    // Also when a retried job finds the conflict decided: the ticket is created once by its fingerprint.
    const route = vars.loai === 'xung-dot' && (out?.applied || out?.reason === 'decided') && phieu
      ? await phieu.fromConflict(svc, { deXuatId: Number(vars.deXuatId), pid: job.processInstanceId, decision: vars.decision as string, by, note, giaTri: (vars.giaTriDung as string | undefined) || null })
      : null
    return routeVars(route)
  }

  // confirmedBy: a member of `group` who registers for their own unit. Asking them again would ask the same person the same question, so the
  // proposal is decided in their name; if that fails its task stays, as for anybody else's registration.
  async function register(svc: string, entry: Record<string, unknown> & { noi_dung?: { title?: string } }, group: string, confirmedBy?: string): Promise<{ id: number; confirmed: boolean }> {
    const saved = await rpc<{ id: number; close?: string | null }>(svc, 'ekg_nguon_luu', entry)
    await close(svc, saved.close ? [saved.close] : [])
    const pid = await startOne(svc, { id: saved.id, loai: 'nguon', title: entry.noi_dung?.title }, group)
      .catch((err: ErrorWithDetail) => { log.warn({ err, detail: err.detail, id: saved.id }, 'ekg: confirmation task not started'); return null })
    if (!pid || !confirmedBy) return { id: saved.id, confirmed: false }
    try {
      const out = await rpc<{ applied?: boolean } | null>(svc, 'ekg_quyet_dinh', { id: saved.id, pid, decision: 'duyet', by: confirmedBy, note: '', vendor: null })
      if (!out?.applied) return { id: saved.id, confirmed: false }
    } catch (err) {
      log.warn({ err, detail: (err as ErrorWithDetail).detail, id: saved.id }, 'ekg: own registration not confirmed, its task stays')
      return { id: saved.id, confirmed: false }
    }
    await close(svc, [pid])
    touch()
    return { id: saved.id, confirmed: true }
  }

  async function unregister(svc: string, view: string): Promise<boolean> {
    const out = await rpc<{ close?: string[]; removed: boolean }>(svc, 'ekg_nguon_xoa', { view })
    await close(svc, out.close)
    if (out.removed) touch()
    return out.removed
  }

  return { reconcile, proposalOf, check, decide, register, unregister }
}
