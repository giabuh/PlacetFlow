// SPDX-License-Identifier: Apache-2.0
// Who may start a process and who may act on a task; completing a task with its approval trail.
import { createHash } from 'node:crypto'
import { HttpError } from '../errors.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { DeviceKind } from '../canvas/types.ts'
import { checkDeviceFiles, headFrom, instanceFiles, BAD_FILE, MAX_FILE_BYTES } from './device.ts'
import { checkStepUp } from './step-up.ts'
import { isSystemProcess, keyOf } from '../workflow/system.ts'
import { HANG_CHO } from '../workflow/cong-khai.ts'
import { toVariables } from '../workflow/forms.ts'
import { canStart } from './catalog.ts'
import { validateDraft, revisionVariables, parseRevisions } from './assistance.ts'
import { isReview, parseTrail } from './instances.ts'
import { KEY } from '../infra/pdftext.ts'
import { ownedBy } from '../infra/platform.ts'
import { ATTEMPT_VAR } from '../ekg/hop-den-outbox.ts'
import { docCauHinh } from '../truyen-thong/nguon-tri-thuc.ts'
import { docKhoiKenhKhach, laQuyTrinhKenhKhach } from '../truyen-thong/niem-phong.ts'
import type { TruyenThongCauHinh } from '../truyen-thong/types.ts'
import type { DeviceEvidenceEntry, FlowableProcessDefinition, FlowableProcessInstance, FlowableTask, FlowableTaskVariable, FlowableVariable, FormProperty, IdentityLink, RequestAccess, RequestAccessCtx, TroLyMark } from './types.ts'

const enc = encodeURIComponent
export const TASK_CLOSED_MSG = 'Việc này đã được xử lý hoặc không còn chờ duyệt'
export const TASK_CONFLICT_MSG = 'Hồ sơ vừa có xung đột cập nhật nhưng việc vẫn đang mở, hãy mở hồ sơ để kiểm tra'
export const TASK_UNCONFIRMED_MSG = 'Chưa xác nhận được kết quả. Hãy làm mới Hộp việc để kiểm tra.'
export const TASK_FORM_ERROR_MSG = 'Không đọc được biểu mẫu của việc này, hãy mở hồ sơ để kiểm tra'
export const TASK_FORM_CHECK_FAILED_MSG = 'Không xác nhận được trạng thái việc khi đọc biểu mẫu. Hãy làm mới Hộp việc để kiểm tra.'
const taskClosedError = (status = 404): HttpError => Object.assign(new HttpError(status, TASK_CLOSED_MSG), { code: 'TASK_CLOSED' })
const taskUnconfirmedError = (): HttpError => Object.assign(new HttpError(502, TASK_UNCONFIRMED_MSG), { code: 'TASK_UNCONFIRMED' })
const taskRefreshError = (): HttpError => Object.assign(new HttpError(502, TASK_FORM_CHECK_FAILED_MSG), { code: 'TASK_REFRESH_NEEDED' })
export const upstreamStatusOf = (e: unknown): number => {
  const m = / -> (\d{3})\b/.exec(String((e as { detail?: unknown } | null)?.detail ?? ''))
  if (m) return Number(m[1])
  return e instanceof HttpError ? e.status : 0
}

// Errors where Flowable definitively did NOT commit the task completion (safe to discard the staged black box snapshot).
// Uncertain failures (502/503/504, generic 500, network reset/timeout) may have committed in Flowable before the response
// was lost, so the staged snapshot MUST be kept for attemptId-based reconciliation.
function isDefinitiveTaskReject(e: unknown): boolean {
  const detail = String((e as { detail?: unknown } | null)?.detail ?? '')
  if (/ -> (400|403|404|409)\b|by another transaction/.test(detail)) return true
  return e instanceof HttpError && [400, 403, 404, 409].includes(e.status)
}

// A key the store never gave fails only when the paper is issued, after every approval, and the request then comes back
// to the approver forever. Stop it at the door.
function checkAttachment(values: Record<string, unknown>): void {
  if (values.attachment && !KEY.test(values.attachment as string)) throw new HttpError(400, BAD_FILE)
}

