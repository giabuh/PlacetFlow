// SPDX-License-Identifier: Apache-2.0
// BFF for the approvals app (Tier 2). Users talk to /data with their own token (row-level security);
// workflow calls use the platform service token, so every access check on tasks happens here.
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import rateLimit from '@fastify/rate-limit'
import { HttpError, toVariables, describe } from './forms.js'
import { verifyUser, bffToken, gw, ensureBucket, putFile, getFile } from './platform.js'
import { canStart } from './catalog.js'
import { draftForm } from './agent.js'
import { startWorker } from './workers.js'
import { screenHandler, docTypeNames } from './screening.js'
import { issueHandler } from './issuing.js'
import { SCHOOL_NAME } from './documents.js'

const ROOT = new URL('..', import.meta.url).pathname
const MAX_UPLOAD = 10 * 1024 * 1024
const MAX_TITLE = 200
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UPLOAD_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain'])

const app = Fastify({ logger: true })

// global: false, so only routes that opt in with config.rateLimit are limited.
await app.register(rateLimit, { global: false })

app.addContentTypeParser([...UPLOAD_TYPES], { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (_req, body, done) => done(null, body))

app.setErrorHandler((err, req, reply) => {
  const status = err.status ?? err.statusCode ?? 500
  if (status >= 500) req.log.error({ err, detail: err.detail }, 'request failed')
  // HttpError messages are written for users; anything else may leak internals.
  const ours = err instanceof HttpError || status < 500
  reply.code(status).send({ message: ours ? err.message : 'Lỗi hệ thống, vui lòng thử lại' })
})

// The matched route decides, not the raw URL: '/%61pi/me' is routed to '/api/me'. The raw prefix
// still counts so unknown /api/ paths answer 401 rather than reaching the static files.
app.addHook('preHandler', async (req) => {
  if (req.routeOptions.url?.startsWith('/api/') || req.url.startsWith('/api/')) req.user = await verifyUser(req.headers.authorization)
})

const enc = encodeURIComponent
const startForm = async (svc, processId) =>
  (await gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(processId)}`)).formProperties
const taskForm = async (svc, taskId) => (await gw(svc, `/workflow/form/form-data?taskId=${enc(taskId)}`)).formProperties

// A task is visible to its assignee or to members of its candidate groups.
async function allowedTask(svc, user, taskId) {
  const task = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`)
  if (task.assignee === user.username) return task
  const links = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`)
  if (links.some((l) => l.type === 'candidate' && user.roles.includes(l.group))) return task
  throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
}

// Returns the definition when the user may start it; hidden processes answer 403 on every route.
async function startableDefinition(svc, user, processId) {
  const [def, links] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions/${enc(String(processId))}`),
    gw(svc, `/workflow/repository/process-definitions/${enc(String(processId))}/identitylinks`),
  ])
  if (!canStart(links, user.roles)) throw new HttpError(403, 'Bạn không được khởi tạo quy trình này')
  return def
}

app.get('/api/me', async (req) => ({ username: req.user.username, roles: req.user.roles }))

app.get('/api/processes', async (req) => {
  const svc = await bffToken()
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&suspended=false&size=100&sort=name')
  // shortcut: one identity-link call per definition; fine for a handful of processes.
  const rows = await Promise.all(defs.data.map(async (d) => {
    const links = await gw(svc, `/workflow/repository/process-definitions/${enc(d.id)}/identitylinks`)
    return canStart(links, req.user.roles) ? { id: d.id, key: d.key, name: d.name, fields: await startForm(svc, d.id) } : null
  }))
  return rows.filter(Boolean)
})

app.post('/api/agent/draft', async (req) => {
  const { processId, text } = req.body ?? {}
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new HttpError(400, 'Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  return draftForm(def.name, await startForm(svc, def.id), text)
})

app.post('/api/requests', async (req) => {
  const { processId, values } = req.body ?? {}
  const svc = await bffToken()
  await startableDefinition(svc, req.user, processId)
  const props = await startForm(svc, String(processId))
  // The purpose is printed verbatim on the certificate, so it is kept to one line's worth.
  const titleField = props.find((p) => p.id === 'title')
  if (titleField && String(values?.title ?? '').trim().length > MAX_TITLE) {
    throw new HttpError(400, `"${titleField.name}" tối đa ${MAX_TITLE} ký tự`)
  }
  const variables = [...toVariables(props, values), { name: 'initiator', type: 'string', value: req.user.username }]
  const pi = await gw(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionId: processId, variables } })
  const title = variables.find((v) => v.name === 'title')?.value ?? pi.processDefinitionName ?? pi.processDefinitionId
  try {
    const [row] = await gw(req.user.token, '/data/requests', {
      method: 'POST',
      body: { process_instance_id: pi.id, process_key: pi.processDefinitionKey ?? String(processId).split(':')[0], title },
    })
    return row
  } catch (e) {
    // Without its row nobody could see the process, so undo it.
    await gw(svc, `/workflow/runtime/process-instances/${enc(pi.id)}`, { method: 'DELETE' }).catch((err) => req.log.error(err))
    throw e
  }
})

