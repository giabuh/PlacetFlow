// SPDX-License-Identifier: Apache-2.0
// Who may start a process and who may act on a task; completing a task with its approval trail.
import { createHash } from 'node:crypto'
import { fieldAccess } from '../workflow/task-fields.ts'
import { HttpError } from '../errors.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { DeviceKind } from '../canvas/types.ts'
import { checkDeviceFiles, headFrom, instanceFiles, BAD_FILE, MAX_FILE_BYTES } from './device.ts'
import { checkStepUp } from './step-up.ts'
import { isCheck } from '../studio/enrollment/parallel.ts'
import { releasedPage, requireIndependent } from '../studio/enrollment/page.ts'
import { requireActive } from '../studio/generic-active.ts'
import { isStudioKey, isSystemProcess, keyOf } from '../workflow/system.ts'
import { HANG_CHO } from '../workflow/cong-khai.ts'
import { toVariables } from '../workflow/forms.ts'
import { daysCounted, wrongOrder } from '../workflow/day.ts'
import { canStart } from './catalog.ts'
import { validateDraft, revisionVariables, parseRevisions } from './assistance.ts'
import { isReview, parseTrail } from './instances.ts'
import { levelUpOf, whoDecides } from './level-up.ts'
import { ruleOf } from '../sources/linked.ts'
import { KEY } from '../infra/pdftext.ts'
import { ownedBy } from '../infra/platform.ts'
import { ATTEMPT_VAR } from '../ekg/hop-den-outbox.ts'
import { WITHDRAWN } from '../workflow/progress.ts'
import type { DeviceEvidenceEntry, FlowableProcessDefinition, FlowableProcessInstance, FlowableTask, FlowableTaskVariable, FlowableVariable, FormProperty, IdentityLink, RequestAccess, RequestAccessCtx, TroLyMark } from './types.ts'

const enc = encodeURIComponent
// Reserved for forms by workflow/reserved.ts (last + capital), so no field can be read in its place.
export const COMPLETER_VAR = 'lastCompleter'
// Why a case was removed when starting it failed halfway. dich-vu/routes.ts writes the same word.
export const UNDONE = 'loi'
export const TASK_CLOSED_MSG = 'Việc này đã được xử lý hoặc không còn chờ duyệt'
export const TASK_CONFLICT_MSG = 'Hồ sơ vừa có xung đột cập nhật nhưng việc vẫn đang mở, hãy mở hồ sơ để kiểm tra'
export const TASK_UNCONFIRMED_MSG = 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.'
export const TASK_FORM_ERROR_MSG = 'Không đọc được biểu mẫu của việc này, hãy mở hồ sơ để kiểm tra'
export const TASK_FORM_CHECK_FAILED_MSG = 'Không xác nhận được trạng thái việc khi đọc biểu mẫu. Hãy làm mới Việc cần làm để kiểm tra.'
const taskClosedError = (status = 404): HttpError => Object.assign(new HttpError(status, TASK_CLOSED_MSG), { code: 'TASK_CLOSED' })
// CASE_WITHDRAWN: its sender took the case back (withdraw.ts).
export const isClosed = (e: HttpError): boolean => e.code === 'TASK_CLOSED' || e.code === 'CASE_WITHDRAWN'
const taskUnconfirmedError = (): HttpError => Object.assign(new HttpError(502, TASK_UNCONFIRMED_MSG), { code: 'TASK_UNCONFIRMED' })
const taskRefreshError = (): HttpError => Object.assign(new HttpError(502, TASK_FORM_CHECK_FAILED_MSG), { code: 'TASK_REFRESH_NEEDED' })
export const upstreamStatusOf = (e: unknown): number => {
  const m = / -> (\d{3})\b/.exec(String((e as { detail?: unknown } | null)?.detail ?? ''))
  if (m) return Number(m[1])
  return e instanceof HttpError ? e.status : 0
}

// How the engine words a transaction it rolled back because another one was first: its own check, or the database's when that one ended
// the case. PostgreSQL's ERROR always means nothing was written.
const LOST_RACE = /by another transaction|violates (foreign key|unique) constraint|deadlock detected|could not serialize access/i

