// SPDX-License-Identifier: Apache-2.0
// Internal regulations (spec 4, C3): register a version, read it with its links, compare versions, propose and confirm links.
// The tables are service-only; every read and write here runs as the service after the caller's role has been checked.
import { HttpError } from '../errors.js'
import { requireAdmin } from '../builder/routes.js'
import { manages, ADMIN_ROLE } from '../workflow/ownership.js'
import { isSystemProcess } from '../workflow/system.js'
import { managersOf } from '../workflow/definitions.js'
import { parseXml } from '../workflow/bpmn.js'
import { readAttachment, QueueFullError, extractInWorker } from '../infra/pdftext.js'
import { processOf } from './sources.js'
import { dmnXml } from './dmn-cache.js'
import { splitClauses, diffVersions, candidatesOf, keywordProposals, createQuyCheAi, linkState } from './quy-che.js'

const enc = encodeURIComponent
const BAD = 'Thiếu hoặc sai thông tin'
const NO_POLICY = 'Không tìm thấy quy chế này'
const NO_VIEW = 'Bạn không được xem quy chế'
const BUSY = 'Đang bận đọc tệp, hãy thử lại sau ít phút'
const TOO_MANY = 'Văn bản có quá nhiều dòng bắt đầu bằng "Điều", hãy kiểm tra lại tệp'
const MA = /^[a-z0-9-]{2,60}$/
// Path words under /api/quy-che/ that a regulation code must not take.
const RESERVED = new Set(['ung-vien', 'so-sanh', 'de-xuat', 'lien-ket'])
const MAX_TEXT = 200_000
const MAX_CLAUSES = 500
const MAX_CLAUSE = 20_000
// A PostgREST filter value is double-quoted so a comma or parenthesis cannot split it.
const quoted = (s) => enc(`"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
const candId = (l) => `${l.loai}:${l.quy_trinh}:${l.dich}`

export function quyCheRoutes(app, ctx) {
const { gw, bffToken, rawXml, getFile, w: word, W: Word } = ctx
const otherTeam = async () => new HttpError(403, `${await Word('quyTrinh')} này do nhóm khác quản lý`)
const noProcess = async () => new HttpError(404, `Không tìm thấy ${await word('quyTrinh')} này`)
const ai = ctx.deps?.quyCheAi ?? createQuyCheAi({ log: ctx.log })
const extract = ctx.deps?.pdfExtract ?? extractInWorker

const isLeader = (u) => u.roles.includes('ban-giam-doc')
const reader = (u) => { if (!u.roles.includes(ADMIN_ROLE) && !isLeader(u)) throw new HttpError(403, NO_VIEW) }
const parseNat = (v) => (/^\d{1,6}$/.test(String(v)) ? Number(v) : null)

// The deployed processes as one request sees them; each process's facts and decision tables are read once.
async function world(svc) {
  const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=1000&sort=name')).data.filter((d) => !isSystemProcess(d.key))
  const byKey = new Map(defs.map((d) => [d.key, d]))
  const infos = new Map()
  const info = (key) => {
    if (!infos.has(key)) {
      infos.set(key, (async () => {
        // The listing is one truncated page: a key missing from it is looked up directly before it counts as gone.
        let def = byKey.get(key)
        if (!def) {
          def = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`)).data?.[0]
          if (!def || isSystemProcess(def.key)) return null
        }
        const xml = await rawXml(svc, def.id)
        return { ...processOf(def, xml), managers: managersOf(parseXml(xml)) }
      })())
    }
    return infos.get(key)
  }
  // Processes whose candidates could not be read in full: their links are "unknown", never "gone".
  const failed = new Set()
  const candMemo = new Map()
  // id -> candidate for one process; a failure is logged and leaves that DMN's rows out.
  const cands = (key) => {
    if (!candMemo.has(key)) {
      candMemo.set(key, (async () => {
        try {
          const p = await info(key)
          if (!p) return new Map()
          const dmns = (await Promise.all(p.rules.map((k) => dmnXml(gw, svc, k).catch((err) => {
            ctx.log?.warn?.({ err, detail: err.detail, key: k }, 'quy che: decision table unreadable, its rows are left out')
            failed.add(key)
            return null
          })))).filter(Boolean).map((xml) => ({ xml }))
          return new Map(candidatesOf([{ key, name: p.name, steps: p.steps, dmns }]).map((c) => [c.id, c]))
        } catch (err) {
          ctx.log?.warn?.({ err, detail: err.detail, key }, 'quy che: candidates unreadable')
          failed.add(key)
          return new Map()
        }
      })())
    }
    return candMemo.get(key)
  }
  const mine = async (user, key) => { try { const p = await info(key); return Boolean(p) && manages(user.roles, p.managers) } catch { return false } }
  return {
    keys: defs.map((d) => d.key), info, cands,
    // The process for display only: null when it is gone or its BPMN cannot be read, so one bad process never fails a page.
    peek: (key) => info(key).catch((err) => { ctx.log?.warn?.({ err, detail: err.detail, key }, 'quy che: process unreadable'); return null }),
    manages: mine,
    managedBy: async (user) => (await Promise.all(defs.map((d) => mine(user, d.key).then((ok) => ok && d.key)))).filter(Boolean),
    // 'ok' | 'xem-lai' | 'mat' | null (not known: the process could not be read)
    state: async (l, clause) => {
      const cand = (await cands(l.quy_trinh)).get(candId(l))
      return !cand && failed.has(l.quy_trinh) ? null : linkState(l, clause, cand)
    },
  }
}

