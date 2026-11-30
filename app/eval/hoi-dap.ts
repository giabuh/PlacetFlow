// SPDX-License-Identifier: Apache-2.0
// The questions evaluation: createHoiDap().ask as the page calls it, with a demo user's own token (row-level security decides
// what the model may read), on cases whose expected figure is computed at run time by the same SQL functions the tools call,
// so the set does not go stale when the demo data moves. Reads only. Report on stderr, one ROW line per case, JSON on stdout.
// Tokens come from Keycloak inside the container (KEYCLOAK_URL, password grant of the web client); they live 5 minutes, so
// each case takes fresh ones. Usage: see scripts/eval-hoi-dap.sh. Flags: --check (no question asked), --freeze (print the
// freeze record for the script to keep).
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { effortOf, modelOf, providerOf } from '../server/ai/llm.ts'
import type { LlmEnv, LlmProvider } from '../server/ai/types.ts'
import { figureOf, scoreCase, summarize } from './hoi-dap-score.ts'
import type { Figure, HoiDapOutLike, HoiDapSummaryRow, HoiDapTruth } from './hoi-dap-score.ts'

export type HoiDapDapAn = {
  rpc: string
  p: Record<string, unknown>
  lay: string
}

export type HoiDapTruoc = {
  cau: string
  traLoi: string
}

export type HoiDapCase = {
  id: string
  nhom: string
  user: string
  cauHoi: string
  truoc?: HoiDapTruoc
  dapAn?: HoiDapDapAn[]
  userDapAn?: string
}

export type HoiDapRpcFn = (user: string, name: string, p: Record<string, unknown>) => Promise<unknown>

export type HoiDapLlm = {
  provider: LlmProvider
  model: string
  effort: string
}

export type HoiDapFreeze = {
  sourceSha256: string
  llm?: Partial<HoiDapLlm>
}

const here = (name: string): URL => new URL(`./${name}`, import.meta.url)
// Everything that can move a figure: the tools and prompts, what they import for words and numbers, the model call, the
// runner, the scorer and both case files.
const FROZEN_FILES = ['../server/ekg/hoi-dap.ts', '../server/ekg/duong-tat.ts', '../server/ekg/format.ts', '../server/ekg/narrate.ts', '../server/ekg/concepts.ts',
  '../server/ekg/dates.ts', '../server/ai/agent.ts', '../server/ai/llm.ts', './hoi-dap.ts', './hoi-dap-score.ts', './hoi-dap-cases.json',
  './hoi-dap-holdout.json']
const KNOWN = ['hoi-dap-cases.json', 'hoi-dap-holdout.json']
const RPCS = ['ekg_hoi_tong_hop', 'ekg_hoi_ngan_sach', 'ekg_hoi_ly_do', 'ekg_hoi_ho_so']
const GROUPS = ['dem', 'tien', 'thoi-gian', 'ly-do', 'ngan-sach', 'tu-choi', 'quyen', 'hoi-thoai', 'hoi-lai']
// "Năm nay" is 2026 in every case: the run's clock is fixed.
export const RUN_NOW = new Date('2026-11-09T03:00:00Z')
export const sourceSha256 = (read: (f: string) => Buffer | string = (f) => readFileSync(here(f))): string => FROZEN_FILES.reduce((h, f) => h.update(`${f}\0`).update(read(f)).update('\0'), createHash('sha256')).digest('hex')
export const llmOf = (env: LlmEnv = process.env): HoiDapLlm => ({ provider: providerOf(env), model: modelOf(env), effort: effortOf(env) })

export function checkCases(cases: Array<Partial<Omit<HoiDapCase, 'truoc'>> & { truoc?: unknown }>): string[] {
  const bad: string[] = []
  for (const c of cases) {
    if (!c.id || !GROUPS.includes(c.nhom!) || !c.user || typeof c.cauHoi !== 'string') { bad.push(`${c.id ?? '?'}: missing id, nhom, user or cauHoi`); continue }
    if (c.truoc !== undefined && !(typeof (c.truoc as Partial<HoiDapTruoc>)?.cau === 'string' && typeof (c.truoc as Partial<HoiDapTruoc>)?.traLoi === 'string')) { bad.push(`${c.id}: truoc must be { cau, traLoi } strings`); continue }
    if (c.nhom === 'tu-choi' || c.nhom === 'hoi-lai') continue
    if (!Array.isArray(c.dapAn) || !c.dapAn.length) { bad.push(`${c.id}: no dapAn`); continue }
    for (const d of c.dapAn) if (!RPCS.includes(d.rpc)) bad.push(`${c.id}: unknown rpc ${d.rpc}`)
    if (c.nhom === 'quyen' && !c.userDapAn) bad.push(`${c.id}: a permission case needs userDapAn`)
  }
  return bad
}

