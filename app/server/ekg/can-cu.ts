// SPDX-License-Identifier: Apache-2.0
// The regulation clauses a process enforces, as sealed with each decision (spec "Tờ căn cứ", D1).
import { candidatesOf, linkState } from './quy-che.ts'
import { processOf } from './sources.ts'
import { dmnXml } from './dmn-cache.ts'
import { keyOf } from '../workflow/system.ts'
import type { CanCuCandidate, CanCuClause, CanCuClauseRow, CanCuLinkRow, CanCuLinkState, CanCuPolicyRow, GwClient, LogLike } from './types.ts'

const enc = encodeURIComponent
const MAX_CLAUSES = 30
const MAX_TEXT = 2000
const cut = (s: string): string => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s)
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

// Pure: links + policies + clauses + candidates → the clauses of the latest version of each policy that still have a target.
export function canCuOf({ links, policies, clauses, candidates, taskKey }: {
  links: CanCuLinkRow[]
  policies: CanCuPolicyRow[]
  clauses: CanCuClauseRow[]
  candidates: Map<string, CanCuCandidate> | null
  taskKey?: string | null
}): CanCuClause[] {
  const latest = new Map<string, CanCuPolicyRow>()
  for (const p of policies) if (!latest.has(p.ma) || p.phien_ban > latest.get(p.ma)!.phien_ban) latest.set(p.ma, p)
  const out: CanCuClause[] = []
  for (const p of [...latest.values()].sort((a, b) => byText(a.ma, b.ma))) {
    const mine = clauses.filter((c) => c.ma === p.ma && c.phien_ban === p.phien_ban).sort((a, b) => a.thu_tu - b.thu_tu)
    for (const c of mine) {
      const mucTieu = links.filter((l) => l.ma === p.ma && l.ref === c.ref).flatMap((l) => {
        const cand = candidates?.get(`${l.loai}:${l.quy_trinh}:${l.dich}`)
        const state: CanCuLinkState | null = candidates ? linkState(l, c, cand) : null
        return state === 'mat' ? [] : [{ loai: l.loai, dich: l.dich, nhan: cand?.label ?? l.dich, buocNay: l.loai === 'buoc' && l.dich === taskKey, tinhTrang: state }]
      }).sort((a, b) => byText(a.loai, b.loai) || byText(a.dich, b.dich))
      if (mucTieu.length) out.push({ ma: p.ma, ten: p.ten, phienBan: p.phien_ban, ref: c.ref, tieuDe: c.tieu_de, noiDung: cut(String(c.noi_dung ?? '')), bam: c.bam, mucTieu })
    }
  }
  return out.slice(0, MAX_CLAUSES)
}

// Reads one task's clauses with the service token. A failed data read throws; unreadable candidates only blank the labels.
export function createCanCu({ gw, rawXml, log }: {
  gw: GwClient
  rawXml: (svc: string, definitionId: string) => Promise<string>
  log?: LogLike
}): (svc: string, task: { processDefinitionId: string; taskDefinitionKey: string }) => Promise<CanCuClause[]> {
  return async (svc, task) => {
    const key = keyOf(task.processDefinitionId) ?? ''
    const links = await gw(svc, `/data/quy_che_lien_ket?select=ma,ref,loai,quy_trinh,dich,trang_thai,bam_dieu,bam_dich&quy_trinh=eq.${enc(key)}&trang_thai=eq.dong-y`) as CanCuLinkRow[]
    if (!links.length) return []
    const mas = [...new Set(links.map((l) => l.ma))].map((m) => `"${m}"`).join(',')
    const policies = await gw(svc, `/data/quy_che?select=ma,ten,phien_ban&ma=in.(${enc(mas)})`) as CanCuPolicyRow[]
    const clauses = (await Promise.all(policies.map((p) =>
      gw(svc, `/data/quy_che_dieu?select=ma,phien_ban,ref,thu_tu,tieu_de,noi_dung,bam&ma=eq.${enc(p.ma)}&phien_ban=eq.${p.phien_ban}&order=thu_tu`) as Promise<CanCuClauseRow[]>))).flat()
    let candidates: Map<string, CanCuCandidate> | null = null
    try {
      const p = processOf({ id: task.processDefinitionId, key } as Parameters<typeof processOf>[0], await rawXml(svc, task.processDefinitionId))
      const dmns = (await Promise.all(p.rules.map((k: string) => dmnXml(gw, svc, k)))).filter(Boolean as unknown as (x: string | null) => x is string).map((xml) => ({ xml }))
      candidates = new Map(candidatesOf([{ key, name: p.name, steps: p.steps, dmns }]).map((c: CanCuCandidate) => [c.id!, c]))
    } catch (err) {
      log?.warn?.({ err, key }, 'can cu: candidates unreadable, clause targets keep their ids')
    }
    return canCuOf({ links, policies, clauses, candidates, taskKey: task.taskDefinitionKey })
  }
}