app.get('/api/requests', async (req) => {
  const rows = await gw(req.user.token, '/data/requests?order=created_at.desc&limit=50')
  const svc = await bffToken()
  // shortcut: 2-3 workflow calls per row; fine for 50 rows, use one Flowable query when lists grow.
  return Promise.all(rows.map(async (r) => {
    const pid = enc(r.process_instance_id)
    const [hist, vars] = await Promise.all([
      gw(svc, `/workflow/history/historic-process-instances/${pid}`),
      gw(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=100`),
    ])
    const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
    // Users can write process_instance_id through /data, so the row only counts for the process's initiator.
    if (v.initiator !== req.user.username) return null
    let status
    if (hist.endTime) status = hist.endActivityId === 'end-approved' ? 'Đã duyệt' : 'Từ chối'
    else status = (await gw(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`)).data[0]?.name ?? 'Trợ lý AI đang thẩm định'
    return { ...r, process: hist.processDefinitionName, status, done: Boolean(hist.endTime), aiVerdict: v.aiVerdict, aiReview: v.aiReview, comment: v.comment }
  })).then((list) => list.filter(Boolean))
})

app.get('/api/tasks', async (req) => {
  const svc = await bffToken()
  const query = (body) => gw(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, includeProcessVariables: true, size: 100 } })
  const [byGroup, mine] = await Promise.all([query({ candidateGroupIn: req.user.roles }), query({ assignee: req.user.username })])
  const tasks = new Map([...byGroup.data, ...mine.data].map((t) => [t.id, t]))
  return [...tasks.values()].map((t) => {
    const v = Object.fromEntries((t.variables ?? []).map((x) => [x.name, x.value]))
    return { id: t.id, name: t.name, createTime: t.createTime, title: v.title, initiator: v.initiator, aiVerdict: v.aiVerdict }
  })
})

app.get('/api/tasks/:id', async (req) => {
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, req.params.id)
  const [form, vars, pi] = await Promise.all([
    taskForm(svc, task.id),
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`),
  ])
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  return {
    id: task.id,
    name: task.name,
    process: pi.processDefinitionName,
    initiator: v.initiator,
    form: form.map((p) => ({ ...p, value: p.value ?? v[p.id] ?? '' })),
    details: describe(await startForm(svc, pi.processDefinitionId), vars),
    ai: v.aiVerdict ? { verdict: v.aiVerdict, review: v.aiReview } : null,
    ruleReasons: v.ruleReasons || null,
    issueError: v.issueError || null,
    lastComment: v.comment ?? null,
  }
})

async function completeTask(svc, user, task, values) {
  const variables = [
    ...toVariables(await taskForm(svc, task.id), values),
    { name: `${task.taskDefinitionKey}_by`, type: 'string', value: user.username },
  ]
  await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`, { method: 'POST', body: { action: 'complete', variables } })
}

app.post('/api/tasks/:id', async (req) => {
  const svc = await bffToken()
  await completeTask(svc, req.user, await allowedTask(svc, req.user, req.params.id), req.body?.values)
  return { ok: true }
})

const MAX_BATCH = 100

// Approves many screened requests at once. Only 'hop-le' ones are approved; the rest are reported in `skipped`.
app.post('/api/tasks/batch', async (req) => {
  const { ids, values } = req.body ?? {}
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BATCH || !ids.every((i) => typeof i === 'string' && i)) {
    throw new HttpError(400, `Hãy chọn từ 1 đến ${MAX_BATCH} hồ sơ`)
  }
  const svc = await bffToken()
  // All-or-nothing authorization: one id the caller may not handle rejects the whole batch (403) before anything completes.
  const tasks = await Promise.all([...new Set(ids)].map((id) => allowedTask(svc, req.user, id)))
  const done = []
  const skipped = []
  // Sequential on purpose: a failure on one task is reported for that id and does not abort the rest.
  for (const task of tasks) {
    try {
      const verdict = (await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)).find((v) => v.name === 'aiVerdict')?.value
      if (verdict !== 'hop-le') {
        skipped.push({ id: task.id, message: 'Hồ sơ chưa được AI xác nhận là hợp lệ, hãy xem từng hồ sơ' })
        continue
      }
      await completeTask(svc, req.user, task, { ...values, decision: 'duyet' })
      done.push(task.id)
    } catch (e) {
      req.log.error({ err: e, detail: e.detail }, 'batch item failed')
      skipped.push({ id: task.id, message: e instanceof HttpError ? e.message : 'Không duyệt được, hãy thử lại' })
    }
  }
  return { done, skipped }
})

// Certificates. Users read the list through RLS (students: their own, ctsv: all); writes go through the ledger RPCs.
app.get('/api/documents', async (req) => {
  const svc = await bffToken()
  const [rows, names] = await Promise.all([gw(req.user.token, '/data/document_list?order=issued_at.desc'), docLabels(svc)])
  return rows.map((r) => ({ ...r, doc_type_label: names[r.doc_type] ?? r.doc_type }))
})

