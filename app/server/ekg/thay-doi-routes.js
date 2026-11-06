// SPDX-License-Identifier: Apache-2.0
// Process change impact and actual paths (spec 6, C3): reads Flowable, PostgREST and the canvas pure modules, and joins them
// with the diff (thay-doi.js) and the path counter (duong-di.js). Nothing is stored. Every read runs as the service after
// the caller's role has been checked.
import { HttpError } from '../errors.js'
import { requireAdmin, BODY_LIMIT } from '../builder/routes.js'
import { manages, ADMIN_ROLE } from '../workflow/ownership.js'
import { isSystemProcess } from '../workflow/system.js'
import { managersOf } from '../workflow/definitions.js'
import { parseXml } from '../workflow/bpmn.js'
import { checkGraphShape } from '../canvas/check.js'
import { prepareGraph } from '../canvas/model.js'
import { graphToPackage, meaningOf } from '../canvas/codec.js'
import { loadSources } from '../sources/lookup.js'
import { processOf } from './sources.js'
import { dmnXml } from './dmn-cache.js'
import { expenseConfig, requestFacts } from './expense.js'
import { shapeOf, stepEdges, diffShapes, clauseEffects } from './thay-doi.js'
import { pathsOf } from './duong-di.js'

const enc = encodeURIComponent
const ROLE = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
const BAD = 'Thiếu hoặc sai thông tin'
const NO_VERSION = 'Không tìm thấy phiên bản này'
const ONE_VERSION = 'Chỉ có một phiên bản, chưa có gì để so'
const UNREADABLE = 'Bản nháp không đọc được'
const INCOMPLETE = 'Bản nháp chưa hoàn chỉnh, hãy kiểm tra trên khung vẽ'
const DOWN = 'Chưa đọc được dữ liệu thay đổi, hãy thử lại sau'
const PAGE = 1000
const MAX_PAGES = 10
const VERSION = /^[1-9]\d{0,5}$/
const toVersion = (v) => (VERSION.test(String(v)) ? Number(v) : null)
const quoted = (s) => enc(`"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

// Our own 4xx pass; a gateway error (gw always sets `detail`) or anything unexpected is the house 502.
async function platform(fn) {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof HttpError && e.status < 500 && !e.detail) throw e
    throw Object.assign(new HttpError(502, DOWN), { detail: e.detail ?? e.message })
  }
}

export function thayDoiRoutes(app, ctx) {
const { gw, bffToken, rawXml, w: word, W: Word } = ctx
const isLeader = (u) => u.roles.includes('ban-giam-doc')
const gate = (u) => { if (!u.roles.includes(ADMIN_ROLE) && !isLeader(u)) throw new HttpError(403, ROLE) }

const versionsOf = async (svc, key) => (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100&sort=version&order=desc`)).data
  .sort((a, b) => b.version - a.version)

// The process the viewer may use: its versions (newest first) and the latest one read.
async function open(svc, user, key, always = false) {
  const versions = isSystemProcess(key) ? [] : await versionsOf(svc, key)
  if (!versions.length) throw new HttpError(404, `Không tìm thấy ${await word('quyTrinh')} này`)
  const xml = await rawXml(svc, versions[0].id)
  if ((always || !isLeader(user)) && !manages(user.roles, managersOf(parseXml(xml)))) throw new HttpError(403, `${await Word('quyTrinh')} này do nhóm khác quản lý`)
  return { versions, latest: processOf(versions[0], xml), head: { def: versions[0], bpmn: xml } }
}

// One deployed version as bpmn + decision tables; a table that is not deployed any more is left out.
async function readVersion(svc, key, v, { head, noDmn = false }) {
  let { def, bpmn } = head.def.version === v ? head : {}
  if (!def) {
    def = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&version=${v}`)).data?.[0]
    if (!def) throw new HttpError(404, NO_VERSION)
    bpmn = await rawXml(svc, def.id)
  }
  const dmns = noDmn ? [] : (await Promise.all(processOf(def, bpmn).rules.map((k) => dmnXml(gw, svc, k)))).filter(Boolean).map((xml) => ({ xml }))
  return { def, bpmn, dmns, name: def.name || key }
}

const shapeFrom = (key, side) => shapeOf({ key, name: side.name, bpmn: side.bpmn, dmns: side.dmns })
const meaning = (side) => { try { return JSON.stringify(meaningOf({ bpmn: side.bpmn, dmns: side.dmns.map((d) => d.xml) })) } catch { return null } }

const labels = (roles) => {
  const names = new Map(roles.map((r) => [r.ma, r.ten]))
  return (code) => {
    const m = /^\$\{(.+)\}$/.exec(code)
    return { ma: code, ten: m ? (m[1] === 'initiator' ? 'Người gửi' : `Theo dữ liệu: ${m[1]}`) : names.get(code) ?? code }
  }
}

const sideView = (shape, label) => {
  const names = new Map([['bat-dau', 'Bắt đầu'], ['ket-thuc', 'Kết thúc'], ...shape.steps.map((s) => [s.id, s.ten])])
  return (s) => s && { ten: s.ten, nhom: s.nhom.map(label), tiepTheo: s.tiepTheo.map((id) => ({ id, ten: names.get(id) ?? id })) }
}

async function clausesOf(svc, links) {
  if (!links.length) return {}
  const policies = new Map((await gw(svc, '/data/quy_che?select=ma,ten,phien_ban')).map((r) => [r.ma, r]))
  const out = {}
  await Promise.all([...new Set(links.map((l) => l.ma))].filter((ma) => policies.has(ma)).map(async (ma) => {
    const p = policies.get(ma)
    for (const d of await gw(svc, `/data/quy_che_dieu?select=ref,tieu_de,bam&ma=eq.${quoted(ma)}&phien_ban=eq.${p.phien_ban}`)) out[`${ma}#${d.ref}`] = { ten: p.ten, tieuDe: d.tieu_de, bam: d.bam }
  }))
  return out
}