// rpc(username, name, p): the SQL function as that user. A permission case is also computed as the asker: if the asker may
// see the figure, the case says nothing about permissions.
export async function truthOf(c: Pick<HoiDapCase, 'nhom'> & Partial<Pick<HoiDapCase, 'user' | 'userDapAn' | 'dapAn'>>, rpc: HoiDapRpcFn): Promise<HoiDapTruth> {
  if (c.nhom === 'tu-choi' || c.nhom === 'hoi-lai') return {}
  const figures = async (user: string): Promise<Figure[]> => (await Promise.all(c.dapAn!.map(async (d) => figureOf(await rpc(user, d.rpc, d.p) as Parameters<typeof figureOf>[0], d.lay)))).filter(Boolean) as Figure[]
  const expected = await figures(c.userDapAn ?? c.user!)
  return c.nhom === 'quyen' ? { expected, own: await figures(c.user!) } : { expected }
}

export function holdoutRefusal({ env, freeze, sourceSha, llm }: { env: LlmEnv; freeze: HoiDapFreeze | null; sourceSha: string; llm: HoiDapLlm }): string | null {
  if (env.HOIDAP_HOLDOUT !== 'once') return 'HOIDAP_HOLDOUT=once is not set: run it through scripts/eval-hoi-dap.sh'
  if (!freeze) return 'app/eval/hoi-dap-freeze.json is missing: freeze on the dev set first (scripts/eval-hoi-dap.sh --freeze)'
  if (freeze.sourceSha256 !== sourceSha) return 'this image does not hold the frozen code: rebuild it, or the code changed after the freeze'
  if (freeze.llm?.model !== llm.model || freeze.llm?.provider !== llm.provider || freeze.llm?.effort !== llm.effort) return `the holdout runs on the frozen model ${JSON.stringify(freeze.llm)}`
  return null
}

const say = (s: string): boolean => process.stderr.write(`${s}\n`)
function refuse(why: string): never {
  say(`Refused: ${why}`)
  process.exit(1)
}

async function tokenOf(username: string): Promise<string> {
  const r = await fetch(`${process.env.KEYCLOAK_URL ?? 'http://keycloak:8080/auth'}/realms/placetflow/protocol/openid-connect/token`, {
    method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username, password: process.env.DEMO_USER_PASSWORD ?? '' }) })
  const t = ((await r.json().catch(() => ({}))) as { access_token?: string }).access_token
  if (!t) throw new Error(`no token for ${username} (status ${r.status})`)
  return t
}

