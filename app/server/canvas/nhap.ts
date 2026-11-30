// SPDX-License-Identifier: Apache-2.0
// Drafts of a new process, built part by part with the in-app assistant's own repair (spec Part 2): /api/admin/canvas/nhap*.
// A draft is one row of api.ban_nhap_quy_trinh (sql/029), read and written with the service token; the owner check is here.
// Once all three parts are in, the draft is built and checked through the app's own canvas routes as the caller, so a refusal
// there is the same one the canvas gives.
import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import type { GwOptions } from '../infra/platform.ts'
import type { ProcessSpec, ProposalPart, ProposedWrite, RepairPartResult } from '../builder/types.ts'
import { requireAdmin, BODY_LIMIT } from '../builder/routes.ts'
import { loadCatalog } from '../builder/catalog.ts'
import { finishSpec, repairPart, sanitizePartial } from '../builder/proposal-repair.ts'
import { FIRST_STEP, PART_STEPS } from '../builder/proposal.ts'
import { limitOf } from './routes.ts'
import type {
  CanvasCheckResponse,
  CanvasFromSpecResponse,
  NhapDeleteResponse,
  NhapDetailResponse,
  NhapListResponse,
  NhapNote,
  NhapSaveResponse,
  NhapSummary,
} from './types.ts'

type NhapPartEntry = {
  notes: NhapNote[]
  aiCriteria?: string[]
  ghi?: ProposedWrite[]
  failed?: boolean
}
type NhapParts = Partial<Record<1 | 2 | 3, NhapPartEntry>>
type NhapRow = {
  id: string
  ten: string
  cap_nhat: string
  noi_dung: { spec: ProcessSpec; parts: NhapParts }
}
type NhapRoutesCtx = {
  gw: (token: string, path: string, opts?: GwOptions) => Promise<unknown>
  bffToken: () => Promise<string>
  deps?: Record<string, unknown>
  log?: FastifyBaseLogger
}

export const MAX_DRAFTS = 20
export const KEEP_DAYS = 30
const DAY = 86_400_000
const TABLE = '/data/ban_nhap_quy_trinh'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NOT_FOUND = 'Không tìm thấy bản nháp này'
const UNCHECKED = 'Chưa kiểm tra được bản nháp, hãy gửi lại phần 3 sau ít phút.'
const enc = encodeURIComponent
const isPlain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const notesOf = (parts: NhapParts): NhapNote[] => ([1, 2, 3] as const).flatMap((k) => parts[k]?.notes ?? [])
const summary = (spec: ProcessSpec): NhapSummary => ({
  fields: spec.fields.map(({ id, name, type }) => ({ id, name, type })),
  lookups: spec.lookups.map(({ view, name }) => ({ view, name })),
  rules: spec.rules.length,
  approvals: spec.approvals.map(({ name }) => ({ name })),
})

