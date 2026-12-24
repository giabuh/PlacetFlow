// SPDX-License-Identifier: Apache-2.0
// IT/OT convergence: a reading past its threshold starts the rule's business request (api.ot_nguong) through the same path as
// POST /api/requests, as the rule's requester, with the recent readings attached as a file. One open incident per device and
// metric (api.ot_mo_su_co) de-duplicates it; the incident closes once its request has ended, so the next breach opens another.
import { createHash, randomUUID } from 'node:crypto'
import type { FastifyBaseLogger } from 'fastify'
import type { Ctx } from '../index.ts'
import { startableNow } from '../studio/generic-active.ts'

export type Vuot = {
  thietBi: string
  tenThietBi: string
  chiSo: string
  tenChiSo: string
  giaTri: number
  donVi: string
  luc: string
  toiThieu: number | null
  toiDa: number | null
  quyTrinh: string | null
  nguoiDeNghi: string | null
  mau: Record<string, unknown>
}

type Claim = { moi: boolean; id: number; pid?: string | null; kiemLuc?: string }
type StartFn = (svc: string, username: string, processId: string, values: unknown, log: FastifyBaseLogger, sent?: { requestId: string; sameById: boolean }) => Promise<{ process_instance_id: string; title?: string | null }>

const enc = encodeURIComponent
// An open request is asked about at most once a minute; a rule that failed waits 5 minutes before it tries again.
const CHECK_MS = 60_000
// One request per incident: the same id on every try, so a start whose answer was lost is found instead of repeated.
const requestIdOf = (incident: number): string => createHash('sha256').update(`ot_su_co:${incident}`).digest('hex').slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
const UNCONFIRMED = new Set(['start-uncertain', 'start-pending'])
const RETRY_MS = 5 * 60_000
const EVIDENCE = 20

const so = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',')
const vnTime = (iso: string): string => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })

export function nguong({ toiThieu, toiDa, donVi }: Pick<Vuot, 'toiThieu' | 'toiDa' | 'donVi'>): string {
  const u = donVi ? ` ${donVi}` : ''
  if (toiThieu != null && toiDa != null) return `${so(toiThieu)}–${so(toiDa)}${u}`
  return toiDa != null ? `≤ ${so(toiDa)}${u}` : `≥ ${so(toiThieu!)}${u}`
}

// The rule's start form with {name} in its string values replaced; a field that is only "{bangChung}" is left out without a file.
export function fillForm(mau: Record<string, unknown>, vars: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(mau ?? {})) {
    if (typeof v !== 'string') { out[k] = v; continue }
    const s = v.replace(/\{(\w+)\}/g, (m, name: string) => (Object.hasOwn(vars, name) ? vars[name] : m))
    if (s !== '') out[k] = k === 'title' ? s.slice(0, 200) : s
  }
  return out
}