const SUSPENDED = /Cannot complete a suspended/i

// Errors where Flowable definitively did NOT commit the task completion (safe to discard the staged black box snapshot).
// Uncertain failures (502/503/504, generic 500, network reset/timeout) may have committed in Flowable before the response
// was lost, so the staged snapshot MUST be kept for attemptId-based reconciliation.
function isDefinitiveTaskReject(e: unknown): boolean {
  const detail = String((e as { detail?: unknown } | null)?.detail ?? '')
  if (/ -> (400|403|404|409)\b/.test(detail) || LOST_RACE.test(detail)) return true
  return e instanceof HttpError && [400, 403, 404, 409].includes(e.status)
}

// A key the store never gave fails only when the paper is issued, after every approval, and the request then comes back
// to the approver forever. Stop it at the door.
function checkAttachment(values: Record<string, unknown>): void {
  if (values.attachment && !KEY.test(values.attachment as string)) throw new HttpError(400, BAD_FILE)
}

export function requestAccess(ctx: RequestAccessCtx): RequestAccess {
const { gw, bffToken, taskForm, startForm, words, w, W, ekg, ekgSync, hopDenOutbox, live, log, getFile, deviceInfoOf, resumeWithdrawal, recordName, deps } = ctx
const evidenceMs = (deps?.evidenceMs as number | undefined) ?? 10_000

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

// A task that no longer waits was done by someone, or taken back with its case. Only whoever could act on it is told the second.
async function closedError(svc: string, user: AuthUser, taskId: string, closed = taskClosedError()): Promise<HttpError> {
  const taken = await (async () => {
    const at = '/workflow/history/historic-task-instances'
    const task = (await gw<{ data?: { id: string; assignee?: string | null; deleteReason?: string | null }[] }>(svc, `${at}?taskId=${enc(taskId)}`)).data?.find((x) => x.id === taskId)
    if (task?.deleteReason !== WITHDRAWN) return false
    const links = await gw<{ type: string; groupId?: string | null; userId?: string | null }[]>(svc, `${at}/${enc(taskId)}/identitylinks`)
    return task.assignee === user.username || links.some((l) => l.type === 'candidate' && (l.userId === user.username || (!!l.groupId && user.roles.includes(l.groupId))))
  })().catch(() => false)
  return taken ? new HttpError(closed.status, `${await W('nguoiGui')} đã rút lại ${await w('hoSo')} này nên không cần xử lý nữa.`, { code: 'CASE_WITHDRAWN' }) : closed
}

// A task is visible to its assignee, to members of its candidate groups and to a person it was handed to. task.groups feeds lastApproverGroup.
// Reads the task BEFORE identitylinks so a 404 from identitylinks while the task still exists is never misclassified as "already handled".
async function allowedTask(svc: string, user: AuthUser, taskId: string): Promise<FlowableTask> {
  const task = await gw<FlowableTask>(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch(async (e) => {
    throw upstreamStatusOf(e) === 404 ? await closedError(svc, user, taskId) : e
  })
  const links = await gw<IdentityLink[]>(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`).catch(async (e) => {
    if (upstreamStatusOf(e) === 404) {
      // Only treat as closed if the task itself just disappeared in between the two calls.
      const stillThere = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).then(() => true, (err) => (upstreamStatusOf(err) === 404 ? false : null))
      if (stillThere === false) throw await closedError(svc, user, taskId)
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
  const refusal = new HttpError(403, 'Bạn không có quyền xử lý việc này')
  // The engine lists no links for a task that closed since it was read.
  if (!links.length) await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch(async (e) => { throw upstreamStatusOf(e) === 404 ? await closedError(svc, user, taskId) : refusal })
  throw refusal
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
  const access = fieldAccess(info.taskFields, task.taskDefinitionKey)
  return instanceFiles(info.deviceFields, access.project(Object.fromEntries(vars.map((v) => [v.name, v.value])))).has(key)
}

// Returns the definition when the user may start it; hidden processes answer 403 on every route.
async function startableDefinition(svc: string, user: AuthUser, processId: unknown): Promise<FlowableProcessDefinition> {
  const [def, links] = await Promise.all([
    gw<FlowableProcessDefinition>(svc, `/workflow/repository/process-definitions/${enc(String(processId))}`),
    gw<IdentityLink[]>(svc, `/workflow/repository/process-definitions/${enc(String(processId))}/identitylinks`),
  ])
  if (isSystemProcess(def.key) || !canStart(links, user.roles)) throw new HttpError(403, `Bạn không được khởi tạo ${await w('quyTrinh')} này`)
  await requireActive(gw, svc, def.id, W)
  return def
}

// A form opened on an old version still names it: without this, a process that just gained an approver would keep
// accepting requests on the old path. Only these two routes: an old id on /agent/draft is harmless.
// Staff read this, so the message follows the organization's word for a process.
async function requireLatest(svc: string, def: Pick<FlowableProcessDefinition, 'id' | 'key'>): Promise<void> {
  // A released application starts on its active version, checked in startableDefinition.
  if (isStudioKey(def.key)) return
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
// daXem: which impact figures the case page showed (routes.ts daXemOf).
// Flowable's join updates the same execution tree. Serialize only sibling decisions
// in this BFF and re-read variables inside the queue. Never replay an uncertain write.
const decisions = new Map<string,Promise<void>>()
async function completeTask(svc: string, user: AuthUser, task: FlowableTask, values: unknown, options: { troLy?: TroLyMark; daXem?: string | null; reply?: string } = {}) {
  const submit = () => submitTask(svc, user, task, values, options).catch(async (e: unknown) => {
    // Everything a decision reads answers 404 once the case is gone.
    throw e instanceof HttpError && (e.code === 'TASK_CLOSED' || (e.status === 404 && !e.code)) ? await closedError(svc, user, task.id, e) : e
  })
  if (!isStudioKey(task.processDefinitionId) || !isCheck(task.taskDefinitionKey)) return submit()
  const id = task.processInstanceId
  const current = (decisions.get(id) ?? Promise.resolve()).then(submit, submit)
  decisions.set(id, current)
  try { await current }
  finally { if (decisions.get(id) === current) decisions.delete(id) }
}

const ownCaseError = async (vars: Record<string, unknown>, task: { id: string }) => new HttpError(403, `Bạn là ${await w('nguoiGui')} ${await w('hoSo')} này nên không tự duyệt được. ${whoDecides(levelUpOf(vars, task))}`)

async function submitTask(svc: string, user: AuthUser, task: FlowableTask, values: unknown, { troLy, daXem, reply }: { troLy?: TroLyMark; daXem?: string | null; reply?: string } = {}): Promise<void> {
  const form = await readTaskForm(svc, task.id)
  const info = await deviceInfoOf(svc, task.processDefinitionId)
  const page = isStudioKey(task.processDefinitionId) && await releasedPage(gw, svc, task.processDefinitionId, task.taskDefinitionKey, user.roles)
  const access = fieldAccess(info.taskFields, task.taskDefinitionKey, form)
  const props = access.editable(form)
  const permitted = new Set(props.filter((p) => p.writable).map((p) => p.id))
  if (values && typeof values === 'object' && Object.keys(values).some((key) => !permitted.has(key))) {
    throw new HttpError(400, 'Có mục không được sửa ở bước này, hãy tải lại trang rồi thử lại')
  }
  if (reply && (isReview(props) || !task.assignee || task.category === HANG_CHO)) throw new HttpError(400, 'Chỉ bước bổ sung nhận lời nhắn cho người duyệt')
  const passkey = info.passkeySteps.includes(task.taskDefinitionKey)
  if (passkey && troLy) throw new HttpError(403, 'Bước này cần xác nhận bằng vân tay hoặc khuôn mặt, trợ lý không duyệt thay được.')
  const vars = await gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
  const previous = Object.fromEntries(vars.map((v) => [v.name, v.value]))
  if (page) requireIndependent(page, user.username, previous)
  const draft = validateDraft(props, values, false, { previous })
  checkAttachment(draft.values)
  // A file the request already holds stays attachable (a revision keeps earlier files, legacy ones included).
  await checkDeviceFiles(headFrom(getFile, (res) => ownedBy(res, user.username)), props, draft.values, instanceFiles(info.deviceFields, access.project(previous)))
  let variables: FlowableTaskVariable[] = toVariables(props, draft.values, { previous })
  // A form that changes a date without holding the number counted from it.
  const counted: FlowableTaskVariable[] = []
  const now = new Map(variables.map((v) => [v.name, v.value]))
  for (const [id, { from, to }] of Object.entries(info.countedFields ?? {})) if (!now.has(id) && (now.has(from) || now.has(to))) {
    const [a, b] = [from, to].map((date) => (now.has(date) ? now.get(date) : previous[date]))
    if (wrongOrder(a, b)) throw new HttpError(400, 'Ngày cuối phải từ ngày đầu trở đi')
    const n = daysCounted(a, b)
    counted.push(n === null ? { name: id, type: 'string', value: '' } : { name: id, type: 'long', value: n })
  }
  const decidedAt = hopDenOutbox?.nowIso ? hopDenOutbox.nowIso() : new Date().toISOString()
  // Whoever signs is named by the staff list. Their own word for themself stays out of the trail and the seal.
  let said: Record<string, unknown> = {}
  const signer = isReview(props) || passkey ? { ...user, name: await recordName(user.username) } : user
  if (!isReview(props)) {
    // A called-in-line step has no sender (a public case has no initiator): allowedTask already limited it to the person who called it.
    if (task.category !== HANG_CHO && task.assignee) {
      // The requester's own supplement step: only they complete it.
      if (previous.initiator !== user.username || task.assignee !== user.username) throw new HttpError(403, `Chỉ ${await w('nguoiGui')} được bổ sung ${await w('hoSo')}`)
      variables = revisionVariables(props, previous, draft.values, user.username, await words(), reply)
    } else if (task.category !== HANG_CHO && !(task.groups ?? []).some((g) => user.roles.includes(g)) && !(task.users ?? []).includes(user.username)) {
      // A staff step belongs to its candidate groups (allowedTask checked it too; this keeps the rule next to the write).
      throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
    }
    // A staff step writes its typed values and <id>_by only: no trail row, the trail is printed on the document.
  } else {
    // Every decision path (task, batch, assistant) ends here: nobody decides on a case they sent. The task stays for the rest of the group.
    if (previous.initiator === user.username) throw await ownCaseError(previous, task)
    if (draft.values.decision === 'bo-sung') {
      if (!(draft.values.comment as string | undefined)?.trim()) throw new HttpError(400, `Hãy nêu rõ thông tin ${await w('nguoiGui')} cần bổ sung`)
      if (parseRevisions(previous.revisionHistory, await words()).length >= 50) throw new HttpError(409, `${await W('hoSo')} đã bổ sung 50 lần; hãy liên hệ ${await w('donVi')} xử lý`)
      const pi = await gw<FlowableProcessInstance>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`)
      const start = await startForm(svc, pi.processDefinitionId)
      const before = Object.fromEntries(start.filter((p) => p.writable).map((p) => [p.id, previous[p.id] ?? '']))
      variables = [...variables, { name: 'supplementBefore', type: 'string', value: JSON.stringify(before) }]
    }
    // A form without a comment (one of an uploaded process) has no place for a reason, and must still be able to refuse.
    if (draft.values.decision === 'tu-choi' && permitted.has('comment') && !(draft.values.comment as string | undefined)?.trim()) {
      throw new HttpError(400, `Hãy nêu lý do từ chối để ${await w('nguoiGui')} được biết`)
    }
    // Without a word on why, the paper would be refused after the decision and the case come back (documents/issuing.ts ruleBlock).
    const against = draft.values.decision === 'duyet' && permitted.has('exceptionNote') ? ruleOf(previous)?.reasons ?? [] : []
    if (against.length && !String(draft.values.exceptionNote ?? '').trim()) {
      throw new HttpError(400, `${await W('hoSo')} không đạt quy tắc của ${await w('quyTrinh')}${access.restricted ? '' : `: ${against.join('; ')}`}. Muốn vẫn duyệt, hãy mở ${await w('hoSo')} và ghi vì sao.`)
    }
    for (const name of ['comment', 'exceptionNote']) {
      if (props.some((p) => p.id === name && p.writable) && !variables.some((v) => v.name === name)) variables = [...variables, { name, type: 'string', value: '' }]
    }
    // A stand-in decides with the authority of the task's group.
    const group = (task.groups ?? []).find((g) => user.roles.includes(g)) ?? ((task.users ?? []).includes(user.username) ? task.groups?.[0] ?? '' : '')
    const comment = String(draft.values.comment ?? '').trim(), exception = draft.values.decision === 'duyet' ? String(draft.values.exceptionNote ?? '').trim() : ''
    const trail = [...parseTrail(previous.approvalTrail), {
      step: task.name, by: user.username, byName: signer.name, group, at: decidedAt, decision: draft.values.decision, comment: draft.values.comment ?? '', ...(exception && { exception }),
    }].slice(-50)
    // Sealed with the decision: what the decider wrote, and what the rules had said (D70).
    const rule = ruleOf(previous)
    said = { yKien: comment, ...(exception && { ngoaiLe: exception }), ...(rule && { quyTac: { dat: rule.ok, lyDo: rule.reasons } }) }
    variables = [...variables,
      { name: 'lastApprover', type: 'string', value: user.username },
      { name: 'lastApproverGroup', type: 'string', value: group },
      { name: 'approvalTrail', type: 'string', value: JSON.stringify(trail) },
      // Why the paper could not be issued before this decision; what happens after it is told anew (documents/issuing.ts).
      ...(previous.issueError ? [{ name: 'issueError', type: 'string', value: '' }] : []),
      { name: 'approvers', type: 'string', value: (previous.approvers as string || ',').includes(`,${user.username},`) ? previous.approvers : `${previous.approvers || ','}${user.username},` },
    ]
  }
  // The passkey proof is checked after every other refusal and before the first write: a refused step changes nothing,
  // and a touch is spent only by a decision that gets this far.
  const release = passkey ? checkStepUp(user) : null
  // The impact as the reviewer saw it, read before the decision syncs into the graph.
  const xacThuc = passkey ? { xacThuc: { acr: user.acr, authTime: user.authTime, sid: user.sid } } : {}
  let seal: Record<string, unknown> | null = isReview(props) ? await ekg?.sealFor?.(signer, task, previous, xacThuc, daXem).catch(() => null) as Record<string, unknown> | null : null
  // A passkey step of a process the graph does not rate still leaves its proof in the black box. (validate.ts does not
  // confine passkeySteps to approval steps: a step with no decision is sealed as 'duyet', the nearest value ghi_hop_den takes.)
  if (!seal && passkey) seal = { v: 1, request: { pid: task.processInstanceId, key: keyOf(task.processDefinitionId), title: previous.title }, decider: { username: user.username, name: signer.name }, step: task.name, ...xacThuc }
  // Device evidence is read from storage only when a seal will be written.
  if (seal && Object.keys(info.deviceFields).length) {
    const thietBi = await deviceEvidence(info.deviceFields, { ...previous, ...Object.fromEntries(variables.map((v) => [v.name, v.value])) })
    if (Object.keys(thietBi).length) seal = { ...seal, thietBi }
  }
  // What the decider's step let them see, sealed with the decision: the record holds the whole picture for leaders and managers,
  // and ekg/hop-den-routes.ts hides the rest from a decider who never had it.
  if (seal && access.restricted) seal = { ...seal, gioiHan: { title: access.canRead('title'), thietBi: Object.keys(info.deviceFields).filter(access.canRead) } }
  const sealPayload = seal ? {
    process_instance_id: task.processInstanceId,
    task_id: task.id,
    quy_trinh: keyOf(task.processDefinitionId) ?? task.processDefinitionId,
    quyet_dinh: draft.values.decision as string ?? 'duyet',
    nguoi: user.username,
    noi_dung: { ...seal, ...said, ...(troLy && { troLy }), decidedAt },
  } : null
  let stageId: string | null = null
  if (sealPayload && hopDenOutbox) {
    try {
      stageId = await hopDenOutbox.stage(sealPayload, { capturedAt: decidedAt })
    } catch (err) {
      log.error({ err, task: task.id }, 'decision black box staging failed')
      throw new HttpError(503, 'Chưa ghi được quyết định vào nhật ký nên chưa có gì thay đổi, vui lòng thử lại')
    }
  }
  variables = [...variables, ...counted, { name: `${task.taskDefinitionKey}_by`, type: 'string', value: user.username }]
  // Task-local as well: a step done again overwrites <step>_by, and only this keeps who did it before (workspaces reads it for their right
  // to the case). It is never shown.
  variables = [...variables, { name: COMPLETER_VAR, type: 'string', value: user.username, scope: 'local' }]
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
    // The step still waits. When its sender is taking the case back, that is why nothing was completed.
    const refusedOpen = async (): Promise<HttpError> => {
      release?.()
      const over = await resumeWithdrawal(svc, task.processInstanceId, task.processDefinitionId).catch((err) => { log.warn({ err, pid: task.processInstanceId }, 'withdrawal not finished'); return false })
      return over ? taskClosedError(409) : new HttpError(409, TASK_CONFLICT_MSG)
    }
    // The engine completes nothing on a suspended case.
    if (SUSPENDED.test(detail)) {
      await discardStage()
      throw await refusedOpen()
    }
    // 409 or concurrent-transaction conflict: this call did not commit, so discard its staged black box snapshot.
    // ONLY mark closed when a follow-up GET confirms the task disappeared (404); if still open -> non-closed conflict;
    // if verification itself fails -> unconfirmed outcome (keep passkey touch spent).
    if (status === 409 || LOST_RACE.test(detail)) {
      await discardStage()
      const state = await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`).then(
        () => 'open',
        (err) => (upstreamStatusOf(err) === 404 ? 'closed' : 'unknown'),
      )
      if (state === 'closed') {
        release?.()
        throw taskClosedError(409)
      }
      if (state === 'open') throw await refusedOpen()
      throw taskUnconfirmedError()
    }
    // Definite pre-commit client rejections (400, 401, 403, 422): not ambiguous, discard stage and release passkey touch.
    if ([400, 401, 403, 422].includes(status) || isDefinitiveTaskReject(e)) {
      await discardStage()
      release?.()
      throw e
    }
    // A lost race is an answered 500, in more wordings than LOST_RACE knows. The task's history settles it: completed by someone else, so not
    // by this call. An answer that never came is left to the reconciliation below.
    const winner = status !== 500 ? undefined : await gw<{ data?: { id: string; endTime?: string | null; variables?: FlowableVariable[] }[] }>(svc, `/workflow/history/historic-task-instances?taskId=${enc(task.id)}&includeTaskLocalVariables=true`)
      .then((r) => r?.data?.find((x) => x.id === task.id && x.endTime)?.variables?.find((v) => v.name === COMPLETER_VAR)?.value, () => undefined)
    if (winner && winner !== user.username) {
      await discardStage()
      release?.()
      throw taskClosedError(409)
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
  if (draft.values.decision === 'duyet' && !access.restricted) await ekg?.noteApproval?.(user, task, previous).catch((err: unknown) => log.warn({ err, task: task.id }, 'approval not noted for the next budget'))
  // The graph learns of the decision a few seconds later; never fails the decision.
  try { ekgSync?.touch() } catch (err) { log.error(err) }
  const quyTrinh = keyOf(task.processDefinitionId)
  if (quyTrinh && !isSystemProcess(quyTrinh)) {
    const ketQua = ['duyet', 'tu-choi', 'bo-sung'].includes(draft.values.decision as string) ? draft.values.decision as string : undefined
    try { live?.publish({ loai: 'quyet-dinh', quyTrinh, buoc: task.taskDefinitionKey, ketQua }) } catch { /* a live screen never undoes a decision */ }
  }
}

return { allowedTask, readTaskForm, startableDefinition, requireLatest, completeTask, ownCaseError, checkAttachment, passkeyTask, taskHasFile }
}
