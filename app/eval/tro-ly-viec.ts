// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The assistant's routing evaluation: a reviewer's sentence on a page → which prepared action (or Hỏi đáp), and its slots, as
// tro-ly/lam-giup.ts reads it: code first (dan-duong.js), then the configured model when code cannot tell (phan-loai.js). No data
// is read and nothing is prepared: only the choice is scored. JSON on stdout. Usage: scripts/eval-tro-ly-viec.sh, or
// `node eval/tro-ly-viec.ts <cases.json> [--no-model]` (--no-model: code alone, an unclear sentence stays 'khong-ro').
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { nhanViec } from '../server/tro-ly/dan-duong.ts'
import { phanLoai } from '../server/tro-ly/phan-loai.ts'
import { chat } from '../server/ai/agent.ts'
import { claudeChat, effortOf, fallbackOf, modelOf, providerOf } from '../server/ai/llm.ts'

const here = (name) => new URL(`./${name}`, import.meta.url)
const FROZEN_FILES = ['../server/tro-ly/dan-duong.ts', '../server/tro-ly/phan-loai.ts', '../server/tro-ly/so-tien.ts', '../server/ai/agent.ts',
  '../server/ai/llm.ts', './tro-ly-viec.ts', './tro-ly-viec-cases.json', './tro-ly-viec-holdout.json']
const KNOWN = ['tro-ly-viec-cases.json', 'tro-ly-viec-holdout.json']
const TRANG = { 'hop-viec': { loai: 'hop-viec' }, 'ho-so': { loai: 'ho-so', id: '00000000-0000-0000-0000-000000000000' }, 'tong-quan': { loai: 'tong-quan', ky: 30 } }
export const sourceSha256 = () => FROZEN_FILES.reduce((h, f) => h.update(`${f}\0`).update(readFileSync(here(f))).update('\0'), createHash('sha256')).digest('hex')

// One case: the action exactly, and every slot the case names equal (only when the action is right).
export function scoreRow(c, got) {
  const viecDung = got.viec === c.viec
  const slots = c.slots ? Object.keys(c.slots) : []
  return { id: c.id, cau: c.cau, trang: c.trang, mong: c.viec, viec: got.viec, viecDung, ...(got.aiNgoai && { aiNgoai: true }),
    slotDung: slots.length ? viecDung && slots.every((k) => isDeepStrictEqual(got[k], c.slots[k])) : null,
    ...(slots.length && { slots: Object.fromEntries(slots.map((k) => [k, got[k] ?? null])) }) }
}

export function summarize(rows) {
  const withSlots = rows.filter((r) => r.slotDung !== null)
  return { cases: rows.length, viecDung: rows.filter((r) => r.viecDung).length, slotCases: withSlots.length, slotDung: withSlots.filter((r) => r.slotDung).length }
}

export async function runCases(cases, { model = null, claude = null, log } = {}) {
  const rows = []
  for (const c of cases) {
    const trang = TRANG[c.trang]
    let got = nhanViec(c.cau, trang)
    if (got.viec === 'khong-ro' && model) got = await phanLoai({ text: c.cau, trang, chat: model, claude, log })
    rows.push(scoreRow(c, got))
  }
  return rows
}

async function main(argv) {
  const file = argv.find((a) => !a.startsWith('--'))
  if (!KNOWN.includes(file)) throw new Error(`unknown cases file: ${file}`)
  if (file === 'tro-ly-viec-holdout.json' && process.env.TROLYVIEC_HOLDOUT !== 'once') throw new Error('the holdout runs once: TROLYVIEC_HOLDOUT=once')
  const noModel = argv.includes('--no-model')
  const llm = noModel ? { provider: null, model: null, effort: null } : { provider: providerOf(), model: modelOf(), effort: effortOf() }
  const rows = await runCases(JSON.parse(readFileSync(here(file), 'utf8')), {
    model: noModel ? null : chat, claude: !noModel && fallbackOf() === 'anthropic' ? claudeChat : null, log: { warn: (o, m) => process.stderr.write(`${m}\n`) } })
  const summary = { file, date: new Date().toISOString().slice(0, 10), noModel, ...llm, sourceSha256: sourceSha256(), ...summarize(rows) }
  process.stdout.write(`${JSON.stringify({ summary, results: rows }, null, 2)}\n`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => { process.stderr.write(`${err.message}\n`); process.exit(1) })
}
