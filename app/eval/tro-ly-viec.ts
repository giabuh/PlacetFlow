// SPDX-License-Identifier: Apache-2.0
// The assistant's routing evaluation: a reviewer's sentence on a page → which prepared action (or Hỏi đáp), and its slots, as
// tro-ly/lam-giup.ts reads it: code first (dan-duong.ts), then the configured model when code cannot tell (phan-loai.ts). No data
// is read and nothing is prepared: only the choice is scored. JSON on stdout. Usage: scripts/eval-tro-ly-viec.sh, or
// `node eval/tro-ly-viec.ts <cases.json> [--no-model]` (--no-model: code alone, an unclear sentence stays 'khong-ro').
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { nhanViec } from '../server/tro-ly/dan-duong.ts'
import { phanLoai } from '../server/tro-ly/phan-loai.ts'
import type { LlmChatFn, NhanViecResult, PageRef, SimpleLog } from '../server/tro-ly/types.ts'
import { chat } from '../server/ai/agent.ts'
import { claudeChat, effortOf, fallbackOf, modelOf, providerOf } from '../server/ai/llm.ts'

export type TroLyViecCase = {
  id: string
  cau: string
  trang: string
  viec: string
  slots?: Record<string, unknown>
}

export type TroLyViecRow = {
  id: string
  cau: string
  trang: string
  mong: string
  viec: string
  viecDung: boolean
  aiNgoai?: boolean
  slotDung: boolean | null
  slots?: Record<string, unknown>
}

const here = (name: string): URL => new URL(`./${name}`, import.meta.url)
const FROZEN_FILES = ['../server/tro-ly/dan-duong.ts', '../server/tro-ly/phan-loai.ts', '../server/tro-ly/so-tien.ts', '../server/ai/agent.ts',
  '../server/ai/llm.ts', './tro-ly-viec.ts', './tro-ly-viec-cases.json', './tro-ly-viec-holdout.json']
const KNOWN = ['tro-ly-viec-cases.json', 'tro-ly-viec-holdout.json']
const TRANG: Record<string, PageRef> = { 'hop-viec': { loai: 'hop-viec' }, 'ho-so': { loai: 'ho-so', id: '00000000-0000-0000-0000-000000000000' }, 'tong-quan': { loai: 'tong-quan', ky: 30 } }
export const sourceSha256 = (): string => FROZEN_FILES.reduce((h, f) => h.update(`${f}\0`).update(readFileSync(here(f))).update('\0'), createHash('sha256')).digest('hex')

// One case: the action exactly, and every slot the case names equal (only when the action is right).
export function scoreRow(c: TroLyViecCase, got: NhanViecResult & Record<string, unknown>): TroLyViecRow {
  const viecDung = got.viec === c.viec
  const slots = c.slots ? Object.keys(c.slots) : []
  return { id: c.id, cau: c.cau, trang: c.trang, mong: c.viec, viec: got.viec, viecDung, ...(got.aiNgoai && { aiNgoai: true }),
    slotDung: slots.length ? viecDung && slots.every((k) => isDeepStrictEqual(got[k], c.slots![k])) : null,
    ...(slots.length && { slots: Object.fromEntries(slots.map((k) => [k, got[k] ?? null])) }) }
}

export function summarize(rows: TroLyViecRow[]): { cases: number; viecDung: number; slotCases: number; slotDung: number } {
  const withSlots = rows.filter((r) => r.slotDung !== null)
  return { cases: rows.length, viecDung: rows.filter((r) => r.viecDung).length, slotCases: withSlots.length, slotDung: withSlots.filter((r) => r.slotDung).length }
}

export async function runCases(cases: TroLyViecCase[], { model = null, claude = null, log }: { model?: LlmChatFn | null; claude?: LlmChatFn | null; log?: SimpleLog } = {}): Promise<TroLyViecRow[]> {
  const rows: TroLyViecRow[] = []
  for (const c of cases) {
    const trang = TRANG[c.trang]
    let got = nhanViec(c.cau, trang)
    if (got.viec === 'khong-ro' && model) got = await phanLoai({ text: c.cau, trang, chat: model, claude, log })
    rows.push(scoreRow(c, got as NhanViecResult & Record<string, unknown>))
  }
  return rows
}

async function main(argv: string[]): Promise<void> {
  const file = argv.find((a) => !a.startsWith('--'))
  if (!KNOWN.includes(file!)) throw new Error(`unknown cases file: ${file}`)
  if (file === 'tro-ly-viec-holdout.json' && process.env.TROLYVIEC_HOLDOUT !== 'once') throw new Error('the holdout runs once: TROLYVIEC_HOLDOUT=once')
  const noModel = argv.includes('--no-model')
  const llm = noModel ? { provider: null, model: null, effort: null } : { provider: providerOf(), model: modelOf(), effort: effortOf() }
  const rows = await runCases(JSON.parse(readFileSync(here(file!), 'utf8')) as TroLyViecCase[], {
    model: noModel ? null : chat, claude: !noModel && fallbackOf() === 'anthropic' ? claudeChat : null, log: { warn: (o: unknown, m?: string) => process.stderr.write(`${m}\n`) } })
  const summary = { file, date: new Date().toISOString().slice(0, 10), noModel, ...llm, sourceSha256: sourceSha256(), ...summarize(rows) }
  process.stdout.write(`${JSON.stringify({ summary, results: rows }, null, 2)}\n`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => { process.stderr.write(`${(err as Error).message}\n`); process.exit(1) })
}