// Open work of the process: counts only, never titles or requesters.
async function openWork(svc, key, latest, buoc) {
  const [hist, tasks] = await Promise.all([
    gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processDefinitionKey: key, finished: false, includeProcessVariables: true, size: PAGE } }),
    gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, size: PAGE } }),
  ])
  const limited = (hist.total ?? hist.data.length) >= PAGE || (tasks.total ?? tasks.data.length) >= PAGE
  const changed = new Set(buoc.filter((b) => b.trangThai === 'bo' || b.trangThai === 'doi').map((b) => b.id))
  const atChanged = new Set(tasks.data.filter((x) => changed.has(x.taskDefinitionKey)).map((x) => x.processInstanceId))
  const waiting = new Map()
  for (const x of tasks.data) waiting.set(x.taskDefinitionKey, (waiting.get(x.taskDefinitionKey) ?? 0) + 1)
  const byVersion = new Map()
  for (const h of hist.data) { const v = Number(String(h.processDefinitionId).split(':')[1]); byVersion.set(v, (byVersion.get(v) ?? 0) + 1) }
  const dangChay = { tong: hist.data.length, theoPhienBan: [...byVersion].map(([phienBan, so]) => ({ phienBan, so })).sort((a, b) => b.phienBan - a.phienBan),
    taiBuocDoi: hist.data.filter((h) => atChanged.has(h.id)).length }
  let donVi = null
  if (expenseConfig(latest.objects)) {
    const names = new Map((await gw(svc, '/data/ns_don_vi?select=ma_dv,ten')).map((u) => [u.ma_dv, u.ten]))
    const units = new Map()
    for (const h of hist.data) {
      const vars = Object.fromEntries((h.variables ?? []).map((v) => [v.name, v.value]))
      const unit = requestFacts({ pid: h.id, processKey: key, vars, startedAt: h.startTime })?.unit
      if (!unit) continue
      const u = units.get(unit) ?? { ma: unit, ten: names.get(unit) ?? unit, so: 0, taiBuocDoi: 0 }
      u.so++
      if (atChanged.has(h.id)) u.taiBuocDoi++
      units.set(unit, u)
    }
    donVi = [...units.values()].sort((a, b) => b.so - a.so || (a.ma < b.ma ? -1 : 1))
  }
  return { dangChay, donVi, waiting, limited }
}

// before / after: { bpmn, dmns, name }. truoc / sau: the labels the answer carries.
async function impact(svc, key, latest, before, after, truoc, sau) {
  const [shapeB, shapeA] = [shapeFrom(key, before), shapeFrom(key, after)]
  const diff = diffShapes(shapeB, shapeA)
  const [roles, links] = await Promise.all([gw(svc, '/data/vai_tro?select=ma,ten'),
    gw(svc, `/data/quy_che_lien_ket?select=*&trang_thai=eq.dong-y&quy_trinh=eq.${quoted(key)}`)])
  const [clauses, work] = await Promise.all([clausesOf(svc, links), openWork(svc, key, latest, diff.buoc)])
  const [viewB, viewA] = [sideView(shapeB, labels(roles)), sideView(shapeA, labels(roles))]
  const buoc = diff.buoc.map((b) => ({ id: b.id, trangThai: b.trangThai, doi: b.doi, ten: b.sau?.ten ?? b.truoc.ten,
    truoc: b.truoc && viewB(b.truoc), sau: b.sau && viewA(b.sau), dangCho: work.waiting.get(b.id) ?? 0 }))
  const [mB, mA] = [meaning(before), meaning(after)]
  const noChange = diff.buoc.every((b) => b.trangThai === 'giu') && !diff.luat.length
  return { key, name: after.name, truoc, sau, buoc, luat: diff.luat, thayDoiKhac: mB === null || mA === null ? null : noChange && mB !== mA,
    dangChay: work.dangChay, donVi: work.donVi,
    quyChe: clauseEffects({ links, clauses, before: shapeB.candidates, after: shapeA.candidates, diff }), limited: work.limited }
}