export function nhapRoutes(app: FastifyInstance, { gw, bffToken, deps = {}, log }: NhapRoutesCtx): void {
  const repair = (deps.repairPart as typeof repairPart | undefined) ?? repairPart
  const now = (deps.now as (() => number) | undefined) ?? Date.now
  const limit = { config: { rateLimit: limitOf(30) } }

  async function find(svc: string, id: string, owner: string): Promise<NhapRow> {
    const row = UUID.test(id) ? ((await gw(svc, `${TABLE}?id=eq.${id}&owner=eq.${enc(owner)}&select=*`)) as NhapRow[])[0] : undefined
    if (!row) throw new HttpError(404, NOT_FOUND)
    return row
  }

  // A failed prune is only logged: the draft is saved and the person gets their answer.
  async function prune(svc: string, owner: string): Promise<void> {
    try {
      const over = await gw(svc, `${TABLE}?owner=eq.${enc(owner)}&select=id&order=cap_nhat.desc&offset=${MAX_DRAFTS}`) as { id: string }[]
      if (over.length) await gw(svc, `${TABLE}?id=in.(${over.map((r) => r.id).join(',')})`, { method: 'DELETE' })
      await gw(svc, `${TABLE}?cap_nhat=lt.${new Date(now() - KEEP_DAYS * DAY).toISOString()}`, { method: 'DELETE' })
    } catch (err) {
      log?.warn({ err, detail: (err as { detail?: unknown }).detail }, 'nhap: old drafts not deleted')
    }
  }

  // The app's own route as the caller. A 400 with a message is a refusal to show; anything else is "could not check".
  async function through<T>(req: FastifyRequest, url: string, payload: Record<string, unknown>): Promise<{ body: T; findings?: undefined } | { body?: undefined; findings: { severity: 'error'; message: string }[] }> {
    const r = await app.inject({ method: 'POST', url, headers: { authorization: req.headers.authorization }, payload })
    if (r.statusCode === 200) return { body: r.json() as T }
    const message = r.statusCode === 400 ? (r.json() as { message?: unknown })?.message : null
    return { findings: [{ severity: 'error', message: typeof message === 'string' && message ? message : UNCHECKED }] }
  }

  async function build(req: FastifyRequest, spec: ProcessSpec, parts: NhapParts) {
    const made = await through<CanvasFromSpecResponse>(req, '/api/admin/canvas/from-spec', { spec, notes: notesOf(parts), aiCriteria: parts[3]?.aiCriteria, ghi: parts[3]?.ghi })
    if (!made.body) return { findings: made.findings }
    const checked = await through<CanvasCheckResponse>(req, '/api/admin/canvas/check', { graph: made.body.graph, baseVersion: null })
    if (!checked.body) return { findings: checked.findings }
    const { graph, findings, keyStatus } = checked.body
    const steps = graph.nodes.filter((n) => n.kind === 'approval' || n.kind === 'approvalTask').map(({ id, name }) => ({ id, name }))
    return { findings, keyStatus, steps }
  }

  app.post('/api/admin/canvas/nhap', { bodyLimit: BODY_LIMIT, ...limit }, async (req): Promise<NhapSaveResponse> => {
    requireAdmin(req.user)
    const { nhap, phan, noiDung } = isPlain(req.body) ? req.body : {}
    if (![1, 2, 3].includes(phan as number)) throw new HttpError(400, 'Phần không hợp lệ')
    const owner = req.user.username
    const svc = await bffToken()
    const draft = nhap == null ? null : await find(svc, nhap as string, owner)
    if ((phan as number) > 1 && !draft?.noi_dung.parts?.[(phan as number) - 1 as 1 | 2]) throw new HttpError(400, 'Hãy gửi phần trước đó trước')
    const catalog = await loadCatalog(gw, svc)
    const base = sanitizePartial(draft?.noi_dung.spec, phan as ProposalPart)
    let r: RepairPartResult | null
    // Later parts repair against the description part 1 stored; part 1 against its own.
    const description = phan === 1 ? (isPlain(noiDung) ? noiDung.description as string | undefined : undefined) : base.description
    try { r = repair(phan as ProposalPart, noiDung, { catalog, base, description }) } catch { r = null }
    const failedNote: NhapNote[] = [{ step: (FIRST_STEP as Record<number, number>)[phan as number], kind: 'fill', code: 'part_failed', params: { part: phan, steps: (PART_STEPS as Record<number, unknown>)[phan as number] } }]
    if (!r && !draft) return { nhap: null, ten: '', phan, kept: summary(finishSpec({})), notes: failedNote, failed: true, complete: false } as NhapSaveResponse

    const spec: ProcessSpec = r ? r.spec : finishSpec(base)
    const parts: NhapParts = { ...draft?.noi_dung.parts }
    for (const k of [1, 2, 3] as const) if (k > (phan as number)) delete parts[k]
    parts[phan as 1 | 2 | 3] = r ? { notes: r.notes, aiCriteria: r.aiCriteria, ghi: r.ghi } : { failed: true, notes: failedNote }
    const row = { ten: spec.name, noi_dung: { spec, parts }, cap_nhat: new Date(now()).toISOString() }
    let id = nhap as string
    if (draft) await gw(svc, `${TABLE}?id=eq.${nhap}&owner=eq.${enc(owner)}`, { method: 'PATCH', body: row })
    else id = ((await gw(svc, TABLE, { method: 'POST', body: { owner, tao_luc: row.cap_nhat, ...row } })) as { id: string }[])[0].id
    await prune(svc, owner)

    const complete = Boolean(parts[1] && parts[2] && parts[3])
    return { nhap: id, ten: spec.name, phan, kept: summary(spec), notes: parts[phan as 1 | 2 | 3]!.notes, failed: !r, complete, ...(complete && await build(req, spec, parts)) } as NhapSaveResponse
  })

  app.get('/api/admin/canvas/nhap', limit, async (req): Promise<NhapListResponse> => {
    requireAdmin(req.user)
    const rows = await gw(await bffToken(), `${TABLE}?owner=eq.${enc(req.user.username)}&select=id,ten,cap_nhat&order=cap_nhat.desc`) as { id: string; ten: string; cap_nhat: string }[]
    return { items: rows.map((r) => ({ id: r.id, ten: r.ten, capNhat: r.cap_nhat })) }
  })

  app.get('/api/admin/canvas/nhap/:id', limit, async (req): Promise<NhapDetailResponse> => {
    requireAdmin(req.user)
    const { spec, parts } = (await find(await bffToken(), (req.params as { id: string }).id, req.user.username)).noi_dung
    return { spec, notes: notesOf(parts), aiCriteria: parts[3]?.aiCriteria ?? [], ghi: parts[3]?.ghi ?? [] }
  })

  app.delete('/api/admin/canvas/nhap/:id', limit, async (req): Promise<NhapDeleteResponse> => {
    requireAdmin(req.user)
    const svc = await bffToken()
    await find(svc, (req.params as { id: string }).id, req.user.username)
    await gw(svc, `${TABLE}?id=eq.${(req.params as { id: string }).id}&owner=eq.${enc(req.user.username)}`, { method: 'DELETE' })
    return { ok: true }
  })
}