export function createSuCo({ gw, bffToken, putFile, start, log, now = Date.now }: Pick<Ctx, 'gw' | 'bffToken' | 'putFile'> & { start: StartFn; log: FastifyBaseLogger; now?: () => number }) {
  const failedAt = new Map<string, number>()
  const patch = async (svc: string, id: number, body: Record<string, unknown>): Promise<void> => {
    await gw(svc, `/data/ot_su_co?id=eq.${id}`, { method: 'PATCH', body })
  }

  async function open(svc: string, b: Vuot, id: number): Promise<void> {
    let started: { process_instance_id: string; title?: string | null }
    let evidence: Array<{ luc: string; gia_tri: number; don_vi_do: string }>
    try {
      evidence = await gw(svc, `/data/ot_chi_so?thiet_bi=eq.${enc(b.thietBi)}&chi_so=eq.${enc(b.chiSo)}&select=luc,gia_tri,don_vi_do&order=luc.desc&limit=${EVIDENCE}`)
      const defs = await gw<{ data?: Array<{ id: string; key: string }> }>(svc, `/workflow/repository/process-definitions?key=${enc(b.quyTrinh!)}&latest=true`)
      const [def] = await startableNow(gw, svc, defs?.data ?? [], log)
      if (!def) throw new Error(`quy trình ${b.quyTrinh} chưa được đưa vào sử dụng hoặc đã ngừng nhận hồ sơ mới`)
      const vars: Record<string, string> = { thietBi: b.tenThietBi, chiSo: (b.tenChiSo || b.chiSo).toLowerCase(), giaTri: `${so(b.giaTri)}${b.donVi ? ` ${b.donVi}` : ''}`,
        nguong: nguong(b), bangChung: '',
        moTa: `${b.tenChiSo || b.chiSo} của ${b.tenThietBi} đo được ${so(b.giaTri)}${b.donVi ? ` ${b.donVi}` : ''} lúc ${vnTime(b.luc)}, ngoài ngưỡng ${nguong(b)}. Đề nghị do cảm biến tự tạo; ${evidence.length} số liệu gần nhất đính kèm.` }
      if (JSON.stringify(b.mau ?? {}).includes('{bangChung}')) {
        // Owned by the requester, so they and the request's reviewers can open it like a file they uploaded.
        const key = `${randomUUID()}/bang-chung-${b.thietBi}-${b.chiSo}.txt`
        const text = ['Lúc,Giá trị,Đơn vị', ...evidence.map((r) => `${vnTime(r.luc)},${r.gia_tri},${r.don_vi_do}`)].join('\n') + '\n'
        await putFile(key, text, 'text/plain', b.nguoiDeNghi!)
        vars.bangChung = key
      }
      started = await start(svc, b.nguoiDeNghi!, def.id, fillForm(b.mau, vars), log, { requestId: requestIdOf(id), sameById: true })
    } catch (err) {
      failedAt.set(`${b.thietBi}:${b.chiSo}`, now())
      log.warn({ err, detail: (err as { detail?: unknown }).detail, thietBi: b.thietBi, chiSo: b.chiSo }, 'ot: breach request not started')
      // It may exist. The incident stays open, and api.ot_mo_su_co hands the same one to the next breach after the wait.
      if (UNCONFIRMED.has((err as { code?: string }).code ?? '')) return
      await patch(svc, id, { mo: false, dong_luc: new Date(now()).toISOString(), loi: String((err as Error).message ?? err).slice(0, 300) })
        .catch((e) => log.error({ err: e }, 'ot: incident not closed'))
      return
    }
    // The request exists now: a failure here must not close the incident, or the next breach would start a second one.
    await patch(svc, id, { pid: started.process_instance_id, tieu_de: started.title ?? null, bang_chung: evidence })
      .catch((err) => log.error({ err, pid: started.process_instance_id }, 'ot: incident not linked to its request'))
  }

  async function handle(b: Vuot): Promise<void> {
    if (!b.quyTrinh || !b.nguoiDeNghi) return
    if (now() - (failedAt.get(`${b.thietBi}:${b.chiSo}`) ?? -Infinity) < RETRY_MS) return
    const svc = await bffToken()
    const claim = (): Promise<Claim> => gw<Claim>(svc, '/data/rpc/ot_mo_su_co', { method: 'POST', body: { p: { thietBi: b.thietBi, chiSo: b.chiSo } } })
    let c = await claim()
    if (!c.moi) {
      // Being started by another call, or its request was asked about less than a minute ago.
      if (!c.pid || now() - Date.parse(c.kiemLuc ?? '') < CHECK_MS) return
      await patch(svc, c.id, { kiem_luc: new Date(now()).toISOString() })
      const ended = await gw<{ endTime?: string | null }>(svc, `/workflow/history/historic-process-instances/${enc(c.pid)}`)
        .then((h) => Boolean(h?.endTime), (err: { status?: number }) => { if (err?.status === 404) return true; throw err })
      if (!ended) return
      await patch(svc, c.id, { mo: false, dong_luc: new Date(now()).toISOString() })
      c = await claim()
      if (!c.moi) return
    }
    await open(svc, b, c.id)
  }

  // One breach at a time, so a batch never starts two requests for one metric; a failure never fails the ingest.
  return {
    async handle(list: Vuot[]): Promise<void> {
      for (const b of list) await handle(b).catch((err) => log.error({ err, detail: (err as { detail?: unknown }).detail }, 'ot: breach not handled'))
    },
  }
}