// docType id -> label from the latest certificate process.
async function docLabels(svc) {
  const defs = await gw(svc, '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true')
  return defs.data[0] ? docTypeNames(svc, defs.data[0].id) : {}
}

// Public: no login. verify_document returns only the abbreviated name and the last 4 digits of the student id.
app.get('/public/verify/:id', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
  reply.header('Cache-Control', 'no-store')
  if (!UUID.test(req.params.id)) return { status: 'khong-ton-tai' }
  const svc = await bffToken()
  const [doc, names] = await Promise.all([
    gw(svc, '/data/rpc/verify_document', { method: 'POST', body: { p: { id: req.params.id } } }),
    docLabels(svc).catch(() => ({})),
  ])
  if (doc.status === 'khong-ton-tai') return { status: doc.status }
  return { ...doc, doc_type_label: names[doc.doc_type] ?? doc.doc_type, school_name: SCHOOL_NAME }
})

app.get('/v/:id', (_req, reply) => reply.sendFile('verify.html'))

async function visibleDocument(user, id) {
  const [doc] = UUID.test(id) ? await gw(user.token, `/data/document_list?id=eq.${id}`) : []
  if (!doc) throw new HttpError(404, 'Không tìm thấy giấy')
  return doc
}

app.get('/api/documents/:id/pdf', async (req, reply) => {
  const doc = await visibleDocument(req.user, req.params.id)
  // Seeded sample certificates have a ledger row but no file.
  const res = await getFile(`documents/${doc.id}.pdf`).catch((e) => {
    throw e.status === 404 ? new HttpError(404, 'Giấy mẫu không có file PDF') : e
  })
  reply.header('Content-Type', 'application/pdf')
  return reply.send(Buffer.from(await res.arrayBuffer()))
})

app.post('/api/documents/:id/revoke', async (req) => {
  if (!req.user.roles.includes('ctsv')) throw new HttpError(403, 'Chỉ phòng CTSV được thu hồi giấy')
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
  if (!reason || reason.length > 500) throw new HttpError(400, 'Hãy nhập lý do thu hồi (tối đa 500 ký tự)')
  const doc = await visibleDocument(req.user, req.params.id)
  if (doc.status === 'da-thu-hoi') throw new HttpError(409, 'Giấy này đã bị thu hồi')
  try {
    await gw(await bffToken(), '/data/rpc/revoke_document', { method: 'POST', body: { p: { id: doc.id, reason, actor: req.user.username } } })
  } catch (e) {
    // Another officer revoked it between the check above and the call.
    if (String(e.detail ?? '').includes('đã bị thu hồi')) throw new HttpError(409, 'Giấy này đã bị thu hồi')
    throw e
  }
  return { ok: true }
})

app.post('/api/files', async (req) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Chỉ nhận PDF, PNG, JPEG hoặc TXT, tối đa 10 MB')
  let name = String(req.headers['x-file-name'] ?? 'tep')
  try { name = decodeURIComponent(name) } catch { /* keep the raw header; it is sanitised below */ }
  name = name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 100)
  const key = `${randomUUID()}/${name}`
  await putFile(key, req.body, req.headers['content-type'])
  return { key }
})

// shortcut: anyone signed in who knows the random key can download; check the owning request when files get sensitive.
app.get('/api/files/:id/:name', async (req, reply) => {
  // Certificates live in the same bucket but are only served through /api/documents/:id/pdf.
  if (req.params.id === 'documents') throw new HttpError(404, 'Không tìm thấy tệp')
  const res = await getFile(`${enc(req.params.id)}/${enc(req.params.name)}`)
  reply.header('Content-Type', res.headers.get('content-type') ?? 'application/octet-stream')
  return reply.send(Buffer.from(await res.arrayBuffer()))
})

app.register(fastifyStatic, { root: join(ROOT, 'dist') })

// Deploy bundled processes that the platform does not know yet. New versions go through scripts/deploy-process.sh.
async function deployProcesses() {
  const dir = join(ROOT, 'processes')
  const svc = await bffToken()
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.bpmn20.xml'))) {
    const xml = readFileSync(join(dir, file), 'utf8')
    const key = xml.match(/<process\s+id="([^"]+)"/)?.[1]
    if (!key || (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}`)).total > 0) continue
    const form = new FormData()
    form.append('file', new Blob([xml], { type: 'text/xml' }), file)
    await gw(svc, '/workflow/repository/deployments', { method: 'POST', form })
    app.log.info({ key }, 'process deployed')
  }
}

async function waitForPlatform() {
  for (let attempt = 1; ; attempt++) {
    try {
      await deployProcesses()
      await ensureBucket()
      return
    } catch (e) {
      if (attempt >= 60) throw e
      app.log.warn({ err: e.message, detail: e.detail }, 'platform not ready, retrying')
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}

await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 8000) })
await waitForPlatform()
startWorker('ai-screen', screenHandler(app.log), app.log)
startWorker('issue-document', issueHandler(app.log), app.log)
