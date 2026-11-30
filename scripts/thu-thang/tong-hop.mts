#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Turns the JSONL logs of chay-ngay.mts into Markdown: per day and for the month.
// Usage: node tong-hop.mts --out <dir> [--ngay N]   -> <dir>/tong-hop-ngay-N.md  (without --ngay: every day, plus tong-hop-thang.md)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { flags } from './lib.mts'

export type LogEntry = {
  at?: string
  user: string
  action: string
  method: string
  path: string
  status: number
  ms: number
  error: string | null
  process?: string | null
  main?: boolean
  passkey?: boolean
}

// Nearest-rank percentile of a list of numbers.
export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]
}
// "/tasks/8f2c…/x" -> "/tasks/:id": ids (uuid, numbers, long hex) collapse so latency groups per route.
export const pathGroup = (path: string | null | undefined): string => String(path ?? '').split('/').map((s) => (/^[0-9a-f-]{8,}$/i.test(s) || /^\d+$/.test(s) || /%2F/i.test(s) ? ':id' : s)).join('/')

const count = <T, K>(list: T[], key: (e: T) => K): Map<K, number> => list.reduce((m, e) => m.set(key(e), (m.get(key(e)) ?? 0) + 1), new Map<K, number>())
const table = (head: string[], rows: (string | number | null | undefined)[][]): string => rows.length ? [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n') : '(không có)'
const isSkip = (e: LogEntry): boolean => String(e.error ?? '').startsWith('bỏ qua')

// entries: parsed log lines -> Markdown
export function summarize(entries: LogEntry[], title: string): string {
  const calls = entries.filter((e) => e.method)
  const mains = entries.filter((e) => e.main)
  const failed = entries.filter((e) => !isSkip(e) && (e.error || e.status >= 400 || (e.status === 0 && e.method)))
  const skipped = entries.filter(isSkip)
  const lines = [`# ${title}`, '']
  lines.push(`Lời gọi API: ${calls.length}; việc chính: ${mains.length} (lỗi ${mains.filter((e) => !isSkip(e) && (e.error || e.status >= 400)).length}, bỏ qua ${skipped.length}).`, '')
  lines.push('## Việc theo loại và quy trình', '', table(['loại', 'quy trình', 'số lượng', 'lỗi'],
    [...count(mains, (e) => `${e.action}\t${e.process ?? '-'}`)].sort().map(([k, n]) => {
      const [a, p] = k.split('\t')
      return [a, p, n, mains.filter((e) => e.action === a && (e.process ?? '-') === p && !isSkip(e) && (e.error || e.status >= 400)).length]
    })), '')
  lines.push('## Mã trạng thái', '', table(['status', 'số lượng'], [...count(calls, (e) => e.status)].sort((a, b) => a[0] - b[0])), '')
  const five = calls.filter((e) => e.status >= 500)
  lines.push('## Lỗi 5xx', '', table(['đường dẫn', 'số lượng'], [...count(five, (e) => `${e.method} ${pathGroup(e.path)}`)].sort((a, b) => b[1] - a[1])), '')
  const groups = new Map<string, number[]>()
  for (const e of calls) { const k = `${e.method} ${pathGroup(e.path)}`; groups.set(k, [...(groups.get(k) ?? []), e.ms]) }
  lines.push('## Độ trễ (ms) theo nhóm đường dẫn', '', table(['nhóm', 'số lượng', 'p50', 'p95'],
    [...groups].sort().map(([k, ms]) => [k, ms.length, percentile(ms, 50), percentile(ms, 95)])), '')
  lines.push('## Việc lỗi', '', table(['người', 'việc', 'đường dẫn', 'status', 'lỗi'],
    failed.slice(0, 200).map((e) => [e.user, e.action, `${e.method} ${pathGroup(e.path)}`, e.status, String(e.error ?? '').replace(/\|/g, '/').slice(0, 160)])), '')
  if (failed.length > 200) lines.push(`(còn ${failed.length - 200} việc lỗi nữa trong nhật ký)`, '')
  lines.push('## Việc bị bỏ qua', '', table(['lý do', 'số lượng'], [...count(skipped, (e) => e.error)].sort((a, b) => b[1] - a[1])), '')
  return lines.join('\n')
}

export const readLog = (file: string): LogEntry[] => readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as LogEntry)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = flags(process.argv.slice(2))
  if (typeof f.out !== 'string') { console.error('Dùng: node tong-hop.mts --out <thư mục> [--ngay N]'); process.exit(1) }
  const days = (readdirSync(f.out).map((n) => n.match(/^ngay-(\d+)\.jsonl$/)?.[1]).filter(Boolean) as string[]).map(Number).sort((a, b) => a - b)
  const wanted = f.ngay ? [Number(f.ngay)] : days
  const all: LogEntry[] = []
  for (const d of wanted) {
    if (!days.includes(d)) { console.error(`Không có nhật ký ngày ${d}`); process.exit(1) }
    const entries = readLog(join(f.out, `ngay-${d}.jsonl`))
    all.push(...entries)
    writeFileSync(join(f.out, `tong-hop-ngay-${d}.md`), summarize(entries, `Tổng hợp ngày ${d}`))
    console.log(`tong-hop-ngay-${d}.md`)
  }
  if (!f.ngay) {
    writeFileSync(join(f.out, 'tong-hop-thang.md'), summarize(all, `Tổng hợp tháng (${wanted.length} ngày)`))
    console.log('tong-hop-thang.md')
  }
}