export function requestAccess(ctx: RequestAccessCtx): RequestAccess {
const { gw, bffToken, taskForm, startForm, words, w, W, ekg, ekgSync, hopDenOutbox, live, log, getFile, deviceInfoOf, deps } = ctx
const evidenceMs = (deps?.evidenceMs as number | undefined) ?? 10_000
const CAU_HINH_TTL_MS = 30_000
let cauHinhCache: { value: TruyenThongCauHinh; expiresAt: number } | null = null

async function docCauHinhCached(svc: string): Promise<TruyenThongCauHinh> {
  const now = Date.now()
  if (cauHinhCache && cauHinhCache.expiresAt > now) return cauHinhCache.value
  const env = (deps?.env as NodeJS.ProcessEnv | undefined) ?? process.env
  const rows = await gw<Array<Partial<TruyenThongCauHinh>>>(svc, '/data/truyen_thong_cau_hinh?id=eq.true&limit=1').catch(() => null)
  if (!Array.isArray(rows)) return docCauHinh(async () => [], svc, env)
  const value = await docCauHinh(async () => rows, svc, env)
  cauHinhCache = { value, expiresAt: now + CAU_HINH_TTL_MS }
  return value
}

const passkeyTask = async (svc: string, task: Pick<FlowableTask, 'processDefinitionId' | 'taskDefinitionKey'>): Promise<boolean> =>
  (await deviceInfoOf(svc, task.processDefinitionId)).passkeySteps.includes(task.taskDefinitionKey)

// sha256 of a stored file, streamed: at most `max` bytes and `evidenceMs`, so a slow or huge object cannot hold a decision.
async function sha256Of(key: string, max: number): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined, stopped = false
  const work = (async () => {
    const res = await getFile(key)
    if (Number(res.headers.get('content-length')) > max) { await res.body?.cancel(); throw new Error('file too large') }
    const hash = createHash('sha256')
    let n = 0
    for await (const chunk of res.body!) {
      n += chunk.length
      if (stopped || n > max) throw new Error(stopped ? 'timeout' : 'file too large') // leaving the loop cancels the stream
      hash.update(chunk)
    }
    return hash.digest('hex')
  })()
  work.catch(() => {})
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => { stopped = true; reject(new Error('timeout')) }, evidenceMs) })])
  } finally { clearTimeout(timer) }
}

// The device values of a decision for the black box: a hash of each stored photo / signature (read from storage), the
// value itself for a location or scan. A file that cannot be read is recorded as such and never blocks the decision.
async function deviceEvidence(kinds: Record<string, DeviceKind>, values: Record<string, unknown>): Promise<Record<string, DeviceEvidenceEntry>> {
  const out: Record<string, DeviceEvidenceEntry> = {}
  for (const [id, kind] of Object.entries(kinds)) {
    const v = values[id]
    if (v == null || v === '') continue
    if (kind === 'photo' || kind === 'signature') {
      try { out[id] = { kind, sha256: await Promise.all((kind === 'photo' ? JSON.parse(v as string) as string[] : [v as string]).map((k) => sha256Of(k, MAX_FILE_BYTES[kind]))) } } catch { out[id] = { kind, loi: 'khong-doc-duoc' } }
    } else out[id] = { kind, value: v }
  }
  return out
}

