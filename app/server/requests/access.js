// SPDX-License-Identifier: Apache-2.0
// Who may start a process and who may act on a task; completing a task with its approval trail.
import { createHash } from 'node:crypto'
import { HttpError } from '../errors.js'
import { checkDeviceFiles, headFrom, MAX_FILE_BYTES } from './device.js'
import { checkStepUp } from './step-up.js'
import { isSystemProcess, keyOf } from '../workflow/system.js'
import { toVariables } from '../workflow/forms.js'
import { canStart } from './catalog.js'
import { validateDraft, revisionVariables, parseRevisions } from './assistance.js'
import { isReview, parseTrail } from './instances.js'
import { KEY } from '../infra/pdftext.js'
import { ATTEMPT_VAR } from '../ekg/hop-den-outbox.js'

const enc = encodeURIComponent

// Errors where Flowable definitively did NOT commit the task completion (safe to discard the staged black box snapshot).
// Uncertain failures (502/503/504, generic 500, network reset/timeout) may have committed in Flowable before the response
// was lost, so the staged snapshot MUST be kept for attemptId-based reconciliation.
function isDefinitiveTaskReject(e) {
  const detail = String(e?.detail ?? '')
  if (/ -> (400|403|404|409)\b|by another transaction/.test(detail)) return true
  return e instanceof HttpError && [400, 403, 404, 409].includes(e.status)
}

// A key the store never gave fails only when the paper is issued, after every approval, and the request then comes back
// to the approver forever. Stop it at the door.
function checkAttachment(values) {
  if (values.attachment && !KEY.test(values.attachment)) throw new HttpError(400, 'Tệp đính kèm không hợp lệ, hãy tải lại tệp')
}

export function requestAccess(ctx) {
const { gw, bffToken, taskForm, startForm, words, w, W, ekg, ekgSync, hopDenOutbox, live, log, getFile, deviceInfoOf, deps } = ctx
const evidenceMs = deps?.evidenceMs ?? 10_000

const passkeyTask = async (svc, task) => (await deviceInfoOf(svc, task.processDefinitionId)).passkeySteps.includes(task.taskDefinitionKey)

// sha256 of a stored file, streamed: at most `max` bytes and `evidenceMs`, so a slow or huge object cannot hold a decision.
async function sha256Of(key, max) {
  let timer, stopped = false
  const work = (async () => {
    const res = await getFile(key)
    if (Number(res.headers.get('content-length')) > max) { await res.body?.cancel(); throw new Error('file too large') }
    const hash = createHash('sha256')
    let n = 0
    for await (const chunk of res.body) {
      n += chunk.length
      if (stopped || n > max) throw new Error(stopped ? 'timeout' : 'file too large') // leaving the loop cancels the stream
      hash.update(chunk)
    }
    return hash.digest('hex')
  })()
  work.catch(() => {})
  try {
    return await Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => { stopped = true; reject(new Error('timeout')) }, evidenceMs) })])
  } finally { clearTimeout(timer) }
}

// The device values of a decision for the black box: a hash of each stored photo / signature (read from storage), the
// value itself for a location or scan. A file that cannot be read is recorded as such and never blocks the decision.
async function deviceEvidence(kinds, values) {
  const out = {}
  for (const [id, kind] of Object.entries(kinds)) {
    const v = values[id]
    if (v == null || v === '') continue
    if (kind === 'photo' || kind === 'signature') {
      try { out[id] = { kind, sha256: await Promise.all((kind === 'photo' ? JSON.parse(v) : [v]).map((k) => sha256Of(k, MAX_FILE_BYTES[kind]))) } } catch { out[id] = { kind, loi: 'khong-doc-duoc' } }
    } else out[id] = { kind, value: v }
  }
  return out
}