const policyOf = async (svc, ma) => {
  if (!MA.test(ma)) throw new HttpError(404, NO_POLICY)
  const [p] = await gw(svc, `/data/quy_che?select=ma,ten,phien_ban,at&ma=eq.${quoted(ma)}`)
  if (!p) throw new HttpError(404, NO_POLICY)
  return p
}
const dieuOf = (svc, ma, v) => gw(svc, `/data/quy_che_dieu?select=ref,thu_tu,tieu_de,noi_dung,bam&ma=eq.${quoted(ma)}&phien_ban=eq.${v}&order=thu_tu`)
// A writer's 22023 is the caller's mistake: a fixed message, never the SQL text.
async function rpc(svc, name, p) {
  try {
    return await gw(svc, `/data/rpc/${name}`, { method: 'POST', body: { p } })
  } catch (e) {
    const d = String(e.detail ?? '')
    if (!/"code":\s*"22023"/.test(d)) throw e
    throw new HttpError(d.includes(NO_POLICY) ? 404 : 400, d.includes(NO_POLICY) ? NO_POLICY : BAD)
  }
}
const save = (svc, row) => rpc(svc, 'quy_che_lien_ket_luu', row)
const linksOf = (svc, ma, ref) => gw(svc, `/data/quy_che_lien_ket?select=*&ma=eq.${quoted(ma)}${ref ? `&ref=eq.${quoted(ref)}` : ''}&order=ref,loai,quy_trinh,dich`)

// A link as the page shows it: only for a process the viewer manages (a leader sees all).
async function linkViews(w, user, links, clause) {
  const out = []
  for (const l of links) {
    if (!isLeader(user) && !(await w.manages(user, l.quy_trinh))) continue
    const cand = (await w.cands(l.quy_trinh)).get(candId(l))
    out.push({ loai: l.loai, quyTrinh: l.quy_trinh, quyTrinhTen: (await w.peek(l.quy_trinh))?.name ?? l.quy_trinh, dich: l.dich, nhan: cand?.label ?? l.dich,
      trangThai: l.trang_thai, nguon: l.nguon, lyDo: l.ly_do ?? null, tinhTrang: l.trang_thai === 'dong-y' ? await w.state(l, clause) : null })
  }
  return out
}

// A clause is enforced by a confirmed link whose target is not gone (an unreadable target counts as there).
const enforcedRefs = async (w, clauses, links) => {
  const ok = new Set()
  await Promise.all(clauses.map(async (d) => {
    for (const l of links.filter((x) => x.ref === d.ref && x.trang_thai === 'dong-y')) {
      if (await w.state(l, d) !== 'mat') { ok.add(d.ref); return }
    }
  }))
  return ok
}

app.get('/api/quy-che', async (req) => {
  reader(req.user)
  const svc = await bffToken()
  const [policies, links, w] = await Promise.all([gw(svc, '/data/quy_che?select=ma,ten,phien_ban,at&order=ma'),
    gw(svc, '/data/quy_che_lien_ket?select=*&trang_thai=eq.dong-y'), world(svc)])
  return { items: await Promise.all(policies.map(async (p) => {
    const dieu = await dieuOf(svc, p.ma, p.phien_ban)
    const ok = await enforcedRefs(w, dieu, links.filter((l) => l.ma === p.ma))
    return { ma: p.ma, ten: p.ten, phienBan: p.phien_ban, soDieu: dieu.length, chuaThucThi: dieu.filter((d) => !ok.has(d.ref)).length, at: p.at }
  })) }
})