// A task is visible to its assignee, to members of its candidate groups and to a person it was handed to. task.groups feeds lastApproverGroup.
// Reads the task BEFORE identitylinks so a 404 from identitylinks while the task still exists is never misclassified as "already handled".
async function allowedTask(svc: string, user: AuthUser, taskId: string): Promise<FlowableTask> {
  const task = await gw<FlowableTask>(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch((e) => {
    throw upstreamStatusOf(e) === 404 ? taskClosedError(404) : e
  })
  const links = await gw<IdentityLink[]>(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`).catch(async (e) => {
    if (upstreamStatusOf(e) === 404) {
      // Only treat as closed if the task itself just disappeared in between the two calls.
      const stillThere = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).then(() => true, (err) => (upstreamStatusOf(err) === 404 ? false : null))
      if (stillThere === false) throw taskClosedError(404)
      throw new HttpError(502, 'Không đọc được quyền xử lý việc này')
    }
    throw e
  })
  task.groups = links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group!)
  // A person a leader handed the task to for a while (bản tin "Giao tạm", api.giao_tam).
  task.users = links.filter((l) => l.type === 'candidate' && l.user).map((l) => l.user!)
  // A called-in-line task belongs to the person who called it: being in the group is not enough (spec section 7).
  if (task.category === HANG_CHO) {
    if (task.assignee === user.username) return task
    throw new HttpError(403, 'Số này chưa được bạn gọi')
  }
  if (task.assignee === user.username || task.groups.some((g) => user.roles.includes(g)) || task.users.includes(user.username)) return task
  throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
}

// GET /api/files ?task=: the user holds this open task and its request holds key as a file (attachment, photo, signature).
// A task that is closed, unknown or not theirs is a plain no (the file answers 404); an outage is thrown, never a yes.
async function taskHasFile(svc: string, user: AuthUser, taskId: unknown, key: string): Promise<boolean> {
  if (typeof taskId !== 'string' || !/^[\w.:-]{1,100}$/.test(taskId)) return false
  const task = await allowedTask(svc, user, taskId).catch((e) => {
    if ([400, 403, 404].includes(upstreamStatusOf(e))) return null
    throw e
  })
  if (!task) return false
  const [vars, info] = await Promise.all([
    gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    deviceInfoOf(svc, task.processDefinitionId),
  ])
  return instanceFiles(info.deviceFields, Object.fromEntries(vars.map((v) => [v.name, v.value]))).has(key)
}

// Returns the definition when the user may start it; hidden processes answer 403 on every route.
async function startableDefinition(svc: string, user: AuthUser, processId: unknown): Promise<FlowableProcessDefinition> {
  const [def, links] = await Promise.all([
    gw<FlowableProcessDefinition>(svc, `/workflow/repository/process-definitions/${enc(String(processId))}`),
    gw<IdentityLink[]>(svc, `/workflow/repository/process-definitions/${enc(String(processId))}/identitylinks`),
  ])
  if (isSystemProcess(def.key) || !canStart(links, user.roles)) throw new HttpError(403, `Bạn không được khởi tạo ${await w('quyTrinh')} này`)
  return def
}

// A form opened on an old version still names it: without this, a process that just gained an approver would keep
// accepting requests on the old path. Only these two routes: an old id on /agent/draft is harmless.
// Staff read this, so the message follows the organization's word for a process.
async function requireLatest(svc: string, def: Pick<FlowableProcessDefinition, 'id' | 'key'>): Promise<void> {
  const latest = (await gw<{ data?: FlowableProcessDefinition[] }>(svc, `/workflow/repository/process-definitions?key=${enc(def.key)}&latest=true`)).data?.[0]
  if (latest && latest.id !== def.id) throw new HttpError(409, `${await W('quyTrinh')} vừa được cập nhật, hãy tải lại biểu mẫu`)
}

// Reads a task's form; on 404, cross-checks the exact task ID so a task closed mid-flow reports TASK_CLOSED,
// a still-open task reports a form-read error (keeping links), and a failed cross-check asks to refresh without setting closed.
async function readTaskForm(svc: string, taskId: string): Promise<FormProperty[]> {
  return taskForm(svc, taskId).catch(async (e: unknown) => {
    if (upstreamStatusOf(e) !== 404) throw e
    const state = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).then(
      () => 'open',
      (err) => (upstreamStatusOf(err) === 404 ? 'closed' : 'unknown'),
    )
    if (state === 'closed') throw taskClosedError(404)
    if (state === 'open') throw new HttpError(502, TASK_FORM_ERROR_MSG)
    throw taskRefreshError()
  })
}

// troLy: { viec, cau } when the assistant prepared this decision; recorded in the black box only, never in the workflow.
// chamSoc: 'co' | 'khong' follow-up intent for AI customer-channel cases, sealed in kenhKhach (not a BPMN form property).
// phuongAnChon: 'A' | 'B' chosen variant for duyet-truyen-thong, persisted to bai_truyen_thong before complete & sealed in truyenThong (not a BPMN form property).
async function completeTask(svc: string, user: AuthUser, task: FlowableTask, values: unknown, { troLy, chamSoc, phuongAnChon }: { troLy?: TroLyMark; chamSoc?: 'co' | 'khong'; phuongAnChon?: 'A' | 'B' } = {}): Promise<void> {
  const props = await readTaskForm(svc, task.id)
  const info = await deviceInfoOf(svc, task.processDefinitionId)
  const passkey = info.passkeySteps.includes(task.taskDefinitionKey)
  if (passkey && troLy) throw new HttpError(403, 'Bước này cần xác nhận bằng passkey, trợ lý không duyệt thay được.')
  const vars = await gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
  const previous = Object.fromEntries(vars.map((v) => [v.name, v.value]))
  const inputValues = phuongAnChon && props.some((p) => p.id === 'phuongAnChon' && p.writable)
    && values && typeof values === 'object' && !Array.isArray(values) && !('phuongAnChon' in values)
    ? { ...(values as Record<string, unknown>), phuongAnChon }
    : values
  const draft = validateDraft(props, inputValues, false, { previous })
  checkAttachment(draft.values)
  // A file the request already holds stays attachable (a revision keeps earlier files, legacy ones included).
  await checkDeviceFiles(headFrom(getFile, (res) => ownedBy(res, user.username)), props, draft.values, instanceFiles(info.deviceFields, previous))
  let variables: FlowableTaskVariable[] = toVariables(props, draft.values, { previous })
  const decidedAt = hopDenOutbox?.nowIso ? hopDenOutbox.nowIso() : new Date().toISOString()
  const processKey = keyOf(task.processDefinitionId)
  const senderId = String(previous.senderId ?? '').trim()
  let kenhKhachCauHinh: TruyenThongCauHinh | null = null
  if (!isReview(props)) {
    // A called-in-line step has no sender (a public case has no initiator): allowedTask already limited it to the person who called it.
    if (task.category !== HANG_CHO && task.assignee) {
      // The requester's own supplement step: only they complete it.
      if (previous.initiator !== user.username || task.assignee !== user.username) throw new HttpError(403, `Chỉ ${await w('nguoiGui')} được bổ sung ${await w('hoSo')}`)
      variables = revisionVariables(props, previous, draft.values, user.username, await words())
    } else if (task.category !== HANG_CHO && !(task.groups ?? []).some((g) => user.roles.includes(g)) && !(task.users ?? []).includes(user.username)) {
      // A staff step belongs to its candidate groups (allowedTask checked it too; this keeps the rule next to the write).
      throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
    }
    // A staff step writes its typed values and <id>_by only: no trail row, the trail is printed on the document.
  } else {
    // Every decision path (task, batch, assistant) ends here: nobody decides on a case they sent. The task stays for the rest of the group.
    if (previous.initiator === user.username) throw new HttpError(403, `Bạn là ${await w('nguoiGui')} ${await w('hoSo')} này nên không tự duyệt được; người khác trong nhóm sẽ duyệt`)
    // Customer-channel intake review tasks enforce single-holder custody: only the active assignee may close the case.
    if (processKey && senderId) {
      kenhKhachCauHinh = await docCauHinhCached(svc)
      if (laQuyTrinhKenhKhach(processKey, kenhKhachCauHinh) && task.assignee !== user.username) {
        throw new HttpError(403, 'Chỉ người đang giữ khách mới chốt được việc tư vấn này')
      }
    }
    if (draft.values.decision === 'bo-sung') {
      if (!(draft.values.comment as string | undefined)?.trim()) throw new HttpError(400, `Hãy nêu rõ thông tin ${await w('nguoiGui')} cần bổ sung`)
      if (parseRevisions(previous.revisionHistory, await words()).length >= 50) throw new HttpError(409, `${await W('hoSo')} đã bổ sung 50 lần; hãy liên hệ ${await w('donVi')} xử lý`)
      const pi = await gw<FlowableProcessInstance>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`)
      const start = await startForm(svc, pi.processDefinitionId)
      const before = Object.fromEntries(start.filter((p) => p.writable).map((p) => [p.id, previous[p.id] ?? '']))
      variables = [...variables, { name: 'supplementBefore', type: 'string', value: JSON.stringify(before) }]
    }
    for (const name of ['comment', 'exceptionNote']) {
      if (props.some((p) => p.id === name && p.writable) && !variables.some((v) => v.name === name)) variables = [...variables, { name, type: 'string', value: '' }]
    }
    // A stand-in decides with the authority of the task's group.
    const group = (task.groups ?? []).find((g) => user.roles.includes(g)) ?? ((task.users ?? []).includes(user.username) ? task.groups?.[0] ?? '' : '')
    const trail = [...parseTrail(previous.approvalTrail), {
      step: task.name, by: user.username, byName: user.name, group, at: decidedAt, decision: draft.values.decision, comment: draft.values.comment ?? '',
    }].slice(-50)
    variables = [...variables,
      { name: 'lastApprover', type: 'string', value: user.username },
      { name: 'lastApproverGroup', type: 'string', value: group },
      { name: 'approvalTrail', type: 'string', value: JSON.stringify(trail) },
      { name: 'approvers', type: 'string', value: (previous.approvers as string || ',').includes(`,${user.username},`) ? previous.approvers : `${previous.approvers || ','}${user.username},` },
    ]
  }
  // The passkey proof is checked after every other refusal and before the first write: a refused step changes nothing,
  // and a touch is spent only by a decision that gets this far.
  const release = passkey ? checkStepUp(user) : null
  // The impact as the reviewer saw it, read before the decision syncs into the graph.
  const xacThuc = passkey ? { xacThuc: { acr: user.acr, authTime: user.authTime, sid: user.sid } } : {}
  const coBan = (key: string | null | undefined, fallbackTitle: unknown = '') => ({
    v: 1 as const,
    request: { pid: task.processInstanceId, key, title: previous.title ?? fallbackTitle },
    decider: { username: user.username, name: user.name ?? user.username },
    step: task.name,
  })
  let seal: Record<string, unknown> | null = isReview(props) ? await ekg?.sealFor?.(user, task, previous, xacThuc).catch(() => null) as Record<string, unknown> | null : null
  if (!seal && isReview(props) && processKey === 'duyet-truyen-thong') {
    const baiId = String(previous.baiId ?? '').trim()
    const [[bai], cfgRows] = await Promise.all([
      baiId
        ? gw<Array<Record<string, unknown>>>(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}&select=id,phuong_an_chon,ban_a,ban_b,poster_sha256,kiem_soat,che_do`).catch(() => [])
        : Promise.resolve([]),
      gw<Array<{ quy_che_ma?: string }>>(svc, '/data/truyen_thong_cau_hinh?id=eq.true&select=quy_che_ma&limit=1').catch(() => []),
    ])
    const quyCheMa = String(cfgRows?.[0]?.quy_che_ma || 'quy-che-truyen-thong').trim()
    let quyChe: Array<Record<string, unknown>> = []
    if (quyCheMa) {
      const policies = await gw<Array<{ ma: string; ten: string; phien_ban: number }>>(
        svc,
        `/data/quy_che?ma=eq.${enc(quyCheMa)}&select=ma,ten,phien_ban&order=phien_ban.desc&limit=1`,
      ).catch(() => [])
      const latest = policies?.[0]
      if (latest) {
        const clauses = await gw<Array<{ ref: string; tieu_de: string | null; noi_dung: string; bam: string | null }>>(
          svc,
          `/data/quy_che_dieu?ma=eq.${enc(latest.ma)}&phien_ban=eq.${latest.phien_ban}&select=ref,tieu_de,noi_dung,bam&order=thu_tu.asc`,
        ).catch(() => [])
        quyChe = (clauses ?? []).map((c) => ({
          ma: latest.ma,
          ten: latest.ten,
          phienBan: latest.phien_ban,
          ref: c.ref,
          tieuDe: c.tieu_de ?? '',
          noiDung: String(c.noi_dung ?? '').slice(0, 2000),
          bam: c.bam ?? '',
          mucTieu: [{ loai: 'buoc', dich: task.taskDefinitionKey, nhan: task.name, buocNay: true, tinhTrang: null }],
        }))
      }
    }
    const chon = phuongAnChon ?? (draft.values.phuongAnChon === 'B' ? 'B' : (draft.values.phuongAnChon === 'A' ? 'A' : (bai?.phuong_an_chon === 'B' ? 'B' : 'A')))
    const noiDungChon = String(chon === 'B' ? bai?.ban_b ?? '' : bai?.ban_a ?? '')
    seal = {
      ...coBan('duyet-truyen-thong'),
      quyChe,
      truyenThong: {
        baiId,
        phuongAnChon: chon,
        noiDungSha256: createHash('sha256').update(noiDungChon, 'utf8').digest('hex'),
        posterSha256: bai?.poster_sha256 ?? null,
        kiemSoat: bai?.kiem_soat ?? null,
        cheDo: bai?.che_do ?? 'sandbox',
      },
      ...xacThuc,
    }
  }
  if (!seal && isReview(props) && processKey && senderId) {
    const cauHinh = kenhKhachCauHinh ?? await docCauHinhCached(svc)
    if (laQuyTrinhKenhKhach(processKey, cauHinh)) {
      const baiId = String(previous.baiId ?? '').trim() || null
      const effectiveChamSoc: 'co' | 'khong' = chamSoc === 'co' || chamSoc === 'khong'
        ? chamSoc
        : (draft.values.chamSoc === 'co' ? 'co' : 'khong')
      const kenhKhach = await docKhoiKenhKhach(gw, svc, task.processInstanceId, {
        senderId,
        baiId,
        chamSoc: effectiveChamSoc,
        env: (deps?.env as NodeJS.ProcessEnv | undefined) ?? process.env,
        cauHinh,
      }).catch((err: unknown) => {
        log.warn({ err, task: task.id, pid: task.processInstanceId }, 'kenh-khach black box data unavailable')
        return null
      })
      if (kenhKhach) {
        seal = {
          ...coBan(processKey),
          kenhKhach,
          ...xacThuc,
        }
      }
    }
  }
  // A passkey step of a process the graph does not rate still leaves its proof in the black box. (validate.ts does not
  // confine passkeySteps to approval steps: a step with no decision is sealed as 'duyet', the nearest value ghi_hop_den takes.)
  if (!seal && passkey) seal = { ...coBan(processKey, undefined), ...xacThuc }
  // Device evidence is read from storage only when a seal will be written.
  if (seal && Object.keys(info.deviceFields).length) {
    const thietBi = await deviceEvidence(info.deviceFields, { ...previous, ...Object.fromEntries(variables.map((v) => [v.name, v.value])) })
    if (Object.keys(thietBi).length) seal = { ...seal, thietBi }
  }
  const sealPayload = seal ? {
    process_instance_id: task.processInstanceId,
    task_id: task.id,
    quy_trinh: keyOf(task.processDefinitionId) ?? task.processDefinitionId,
    quyet_dinh: draft.values.decision as string ?? 'duyet',
    nguoi: user.username,
    noi_dung: { ...seal, ...(troLy && { troLy }), decidedAt },
  } : null
  const chosenVariant = phuongAnChon ?? (draft.values.phuongAnChon === 'B' ? 'B' : (draft.values.phuongAnChon === 'A' ? 'A' : undefined))
  if (processKey === 'duyet-truyen-thong' && draft.values.decision === 'duyet' && chosenVariant) {
    const baiId = String(previous.baiId ?? '').trim()
    const target = baiId
      ? `/data/bai_truyen_thong?id=eq.${enc(baiId)}`
      : `/data/bai_truyen_thong?process_instance_id=eq.${enc(task.processInstanceId)}`
    try {
      await gw(svc, target, {
        method: 'PATCH',
        body: { phuong_an_chon: chosenVariant, cap_nhat_luc: decidedAt },
      })
    } catch (err) {
      log.error({ err, task: task.id, baiId: baiId || task.processInstanceId }, 'failed to persist chosen variant before complete')
      release?.()
      throw new HttpError(503, 'Chưa lưu được phương án đăng bài, vui lòng thử lại')
    }
  }
  let stageId: string | null = null
  if (sealPayload && hopDenOutbox) {
    try {
      stageId = await hopDenOutbox.stage(sealPayload, { capturedAt: decidedAt })
    } catch (err) {
      log.error({ err, task: task.id }, 'decision black box staging failed')
      throw new HttpError(503, 'Chưa lưu được hàng chờ niêm phong hộp đen, vui lòng thử lại')
    }
  }
  variables = [...variables, { name: `${task.taskDefinitionKey}_by`, type: 'string', value: user.username }]
  if (stageId) {
    // Task-local variable committed atomically with this task completion: identifies the exact winning click for this task_id
    // even across same-user two-tab races or later loop-backs to the same review step.
    variables = [...variables, { name: ATTEMPT_VAR, type: 'string', value: stageId, scope: 'local' }]
  }
  await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`, { method: 'POST', body: { action: 'complete', variables } }).catch(async (e: unknown) => {
    const detail = String((e as { detail?: unknown } | null)?.detail ?? '')
    const status = upstreamStatusOf(e)
    const discardStage = async () => {
      if (stageId && hopDenOutbox) {
        await hopDenOutbox.discard(stageId).catch((err: unknown) => log.warn({ err, task: task.id }, 'decision black box stage cleanup failed'))
      }
    }
    const reconcileStage = async () => {
      if (stageId && hopDenOutbox) {
        await hopDenOutbox.markReconciling(stageId, e).catch((err: unknown) => log.error({ err, task: task.id }, 'decision black box reconcile mark failed'))
      }
    }
    // Definite 404 from Flowable: runtime task no longer exists; this call did not commit.
    if (status === 404) {
      await discardStage()
      release?.()
      throw taskClosedError(409)
    }
    // 409 or concurrent-transaction conflict: this call did not commit, so discard its staged black box snapshot.
    // ONLY mark closed when a follow-up GET confirms the task disappeared (404); if still open -> non-closed conflict;
    // if verification itself fails -> unconfirmed outcome (keep passkey touch spent).
    if (status === 409 || /by another transaction/i.test(detail)) {
      await discardStage()
      const state = await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`).then(
        () => 'open',
        (err) => (upstreamStatusOf(err) === 404 ? 'closed' : 'unknown'),
      )
      if (state === 'closed') {
        release?.()
        throw taskClosedError(409)
      }
      if (state === 'open') {
        release?.()
        throw new HttpError(409, TASK_CONFLICT_MSG)
      }
      throw taskUnconfirmedError()
    }
    // Definite pre-commit client rejections (400, 401, 403, 422): not ambiguous, discard stage and release passkey touch.
    if ([400, 401, 403, 422].includes(status) || isDefinitiveTaskReject(e)) {
      await discardStage()
      release?.()
      throw e
    }
    // Lost response, network failure, timeout, or upstream 5xx during POST complete:
    // Flowable may already have committed -> keep staged snapshot for attemptId reconciliation, keep passkey touch spent, and report unconfirmed.
    await reconcileStage()
    throw taskUnconfirmedError()
  })
  if (sealPayload) {
    if (hopDenOutbox) {
      await hopDenOutbox.confirm(stageId, sealPayload, decidedAt).catch((err: unknown) => log.error({ err, task: task.id }, 'decision black box queue write failed'))
      await hopDenOutbox.deliverNow(svc, sealPayload, decidedAt, stageId)
    } else {
      await gw(svc, '/data/rpc/ghi_hop_den', { method: 'POST', body: { p: sealPayload } })
        .catch((err: unknown) => log.error({ err, task: task.id }, 'decision black box not recorded'))
    }
  }
  // The graph learns of the decision a few seconds later; never fails the decision.
  try { ekgSync?.touch() } catch (err) { log.error(err) }
  const quyTrinh = keyOf(task.processDefinitionId)
  if (quyTrinh === 'duyet-truyen-thong') {
    const baiId = String(previous.baiId ?? '').trim()
    if (baiId && draft.values.decision === 'tu-choi') {
      await gw(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
        method: 'PATCH',
        body: { trang_thai: 'tu-choi', cap_nhat_luc: decidedAt },
      }).catch((err: unknown) => log.warn({ err, baiId }, 'failed to mark rejected truyen-thong post'))
    }
  }
  if (quyTrinh && !isSystemProcess(quyTrinh)) {
    const ketQua = ['duyet', 'tu-choi', 'bo-sung'].includes(draft.values.decision as string) ? draft.values.decision as string : undefined
    try { live?.publish({ loai: 'quyet-dinh', quyTrinh, buoc: task.taskDefinitionKey, ketQua }) } catch { /* a live screen never undoes a decision */ }
  }
}

return { allowedTask, readTaskForm, startableDefinition, requireLatest, completeTask, checkAttachment, passkeyTask, taskHasFile }
}