// A task is visible to its assignee, to members of its candidate groups and to a person it was handed to. task.groups feeds lastApproverGroup.
async function allowedTask(svc, user, taskId) {
  const [task, links] = await Promise.all([
    gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch((e) => {
      throw e instanceof HttpError && e.status === 404 ? new HttpError(404, 'Việc này đã được xử lý hoặc không còn chờ duyệt') : e
    }),
    gw(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`),
  ])
  task.groups = links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group)
  // A person a leader handed the task to for a while (bản tin "Giao tạm", api.giao_tam).
  task.users = links.filter((l) => l.type === 'candidate' && l.user).map((l) => l.user)
  if (task.assignee === user.username || task.groups.some((g) => user.roles.includes(g)) || task.users.includes(user.username)) return task
  throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
}

// Returns the definition when the user may start it; hidden processes answer 403 on every route.
async function startableDefinition(svc, user, processId) {
  const [def, links] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions/${enc(String(processId))}`),
    gw(svc, `/workflow/repository/process-definitions/${enc(String(processId))}/identitylinks`),
  ])
  if (isSystemProcess(def.key) || !canStart(links, user.roles)) throw new HttpError(403, `Bạn không được khởi tạo ${await w('quyTrinh')} này`)
  return def
}

// A form opened on an old version still names it: without this, a process that just gained an approver would keep
// accepting requests on the old path. Only these two routes: an old id on /agent/draft is harmless.
// Staff read this, so the message follows the organization's word for a process.
async function requireLatest(svc, def) {
  const latest = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(def.key)}&latest=true`)).data?.[0]
  if (latest && latest.id !== def.id) throw new HttpError(409, `${await W('quyTrinh')} vừa được cập nhật, hãy tải lại biểu mẫu`)
}

// troLy: { viec, cau } when the assistant prepared this decision; recorded in the black box only, never in the workflow.
async function completeTask(svc, user, task, values, { troLy } = {}) {
  const props = await taskForm(svc, task.id)
  const info = await deviceInfoOf(svc, task.processDefinitionId)
  const passkey = info.passkeySteps.includes(task.taskDefinitionKey)
  if (passkey && troLy) throw new HttpError(403, 'Bước này cần xác nhận bằng passkey, trợ lý không duyệt thay được.')
  const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
  const previous = Object.fromEntries(vars.map((v) => [v.name, v.value]))
  const draft = validateDraft(props, values, false, { previous })
  checkAttachment(draft.values)
  await checkDeviceFiles(headFrom(getFile), props, draft.values)
  let variables = toVariables(props, draft.values, { previous })
  const decidedAt = hopDenOutbox?.nowIso ? hopDenOutbox.nowIso() : new Date().toISOString()
  if (!isReview(props)) {
    if (task.assignee) {
      // The requester's own supplement step: only they complete it.
      if (previous.initiator !== user.username || task.assignee !== user.username) throw new HttpError(403, `Chỉ ${await w('nguoiGui')} được bổ sung ${await w('hoSo')}`)
      variables = revisionVariables(props, previous, draft.values, user.username, await words())
    } else if (!(task.groups ?? []).some((g) => user.roles.includes(g)) && !(task.users ?? []).includes(user.username)) {
      // A staff step belongs to its candidate groups (allowedTask checked it too; this keeps the rule next to the write).
      throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
    }
    // A staff step writes its typed values and <id>_by only: no trail row, the trail is printed on the document.
  } else {
    // Every decision path (task, batch, assistant) ends here: nobody decides on a case they sent. The task stays for the rest of the group.
    if (previous.initiator === user.username) throw new HttpError(403, `Bạn là ${await w('nguoiGui')} ${await w('hoSo')} này nên không tự duyệt được; người khác trong nhóm sẽ duyệt`)
    if (draft.values.decision === 'bo-sung') {
      if (!draft.values.comment?.trim()) throw new HttpError(400, `Hãy nêu rõ thông tin ${await w('nguoiGui')} cần bổ sung`)
      if (parseRevisions(previous.revisionHistory, await words()).length >= 50) throw new HttpError(409, `${await W('hoSo')} đã bổ sung 50 lần; hãy liên hệ ${await w('donVi')} xử lý`)
      const pi = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`)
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
      { name: 'approvers', type: 'string', value: (previous.approvers || ',').includes(`,${user.username},`) ? previous.approvers : `${previous.approvers || ','}${user.username},` },
    ]
  }
  // The passkey proof is checked after every other refusal and before the first write: a refused step changes nothing,
  // and a touch is spent only by a decision that gets this far.
  const release = passkey ? checkStepUp(user) : null
  // The impact as the reviewer saw it, read before the decision syncs into the graph.
  const xacThuc = passkey ? { xacThuc: { acr: user.acr, authTime: user.authTime, sid: user.sid } } : {}
  let seal = isReview(props) ? await ekg?.sealFor?.(user, task, previous, xacThuc).catch(() => null) : null
  // A passkey step of a process the graph does not rate still leaves its proof in the black box. (validate.js does not
  // confine passkeySteps to approval steps: a step with no decision is sealed as 'duyet', the nearest value ghi_hop_den takes.)
  if (!seal && passkey) seal = { v: 1, request: { pid: task.processInstanceId, key: keyOf(task.processDefinitionId), title: previous.title }, decider: { username: user.username, name: user.name ?? user.username }, step: task.name, ...xacThuc }
  // Device evidence is read from storage only when a seal will be written.
  if (seal && Object.keys(info.deviceFields).length) {
    const thietBi = await deviceEvidence(info.deviceFields, { ...previous, ...Object.fromEntries(variables.map((v) => [v.name, v.value])) })
    if (Object.keys(thietBi).length) seal = { ...seal, thietBi }
  }
  const sealPayload = seal ? {
    process_instance_id: task.processInstanceId,
    task_id: task.id,
    quy_trinh: keyOf(task.processDefinitionId) ?? task.processDefinitionId,
    quyet_dinh: draft.values.decision ?? 'duyet',
    nguoi: user.username,
    noi_dung: { ...seal, ...(troLy && { troLy }), decidedAt },
  } : null
  let stageId = null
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
  try {
    await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`, { method: 'POST', body: { action: 'complete', variables } })
  } catch (e) {
    if (stageId && hopDenOutbox) {
      if (isDefinitiveTaskReject(e)) {
        await hopDenOutbox.discard(stageId).catch((err) => log.warn({ err, task: task.id }, 'decision black box stage cleanup failed'))
      } else {
        await hopDenOutbox.markReconciling(stageId, e).catch((err) => log.error({ err, task: task.id }, 'decision black box reconcile mark failed'))
      }
    }
    // A double click, or two approvers at once: the other request won, which is not a platform failure. Flowable says so
    // with a 500 when the two overlap exactly.
    release?.() // the decision did not happen: the same touch may try again
    if (/ -> (404|409)\b|by another transaction/.test(String(e.detail ?? ''))) throw new HttpError(409, 'Việc này đã được xử lý hoặc không còn chờ duyệt')
    throw e
  }
  if (sealPayload) {
    if (hopDenOutbox) {
      await hopDenOutbox.confirm(stageId, sealPayload, decidedAt).catch((err) => log.error({ err, task: task.id }, 'decision black box queue write failed'))
      await hopDenOutbox.deliverNow(svc, sealPayload, decidedAt, stageId)
    } else {
      await gw(svc, '/data/rpc/ghi_hop_den', { method: 'POST', body: { p: sealPayload } })
        .catch((err) => log.error({ err, task: task.id }, 'decision black box not recorded'))
    }
  }
  // The graph learns of the decision a few seconds later; never fails the decision.
  try { ekgSync?.touch() } catch (err) { log.error(err) }
  const quyTrinh = keyOf(task.processDefinitionId)
  if (quyTrinh && !isSystemProcess(quyTrinh)) {
    const ketQua = ['duyet', 'tu-choi', 'bo-sung'].includes(draft.values.decision) ? draft.values.decision : undefined
    try { live?.publish({ loai: 'quyet-dinh', quyTrinh, buoc: task.taskDefinitionKey, ketQua }) } catch { /* a live screen never undoes a decision */ }
  }
}

return { allowedTask, startableDefinition, requireLatest, completeTask, checkAttachment, passkeyTask }
}
