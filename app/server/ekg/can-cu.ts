// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The regulation clauses a process enforces, as sealed with each decision (spec "Tờ căn cứ", D1).
import { candidatesOf, linkState } from './quy-che.ts'
import { processOf } from './sources.ts'
import { dmnXml } from './dmn-cache.ts'
import { keyOf } from '../workflow/system.ts'

const enc = encodeURIComponent
const MAX_CLAUSES = 30
const MAX_TEXT = 2000
const cut = (s) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// Pure: links + policies + clauses + candidates → the clauses of the latest version of each policy that still have a target.
export function canCuOf({ links, policies, clauses, candidates, taskKey }) {
  const latest = new Map()
  for (const p of policies) if (!latest.has(p.ma) || p.phien_ban > latest.get(p.ma).phien_ban) latest.set(p.ma, p)
  const out = []
  for (const p of [...latest.values()].sort((a, b) => byText(a.ma, b.ma))) {
    const mine = clauses.filter((c) => c.ma === p.ma && c.phien_ban === p.phien_ban).sort((a, b) => a.thu_tu - b.thu_tu)
    for (const c of mine) {
      const mucTieu = links.filter((l) => l.ma === p.ma && l.ref === c.ref).flatMap((l) => {
        const cand = candidates?.get(`${l.loai}:${l.quy_trinh}:${l.dich}`)
        const state = candidates ? linkState(l, c, cand) : null
        return state === 'mat' ? [] : [{ loai: l.loai, dich: l.dich, nhan: cand?.label ?? l.dich, buocNay: l.loai === 'buoc' && l.dich === taskKey, tinhTrang: state }]
      }).sort((a, b) => byText(a.loai, b.loai) || byText(a.dich, b.dich))
      if (mucTieu.length) out.push({ ma: p.ma, ten: p.ten, phienBan: p.phien_ban, ref: c.ref, tieuDe: c.tieu_de, noiDung: cut(String(c.noi_dung ?? '')), bam: c.bam, mucTieu })
    }
  }
  return out.slice(0, MAX_CLAUSES)
}

// Reads one task's clauses with the service token. A failed data read throws; unreadable candidates only blank the labels.
export function createCanCu({ gw, rawXml, log }) {
  return async (svc, task) => {
    const key = keyOf(task.processDefinitionId) ?? ''
    const links = await gw(svc, `/data/quy_che_lien_ket?select=ma,ref,loai,quy_trinh,dich,trang_thai,bam_dieu,bam_dich&quy_trinh=eq.${enc(key)}&trang_thai=eq.dong-y`)
    if (!links.length) return []
    const mas = [...new Set(links.map((l) => l.ma))].map((m) => `"${m}"`).join(',')
    const policies = await gw(svc, `/data/quy_che?select=ma,ten,phien_ban&ma=in.(${enc(mas)})`)
    const clauses = (await Promise.all(policies.map((p) =>
      gw(svc, `/data/quy_che_dieu?select=ma,phien_ban,ref,thu_tu,tieu_de,noi_dung,bam&ma=eq.${enc(p.ma)}&phien_ban=eq.${p.phien_ban}&order=thu_tu`)))).flat()
    let candidates = null
    try {
      const p = processOf({ id: task.processDefinitionId, key }, await rawXml(svc, task.processDefinitionId))
      const dmns = (await Promise.all(p.rules.map((k) => dmnXml(gw, svc, k)))).filter(Boolean).map((xml) => ({ xml }))
      candidates = new Map(candidatesOf([{ key, name: p.name, steps: p.steps, dmns }]).map((c) => [c.id, c]))
    } catch (err) {
      log?.warn?.({ err, key }, 'can cu: candidates unreadable, clause targets keep their ids')
    }
    return canCuOf({ links, policies, clauses, candidates, taskKey: task.taskDefinitionKey })
  }
}