app.get('/api/thay-doi', async (req) => platform(async () => {
  gate(req.user)
  const svc = await bffToken()
  const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')).data.filter((d) => !isSystemProcess(d.key))
  const mine = (await Promise.all(defs.map(async (d) => isLeader(req.user) || manages(req.user.roles, managersOf(parseXml(await rawXml(svc, d.id)))) ? d : null))).filter(Boolean)
  return { processes: await Promise.all(mine.map(async (d) => {
    const [versions, running] = await Promise.all([versionsOf(svc, d.key), gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(d.key)}&size=1`)])
    return { key: d.key, name: d.name || d.key, phienBan: d.version, phienBanCu: versions.map((v) => v.version).filter((v) => v < d.version), dangChay: running.total ?? 0 }
  })) }
}))

app.get('/api/thay-doi/:key', async (req) => platform(async () => {
  gate(req.user)
  const { tu, den } = req.query
  const [from, to] = [tu === undefined ? null : toVersion(tu), den === undefined ? null : toVersion(den)]
  if ((tu !== undefined && from === null) || (den !== undefined && to === null) || (from !== null && to !== null && from >= to)) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const { versions, latest, head } = await open(svc, req.user, req.params.key)
  const after = to ?? versions[0].version
  const before = from ?? versions.map((v) => v.version).find((v) => v < after)
  if (from !== null && from >= after) throw new HttpError(400, BAD)
  if (before === undefined) throw new HttpError(400, ONE_VERSION)
  const [b, a] = [await readVersion(svc, req.params.key, before, { head }), await readVersion(svc, req.params.key, after, { head })]
  return impact(svc, req.params.key, latest, b, a, { loai: 'phien-ban', phienBan: before }, { loai: 'phien-ban', phienBan: after })
}))

app.post('/api/thay-doi/:key/nhap', { bodyLimit: BODY_LIMIT }, async (req) => platform(async () => {
  gate(req.user)
  requireAdmin(req.user)
  const { graph, baseVersion } = req.body ?? {}
  if (!Number.isSafeInteger(baseVersion) || baseVersion < 1) throw new HttpError(400, BAD)
  if (!checkGraphShape(graph).ok) throw new HttpError(400, UNREADABLE)
  const svc = await bffToken()
  const key = req.params.key
  const { versions, latest, head } = await open(svc, req.user, key, true)
  if (!versions.some((v) => v.version === baseVersion)) throw new HttpError(404, NO_VERSION)
  // The draft replaces the latest version when deployed, so it is compared with that one; baseVersion only tells it is stale.
  const base = await readVersion(svc, key, versions[0].version, { head })
  const sources = await loadSources(gw, svc)
  let prepared
  try { prepared = prepareGraph({ ...graph, process: { ...graph.process, keySource: 'deployed' } }, { sources }) } catch { throw new HttpError(400, INCOMPLETE) }
  if (prepared.process.key !== key) throw new HttpError(400, BAD)
  let pkg
  try { pkg = graphToPackage(prepared, { sources }) } catch { throw new HttpError(400, INCOMPLETE) }
  const draft = { bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns).map((xml) => ({ xml })), name: prepared.process.name || key }
  return impact(svc, key, latest, base, draft, { loai: 'phien-ban', phienBan: versions[0].version }, { loai: 'nhap', baseVersion, cu: baseVersion < versions[0].version })
}))

app.get('/api/thay-doi/:key/duong-di', async (req) => platform(async () => {
  gate(req.user)
  const v = req.query.phienBan === undefined ? null : toVersion(req.query.phienBan)
  if (req.query.phienBan !== undefined && v === null) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const key = req.params.key
  const { versions, head } = await open(svc, req.user, key)
  const side = await readVersion(svc, key, v ?? versions[0].version, { head, noDmn: true })
  const activities = []
  let limited = false
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = (await gw(svc, `/workflow/history/historic-activity-instances?processDefinitionId=${enc(side.def.id)}&sort=startTime&order=asc&start=${page * PAGE}&size=${PAGE}`)).data ?? []
    activities.push(...rows)
    if (rows.length < PAGE) break
    limited = page === MAX_PAGES - 1
  }
  const steps = shapeOf({ key, name: side.name, bpmn: side.bpmn }).steps.map((s) => ({ id: s.id, ten: s.ten }))
  return { key, name: side.name, phienBan: side.def.version, ...pathsOf({ activities, steps, designed: stepEdges(side.bpmn) }), limited }
}))
}