app.post('/api/quy-che', async (req) => {
  requireAdmin(req.user)
  const b = req.body ?? {}
  const ten = typeof b.ten === 'string' ? b.ten.trim() : ''
  const hasText = typeof b.text === 'string' && b.text.trim() !== ''
  const hasFile = typeof b.fileKey === 'string' && b.fileKey.trim() !== ''
  let ma = b.ma === undefined ? slug(ten) : b.ma
  if (b.ma === undefined && RESERVED.has(ma)) ma = `${ma}-1`
  if (!ten || ten.length > 300 || hasText === hasFile || (b.text != null && b.fileKey != null) || (hasText && b.text.length > MAX_TEXT)
    || (b.ma !== undefined && typeof b.ma !== 'string') || !MA.test(ma) || RESERVED.has(ma)) throw new HttpError(400, BAD)
  let text = b.text
  if (hasFile) {
    let read
    try {
      read = await readAttachment(b.fileKey, { getFile, extract })
    } catch (e) {
      if (e instanceof QueueFullError) throw new HttpError(503, BUSY)
      throw e
    }
    if (read.unreadable) throw new HttpError(400, `Không đọc được tệp: ${read.unreadable}`)
    text = read.text
    if (text.length > MAX_TEXT) throw new HttpError(400, BAD)
  }
  let now
  try {
    now = splitClauses(text)
  } catch (e) {
    if (e.code === 'TOO_MANY_HEADINGS') throw new HttpError(400, TOO_MANY)
    throw e
  }
  if (!now.length) throw new HttpError(400, 'Không tìm thấy Điều nào trong văn bản')
  if (now.length > MAX_CLAUSES || now.some((c) => c.noi_dung.length > MAX_CLAUSE)) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const [existing] = await gw(svc, `/data/quy_che?select=ma,phien_ban&ma=eq.${quoted(ma)}`)
  const previous = existing ? await dieuOf(svc, ma, existing.phien_ban) : null
  const saved = await rpc(svc, 'quy_che_luu', { ma, ten, nguoi: req.user.username, dieu: now })
  if (saved.moi) ctx.ekgSync?.touch?.()
  return { ma, phienBan: saved.phien_ban, moi: saved.moi, soSanh: previous ? diffVersions(previous, now) : null }
})

app.get('/api/quy-che/ung-vien', async (req) => {
  requireAdmin(req.user)
  const key = req.query.quyTrinh
  if (typeof key !== 'string' || !key || key.length > 200) throw new HttpError(400, BAD)
  const w = await world(await bffToken())
  if (!(await w.info(key))) throw await noProcess()
  if (!(await w.manages(req.user, key))) throw await otherTeam()
  return { items: [...(await w.cands(key)).values()].map(({ id, loai, quyTrinh, dich, label, text }) => ({ id, loai, quyTrinh, dich, label, text })) }
})

app.get('/api/quy-che/:ma', async (req) => {
  reader(req.user)
  const svc = await bffToken()
  const p = await policyOf(svc, req.params.ma)
  const v = req.query.phienBan === undefined ? p.phien_ban : parseNat(req.query.phienBan)
  if (v === null) throw new HttpError(400, BAD)
  if (v < 1 || v > p.phien_ban) throw new HttpError(404, NO_POLICY)
  const [dieu, links, w] = await Promise.all([dieuOf(svc, p.ma, v), linksOf(svc, p.ma), world(svc)])
  // The unfiltered links decide enforcement: a clause is not unenforced just because the viewer manages no linked process.
  const ok = await enforcedRefs(w, dieu, links)
  const chua = dieu.filter((d) => !ok.has(d.ref)).map((d) => d.ref)
  const out = []
  for (const d of dieu) out.push({ ref: d.ref, tieuDe: d.tieu_de, noiDung: d.noi_dung, lienKet: await linkViews(w, req.user, links.filter((l) => l.ref === d.ref), d) })
  return { ma: p.ma, ten: p.ten, phienBan: v, phienBans: Array.from({ length: p.phien_ban }, (_, i) => i + 1), dieu: out, chuaThucThi: chua }
})

