// SPDX-License-Identifier: Apache-2.0
// What became of the papers of a request after it ended: revoked, issued again. The sender is told both, or they hand out a paper that no longer counts.
import { t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import { showDay, today } from '../workflow/day.ts'
import type { gw as platformGw } from '../infra/platform.ts'

export type Paper = { id: string; issuedAt: string; replaces: string | null; note: string; revoked: { at: string; reason: string } | null }
// About the newest paper: revoked, or issued again in place of a revoked one. null: the first one stands.
export type PaperNews = { revoked: boolean; at: string; reason: string } | null
const enc = encodeURIComponent
// Requests per read: 100 ids keep the address near 4 KB.
const ID_CHUNK = 100

// The papers of each request, oldest first.
export async function papersOf(gw: typeof platformGw, svc: string, pids: string[]): Promise<Map<string, Paper[]>> {
  const some = Array.from({ length: Math.ceil(pids.length / ID_CHUNK) }, (_, i) => pids.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK))
  return new Map((await Promise.all(some.map((ids) => papersOfSome(gw, svc, ids)))).flatMap((m) => [...m]))
}

async function papersOfSome(gw: typeof platformGw, svc: string, pids: string[]): Promise<Map<string, Paper[]>> {
  const out = new Map<string, Paper[]>()
  const rows = await gw<{ id: string; process_instance_id: string; issued_at: string; replaces: string | null }[]>(svc,
    `/data/documents?process_instance_id=in.(${pids.map(enc).join(',')})&select=id,process_instance_id,issued_at,replaces&order=issued_at`)
  if (!rows.length) return out
  const events = await gw<{ document_id: string; kind: string; reason: string | null; at: string }[]>(svc,
    `/data/document_events?document_id=in.(${rows.map((r) => enc(r.id)).join(',')})&select=document_id,kind,reason,at&order=seq`)
  for (const r of rows) {
    const of = (kind: string) => events.find((e) => e.document_id === r.id && e.kind === kind), revoked = of('thu-hoi')
    out.set(r.process_instance_id, [...out.get(r.process_instance_id) ?? [], { id: r.id, issuedAt: r.issued_at, replaces: r.replaces ?? null,
      note: r.replaces ? of('cap')?.reason ?? '' : '', revoked: revoked ? { at: revoked.at, reason: revoked.reason ?? '' } : null }])
  }
  return out
}

export function paperNews(papers: Paper[] = []): PaperNews {
  const newest = papers.at(-1)
  if (!newest) return null
  if (newest.revoked) return { revoked: true, ...newest.revoked }
  return newest.replaces ? { revoked: false, at: newest.issuedAt, reason: papers.find((p) => p.id === newest.replaces)?.revoked?.reason ?? '' } : null
}

// "<kind>: <note>" of the ledger, read inside a sentence that has a colon of its own.
const said = (reason: string): string => reason.replace(/^([^:]{1,40}): /, '$1. ')
const ended = (text: string): string => (/[.!?…]$/.test(text) ? text : text + '.')
export function paperNote(news: NonNullable<PaperNews>, terms: Partial<Terms>): string {
  const day = showDay(today(Date.parse(news.at))), why = news.reason ? ` Lý do thu hồi: ${ended(said(news.reason))}` : ''
  return news.revoked ? `${T(terms, 'vanBan')} đã bị thu hồi ngày ${day} và không còn giá trị.${why} Nếu vẫn cần, hãy gửi lại ${t(terms, 'deNghi')} hoặc hỏi ${t(terms, 'donVi')} đã cấp.`
    : `${T(terms, 'vanBan')} đã được cấp lại ngày ${day}, thay cho bản đã thu hồi.${why} Hãy dùng bản mới, bản cũ không còn giá trị.`
}

// reasons: only for whoever the ledger shows them to, the holder and the group that issued the paper (api.document_list).
export const paperEvents = (papers: Paper[], terms: Partial<Terms>, reasons = true): { at: string; text: string }[] => papers.flatMap((p) => [
  ...(p.replaces ? [{ at: p.issuedAt, text: `Đã cấp lại ${t(terms, 'vanBan')}${reasons && p.note ? `: ${p.note}` : ''}` }] : []),
  ...(p.revoked ? [{ at: p.revoked.at, text: `Đã thu hồi ${t(terms, 'vanBan')}${reasons && p.revoked.reason ? `: ${said(p.revoked.reason)}` : ''}` }] : []),
])