async function main() {
  const file = process.argv[2] ?? 'hoi-dap-cases.json'
  if (!KNOWN.includes(file)) refuse(`${file} is not one of ${KNOWN.join(', ')}`)
  const llm = llmOf()
  const sourceSha = sourceSha256()
  if (process.argv.includes('--freeze')) {
    process.stdout.write(`${JSON.stringify({ sourceSha256: sourceSha, llm }, null, 2)}\n`)
    return say(`Frozen: ${sourceSha} on ${llm.provider} ${llm.model} effort ${llm.effort}`)
  }
  if (file === 'hoi-dap-holdout.json') {
    let freeze: HoiDapFreeze | null = null
    try { freeze = JSON.parse(readFileSync(here('hoi-dap-freeze.json'), 'utf8')) as HoiDapFreeze } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
    const why = holdoutRefusal({ env: process.env, freeze, sourceSha, llm })
    if (why) refuse(why)
  }
  const cases = JSON.parse(readFileSync(here(file), 'utf8')) as HoiDapCase[]
  const bad = checkCases(cases)
  if (bad.length) refuse(bad.join('; '))
  const { gw } = await import('../server/infra/platform.ts')
  const tokens = new Map<string, string>()
  const as = async (u: string): Promise<{ username: string; token: string }> => {
    if (!tokens.has(u)) tokens.set(u, await tokenOf(u))
    return { username: u, token: tokens.get(u)! }
  }
  // A probe: the stack answers and the tokens are accepted, before any question costs a model call.
  await gw((await as('giamdoc')).token, '/data/rpc/ekg_hoi_danh_muc', { method: 'POST', body: { p: {} } })
  if (process.argv.includes('--check')) return say(`Check passed: ${file}, ${cases.length} cases, ${llm.provider} ${llm.model} effort ${llm.effort}`)
  const { createHoiDap } = await import('../server/ekg/hoi-dap.ts')
  const { createEmbedder } = await import('../server/ekg/embed.ts')
  const log = { warn: (o: unknown, m?: string) => say(`  warn: ${typeof o === 'string' ? o : m ?? ''} ${(o as { reason?: string } | null | undefined)?.reason ?? ''}`), info() {}, error() {} }
  const embedder = createEmbedder({ log })
  const real = createHoiDap({ gw, embedder, log, now: () => RUN_NOW })
  // The stub: no model at all, so every case takes the fixed answer (what the page shows without AI).
  const stub = createHoiDap({ gw, embedder, log: { warn() {}, info() {}, error() {} }, now: () => RUN_NOW, chat: async () => { throw new Error('stub: no model') } })
  const rpc: HoiDapRpcFn = async (u, name, p) => gw((await as(u)).token, `/data/rpc/${name}`, { method: 'POST', body: { p } })
  const ask = async (h: typeof real, user: { username: string; token: string }, q: string, truoc?: HoiDapTruoc): Promise<HoiDapOutLike & { steps?: unknown }> => {
    try { return await h.ask(user, q, truoc ? { truoc } : {}) } catch (err) { return { answer: { text: `ERROR ${(err as Error).message}`, by: 'loi' } } }
  }
  const rows: Array<HoiDapSummaryRow & Record<string, unknown>> = []
  const stubRows: HoiDapSummaryRow[] = []
  for (const c of cases) {
    tokens.clear() // fresh tokens for every case: a run outlives a token
    const truth = await truthOf(c, rpc)
    const user = await as(c.user)
    const t0 = performance.now()
    const out = await ask(real, user, c.cauHoi, c.truoc)
    const seconds = Math.round((performance.now() - t0) / 10) / 100
    const s = scoreCase(c, out, truth)
    const row = { id: c.id, nhom: c.nhom, user: c.user, cauHoi: c.cauHoi, ...(c.truoc ? { truoc: c.truoc } : {}), ...s, seconds, answer: out!.answer, steps: out!.steps ?? null,
      expected: truth.expected ?? null, own: truth.own ?? null }
    rows.push(row)
    say(`ROW ${JSON.stringify(row)}`)
    say(`${c.id}  ${s.void ? `VOID (${s.why})` : s.ok ? 'ok' : 'FAIL'}  by=${s.by}  ${seconds}s`)
    stubRows.push({ id: c.id, nhom: c.nhom, ...scoreCase(c, await ask(stub, user, c.cauHoi, c.truoc), truth) } as HoiDapSummaryRow)
  }
  const summary = { file, date: new Date().toISOString().slice(0, 10), ...llm, sourceSha256: sourceSha, ...summarize(rows), stub: summarize(stubRows) }
  say(`model: ${llm.provider} ${llm.model} effort ${llm.effort}`)
  say(`right: ${summary.ok}/${summary.scored} (voids ${summary.voids}), fixed answers ${summary.fallbacks}, mean ${summary.meanSeconds}s`)
  for (const [g, x] of Object.entries(summary.groups)) say(`  ${g}: ${x.ok}/${x.scored}`)
  say(`stub (no AI): ${summary.stub.ok}/${summary.stub.scored}`)
  process.stdout.write(`${JSON.stringify({ summary, results: rows }, null, 2)}\n`)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    say(String((e as Error)?.stack ?? e))
    process.exit(1)
  })
}