app.get('/api/quy-che/:ma/so-sanh', async (req) => {
  reader(req.user)
  const svc = await bffToken()
  const p = await policyOf(svc, req.params.ma)
  const den = p.phien_ban
  const tu = req.query.tu === undefined ? den - 1 : parseNat(req.query.tu)
  if (tu === null || tu < 1 || tu >= den) throw new HttpError(400, BAD)
  const [before, now, links, w] = await Promise.all([dieuOf(svc, p.ma, tu), dieuOf(svc, p.ma, den), linksOf(svc, p.ma), world(svc)])
  const dieu = []
  const counts = new Map() // key -> running instances, one call per process in this request
  const runningOf = (key) => {
    if (!counts.has(key)) counts.set(key, gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`).then((r) => r.total ?? 0))
    return counts.get(key)
  }
  for (const d of diffVersions(before, now)) {
    const keys = d.status === 'doi' || d.status === 'bo'
      ? [...new Set(links.filter((l) => l.ref === d.ref && l.trang_thai === 'dong-y').map((l) => l.quy_trinh))] : []
    const anhHuong = []
    for (const key of keys) {
      if (!isLeader(req.user) && !(await w.manages(req.user, key))) continue
      const proc = await w.peek(key)
      const running = proc ? await runningOf(key) : 0
      anhHuong.push({ key, name: proc?.name ?? key, dangChay: running })
    }
    dieu.push({ ref: d.ref, status: d.status, tieuDe: (d.sau ?? d.truoc).tieu_de, anhHuong })
  }
  return { tu, den, dieu }
})

// The latest version's clause, and the caller's view of its links.
async function clauseLinks(svc, w, user, p, ref) {
  const clause = (await dieuOf(svc, p.ma, p.phien_ban)).find((d) => d.ref === ref)
  if (!clause) throw new HttpError(400, BAD)
  return { clause, view: async () => ({ lienKet: await linkViews(w, user, await linksOf(svc, p.ma, ref), clause) }) }
}

app.post('/api/quy-che/:ma/de-xuat', ctx.aiLimit, async (req) => {
  requireAdmin(req.user)
  const ref = req.body?.ref
  if (typeof ref !== 'string' || !ref || ref.length > 500) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const p = await policyOf(svc, req.params.ma)
  const w = await world(svc)
  const { clause, view } = await clauseLinks(svc, w, req.user, p, ref)
  const all = new Map()
  for (const m of await Promise.all((await w.managedBy(req.user)).map((key) => w.cands(key)))) for (const [id, c] of m) all.set(id, c)
  const candidates = [...all.values()]
  let nguon = 'ai'
  let proposals = await ai.propose(clause, candidates)
  if (proposals === null) { nguon = 'tu-khoa'; proposals = keywordProposals(clause, candidates) }
  const have = new Set((await linksOf(svc, p.ma, ref)).map(candId))
  for (const x of proposals) {
    const c = all.get(x.id)
    // A proposal never overwrites a link a person already settled.
    if (!c || have.has(x.id)) continue
    await save(svc, { ma: p.ma, ref, loai: c.loai, quy_trinh: c.quyTrinh, dich: c.dich, trang_thai: 'de-xuat', nguon, ly_do: x.lyDo,
      bam_dieu: clause.bam, bam_dich: c.bam, nguoi: req.user.username })
  }
  return view()
})

app.post('/api/quy-che/:ma/lien-ket', async (req) => {
  requireAdmin(req.user)
  const b = req.body ?? {}
  const str = (v) => typeof v === 'string' && v !== '' && v.length <= 500
  if (![b.ref, b.quyTrinh, b.dich].every(str) || !['luat', 'buoc'].includes(b.loai) || !['dong-y', 'tu-choi', 'de-xuat'].includes(b.trangThai)) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const p = await policyOf(svc, req.params.ma)
  const w = await world(svc)
  const old = (await linksOf(svc, p.ma, b.ref)).find((l) => l.loai === b.loai && l.quy_trinh === b.quyTrinh && l.dich === b.dich)
  // A link whose process is no longer deployed can still be rejected (by an administrator, as every write here); nothing new may point at it.
  const gone = !(await w.info(b.quyTrinh))
  if (gone && !(old && b.trangThai === 'tu-choi')) throw await noProcess()
  // No team owns a gone process any more: only whoever confirmed the link may dismiss it.
  if (gone && old.nguoi !== req.user.username) throw await otherTeam()
  if (!gone && !(await w.manages(req.user, b.quyTrinh))) throw await otherTeam()
  const { clause, view } = await clauseLinks(svc, w, req.user, p, b.ref)
  const cand = (await w.cands(b.quyTrinh)).get(`${b.loai}:${b.quyTrinh}:${b.dich}`)
  // A target that is gone can still be dismissed, but no new link may point at it.
  if (!cand && !(old && b.trangThai === 'tu-choi')) throw new HttpError(400, BAD)
  await save(svc, { ma: p.ma, ref: b.ref, loai: b.loai, quy_trinh: b.quyTrinh, dich: b.dich, trang_thai: b.trangThai, nguon: old?.nguon ?? 'nguoi',
    ly_do: old?.ly_do ?? null, bam_dieu: clause.bam, bam_dich: cand?.bam ?? old.bam_dich, nguoi: req.user.username })
  ctx.ekgSync?.touch?.()
  return view()
})
}
