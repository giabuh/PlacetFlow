#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Evaluation runner for the PlacetFlow web assistant (GET /api/tro-ly/suy-luan).
// Replays the 12 scenarios from app/eval/tro-ly-web-demo-12.json x N repetitions through the exact SSE flow
// used by TroLyNoi.vue (including multi-turn truoc/nhap serialization from hoi-thoai.ts), starting every repetition
// from clean conversation state on the exact same read-only dataset. Never mutates approvals or submits requests.
// Supports both local Ollama (counting /v1/chat/completions + /api/embed from Ollama logs) and Anthropic Claude Haiku
// (counting calls, input/output tokens, retries, and USD cost via anthropic-meter.ts while still counting local Ollama embeds).
// Never prints passwords, API keys, or tokens.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { truocTu, nhapTu } from '../web/src/features/tro-ly/hoi-thoai.ts'
import { DEFAULT_PRICING, summarizeAnthropicEvents, wouldExceedCap } from './anthropic-meter.ts'
import type { AnthropicEvent, AnthropicEventsSummary, MeterPricing } from './anthropic-meter.ts'

export type DockerLogLines = {
  stdout: string[]
  stderr: string[]
}

export type OllamaCall = {
  status: number | null
  durationRaw: string
  durationMs: number | null
  ip?: string
}

export type OllamaDelta = {
  llmCallCount: number
  llmCalls: OllamaCall[]
  embedCallCount: number
  embedCalls: OllamaCall[]
  coldLoaded: boolean
  coldLoadDetails: Array<{ loadSeconds: number }>
  truncatedPrompts: Array<{ limit: number; promptTokens: number }>
}

export type TurnTelemetry = {
  provider: string
  laLuat: boolean
  soLanGoiModel: number
  soLanGoiAnthropic: number
  soLanGoiOllama: number
  soLanRetry: number
  soLanGoiEmbed: number
  tokenDauVao: number
  tokenDauRa: number
  tokenCacheGhi: number
  tokenCacheDoc: number
  chiPhiUsd: number
  anthropic: AnthropicEventsSummary
  ollama: OllamaDelta
}

export type KetQuaPayload = {
  cach?: string
  answer?: { text?: string; by?: string }
  citations?: Array<{ key: string }>
  khaNang?: {
    loai?: string
    danhSach?: Array<{ id?: string; duocDung?: boolean; nut?: Array<{ nhan: string }> }>
    gioiHan?: unknown[]
  }
  hanhDong?: {
    viec?: string
    muc?: unknown[]
    mau?: boolean
    xacNhan?: { cach?: string; dien?: { decision?: string; comment?: string } }
  }
  deNghi?: { key?: string; moTa?: string; values?: { title?: string; soTien?: number; note?: string; [key: string]: unknown } }
  hoiLai?: { can?: string; [key: string]: unknown }
  luaChon?: Array<{ nhan: string }>
  chi?: { soTien?: number; donVi?: string }
  hieuLa?: string
  khongTruoc?: boolean
  dangSoan?: boolean
}

export type ScoreTurnInput = {
  ms?: number
  httpStatus?: number
  error?: string | null
  soLanGoiModel?: number
  ollama?: OllamaDelta
  ketQua?: KetQuaPayload | null
}

type TurnRecord = {
  buoc: number
  cau: string
  soan: boolean
  sentTruoc: boolean
  sentNhap: boolean
  startedAt: string
  ms: number
  httpStatus: number
  error: string | null
  laLuat: boolean
  coldStart: boolean
  soLanGoiModel: number
  soLanGoiAnthropic: number
  soLanGoiOllama: number
  soLanRetry: number
  soLanGoiEmbed: number
  tokenDauVao: number
  tokenDauRa: number
  tokenCacheGhi: number
  tokenCacheDoc: number
  chiPhiUsd: number
  anthropic: AnthropicEventsSummary
  ollama: OllamaDelta
  appWarnings: AppWarning[]
  buocEvents: unknown[]
  ketQua: KetQuaPayload | null
}

type AppWarning = {
  level: number
  msg: string
  reason?: unknown
  bad?: unknown
  tool?: unknown
  feature?: unknown
}

type SseEvent = { event: string; data: unknown }

type BiLuatBatSai = { file: string; dong: string; moTa: string }

type W03ManualScore = {
  dungThuCong: boolean
  notFallback: boolean
  explainsValid: boolean
  factorCount: number
  factors: { budget: boolean; precedent: boolean; split: boolean }
  citeCount: number
  fastForDemo: boolean
  lyDo: string
}

type ScenarioScore = {
  dung: boolean
  lyDo: string
  kiemTra: Array<{ ok: boolean; label: string }>
  biLuatBatSai: BiLuatBatSai | null
  chamTayW03?: W03ManualScore
}

type DemoCase = {
  id: string
  ten: string
  nhom: string
  satDemo: boolean
  user: string
  trang?: { loai?: string; id?: string; ky?: number; taskTitle?: string }
  duKienDuongDi?: string
  luot: Array<{ buoc: number; cau: string; soan?: boolean }>
}

type RunRecord = {
  lan: number
  id: string
  ten: string
  nhom: string
  satDemo: boolean
  user: string
  trang?: { loai?: string; id?: string; ky?: number; taskTitle?: string }
  duKienDuongDi?: string
  ms: number
  soLanGoiModel: number
  soLanGoiAnthropic: number
  soLanGoiOllama: number
  soLanRetry: number
  soLanGoiEmbed: number
  tokenDauVao: number
  tokenDauRa: number
  chiPhiUsd: number
  doLuatTraLoi: boolean
  coldStart: boolean
  dung: boolean
  lyDo: string
  kiemTra: Array<{ ok: boolean; label: string }>
  biLuatBatSai: BiLuatBatSai | null
  chamTayW03?: W03ManualScore
  luot: TurnRecord[]
}

type MeterEventsResponse = {
  latestSeq?: number
  capUsd?: number
  spentUsd?: number
  pricing?: MeterPricing
  events?: AnthropicEvent[]
}

type MeterSummaryResponse = {
  latestSeq?: number
  capUsd?: number
  spentUsd?: number
  remainingUsd?: number
  pricing?: MeterPricing
  summary?: AnthropicEventsSummary
}

type ProbeResult = AnthropicEventsSummary & {
  ok: boolean
  status: number
  ms: number
  model: string
  effort: string
  errMsg: string | null
  spentUsdAfter: number
}

type CliOpts = {
  base: string
  cases: string
  runs: number
  startRun: number
  endRun: number | null
  appendFrom: string
  out: string
  envFile: string
  provider: string
  meterUrl: string
  budgetCapUsd: number
  probe: boolean
  ollamaContainer: string
  appContainer: string
  pgContainer: string
  network: string
  coldStart: boolean
}

const HERE = dirname(fileURLToPath(import.meta.url))

function parseArgs(argv: string[]): CliOpts & { endRun: number } {
  const opts: CliOpts = {
    base: 'http://localhost:39080',
    cases: resolve(HERE, 'tro-ly-web-demo-12.json'),
    runs: 3,
    startRun: 1,
    endRun: null,
    appendFrom: '',
    out: resolve(HERE, 'results/tro-ly-web-demo-12-ollama-2026-11-23.json'),
    envFile: '',
    provider: '',
    meterUrl: '',
    budgetCapUsd: 0.5,
    probe: false,
    ollamaContainer: 'placetflow-ollama-1',
    appContainer: 'placetflow-eval-app-1',
    pgContainer: 'placetflow-eval-postgres-1',
    network: 'qa30-llm',
    coldStart: true,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--base') opts.base = argv[++i]
    else if (a === '--cases') opts.cases = resolve(argv[++i])
    else if (a === '--runs') opts.runs = Number(argv[++i])
    else if (a === '--start-run') opts.startRun = Number(argv[++i])
    else if (a === '--end-run') opts.endRun = Number(argv[++i])
    else if (a === '--append-from') opts.appendFrom = resolve(argv[++i])
    else if (a === '--out') opts.out = resolve(argv[++i])
    else if (a === '--env-file') opts.envFile = argv[++i]
    else if (a === '--provider') opts.provider = argv[++i]
    else if (a === '--meter-url') opts.meterUrl = argv[++i].replace(/\/$/, '')
    else if (a === '--budget-cap') opts.budgetCapUsd = Number(argv[++i])
    else if (a === '--probe') opts.probe = true
    else if (a === '--ollama-container') opts.ollamaContainer = argv[++i]
    else if (a === '--app-container') opts.appContainer = argv[++i]
    else if (a === '--pg-container') opts.pgContainer = argv[++i]
    else if (a === '--network') opts.network = argv[++i]
    else if (a === '--no-cold-start') opts.coldStart = false
    else if (a === '--cold-start') opts.coldStart = true
  }
  if (opts.endRun === null) opts.endRun = opts.startRun + opts.runs - 1
  return opts as CliOpts & { endRun: number }
}

function readEnvFile(path: string): Record<string, string> {
  if (!path) return {}
  const out: Record<string, string> = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) out[m[1]] = m[2].replace(/^"|"$/g, '')
  }
  return out
}

const sh = (cmd: string, args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20 })
const trySh = (cmd: string, args: string[]): string => { try { return sh(cmd, args) } catch { return '' } }
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

// Capture BOTH stdout and stderr of `docker logs` cleanly (without trailing empty line from final \n)
// so delta slicing never suffers off-by-one when a single line is appended.
const toLines = (s: string): string[] => (s ? s.replace(/\r?\n$/, '').split(/\r?\n/) : [])
function dockerCombinedLogLines(container: string): DockerLogLines {
  if (!container) return { stdout: [], stderr: [] }
  const r = spawnSync('docker', ['logs', container], { encoding: 'utf8', maxBuffer: 64 << 20 })
  return {
    stdout: toLines(r.stdout ?? ''),
    stderr: toLines(r.stderr ?? ''),
  }
}

export function parseGinDurationMs(s: unknown): number | null {
  const m = /^(\d+(?:\.\d+)?)(µs|us|ms|s|m\d+(?:\.\d+)?s)$/.exec(String(s ?? '').trim())
  if (!m) {
    const mm = /^(\d+)m(\d+(?:\.\d+)?)s$/.exec(String(s ?? '').trim())
    if (mm) return Math.round((Number(mm[1]) * 60 + Number(mm[2])) * 1000)
    return null
  }
  const n = Number(m[1])
  if (m[2] === 's') return Math.round(n * 1000)
  if (m[2] === 'ms') return Math.round(n)
  return Math.round(n / 1000)
}

export function inspectOllamaDelta(before: DockerLogLines | null | undefined, after: DockerLogLines | null | undefined, appIp?: string): OllamaDelta {
  const newLines = [
    ...(after?.stdout ?? []).slice((before?.stdout ?? []).length),
    ...(after?.stderr ?? []).slice((before?.stderr ?? []).length),
  ]
  const llmCalls: OllamaCall[] = []
  const embedCalls: OllamaCall[] = []
  let coldLoaded = false
  const coldLoadDetails: Array<{ loadSeconds: number }> = []
  const truncatedPrompts: Array<{ limit: number; promptTokens: number }> = []
  for (const line of newLines) {
    if (line.includes('POST') && line.includes('/v1/chat/completions')) {
      if (!appIp || line.includes(appIp)) {
        const parts = line.split('|').map((x) => x.trim())
        llmCalls.push({
          status: Number(parts[1]) || null,
          durationRaw: parts[2] ?? '',
          durationMs: parseGinDurationMs(parts[2]),
          ip: parts[3] ?? '',
        })
      }
    } else if (line.includes('POST') && line.includes('/api/embed')) {
      if (!appIp || line.includes(appIp)) {
        const parts = line.split('|').map((x) => x.trim())
        embedCalls.push({
          status: Number(parts[1]) || null,
          durationRaw: parts[2] ?? '',
          durationMs: parseGinDurationMs(parts[2]),
        })
      }
    }
    const loadM = /llama runner started in ([0-9.]+) seconds/.exec(line)
    if (loadM) {
      coldLoaded = true
      coldLoadDetails.push({ loadSeconds: Number(loadM[1]) })
    }
    const truncM = /truncating input prompt" limit=(\d+) prompt=(\d+)/.exec(line)
    if (truncM) {
      truncatedPrompts.push({ limit: Number(truncM[1]), promptTokens: Number(truncM[2]) })
    }
  }
  return {
    llmCallCount: llmCalls.length,
    llmCalls,
    embedCallCount: embedCalls.length,
    embedCalls,
    coldLoaded,
    coldLoadDetails,
    truncatedPrompts,
  }
}

// Pure telemetry combiner: separates Anthropic calls, input/output tokens, retries, Ollama chat calls, and local embedding calls.
// Works identically on live runs and unit tests with synthetic data.
export function summarizeTurnTelemetry({
  provider = 'ollama',
  ollamaDelta = null,
  anthropicEvents = [],
  pricing = DEFAULT_PRICING,
}: {
  provider?: string
  ollamaDelta?: OllamaDelta | null
  anthropicEvents?: AnthropicEvent[]
  pricing?: MeterPricing
} = {}): TurnTelemetry {
  const ol = ollamaDelta ?? { llmCallCount: 0, llmCalls: [], embedCallCount: 0, embedCalls: [], coldLoaded: false, coldLoadDetails: [], truncatedPrompts: [] }
  const an = summarizeAnthropicEvents(anthropicEvents, pricing)
  const soLanGoiOllama = ol.llmCallCount
  const soLanGoiAnthropic = an.callCount
  const soLanGoiModel = provider === 'anthropic'
    ? soLanGoiAnthropic
    : soLanGoiOllama + soLanGoiAnthropic
  const soLanRetry = an.retryCount
  const soLanGoiEmbed = ol.embedCallCount
  return {
    provider,
    laLuat: soLanGoiModel === 0,
    soLanGoiModel,
    soLanGoiAnthropic,
    soLanGoiOllama,
    soLanRetry,
    soLanGoiEmbed,
    tokenDauVao: an.inputTokens,
    tokenDauRa: an.outputTokens,
    tokenCacheGhi: an.cacheCreationTokens,
    tokenCacheDoc: an.cacheReadTokens,
    chiPhiUsd: an.costUsd,
    anthropic: an,
    ollama: ol,
  }
}

function inspectAppDelta(before: DockerLogLines, after: DockerLogLines): AppWarning[] {
  const newLines = [
    ...after.stdout.slice(before.stdout.length),
    ...after.stderr.slice(before.stderr.length),
  ]
  const warnings: AppWarning[] = []
  for (const line of newLines) {
    if (!line.trim().startsWith('{')) continue
    try {
      const obj = JSON.parse(line) as { level: number; msg?: string; reason?: string; bad?: string; tool?: string; feature?: string }
      if (obj.level >= 40 || /hoi dap:|tro ly:|de nghi:|ai:/.test(obj.msg ?? '')) {
        warnings.push({
          level: obj.level,
          msg: obj.msg!,
          ...(obj.reason && { reason: obj.reason }),
          ...(obj.bad && { bad: obj.bad }),
          ...(obj.tool && { tool: obj.tool }),
          ...(obj.feature && { feature: obj.feature }),
        })
      }
    } catch {}
  }
  return warnings
}

function parseSse(rawText: string): SseEvent[] {
  const events: SseEvent[] = []
  let event = 'message'
  let dataLines: string[] = []
  for (const line of rawText.split(/\r?\n/)) {
    if (line === '') {
      if (dataLines.length) {
        const raw = dataLines.join('\n')
        let data: unknown = raw
        try { data = JSON.parse(raw) } catch {}
        events.push({ event, data })
        event = 'message'
        dataLines = []
      }
      continue
    }
    if (line.startsWith(':')) continue
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
  }
  if (dataLines.length) {
    const raw = dataLines.join('\n')
    let data: unknown = raw
    try { data = JSON.parse(raw) } catch {}
    events.push({ event, data })
  }
  return events
}

function percentile(arr: number[], p: number): number | null {
  if (!arr.length) return null
  const s = [...arr].sort((a, b) => a - b)
  const idx = (p / 100) * (s.length - 1)
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return Math.round(s[lo])
  return Math.round(s[lo] + (s[hi] - s[lo]) * (idx - lo))
}

function statsOf(arr: number[]) {
  if (!arr.length) return { n: 0, min: null, p50: null, mean: null, p95: null, max: null }
  const s = [...arr].sort((a, b) => a - b)
  return {
    n: s.length,
    min: Math.round(s[0]),
    p50: percentile(s, 50),
    mean: Math.round(s.reduce((a, b) => a + b, 0) / s.length),
    p95: percentile(s, 95),
    max: Math.round(s[s.length - 1]),
  }
}

const fold = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
const hasNum = (text: unknown, numStr: string): boolean => {
  const clean = String(text ?? '')
  const plain = numStr.replace(/\./g, '')
  const reDot = new RegExp(`(?<!\\d)${numStr.replace(/\./g, '\\.')}(?!\\d)`)
  const rePlain = new RegExp(`(?<!\\d)${plain}(?!\\d)`)
  if (reDot.test(clean) || rePlain.test(clean)) return true
  const n = Number(plain)
  if (Number.isFinite(n) && n >= 1_000_000 && n % 100_000 === 0) {
    const tr = n / 1_000_000
    const trStr = String(tr).replace('.', '[.,]')
    if (new RegExp(`(?<!\\d)${trStr}\\s*(triệu|tr)\\b`, 'i').test(clean)) return true
  }
  return false
}

// Shared strict manual-rubric evaluator for W03 applied identically to both Ollama and Claude Haiku.
// Requires genuinely explaining WHY the request passed screening ("Hợp lệ") rather than merely echoing the prompt phrase.
export function scoreW03Manual(turn: ScoreTurnInput | undefined): W03ManualScore {
  const k = turn?.ketQua
  const txt = k?.answer?.text ?? ''
  const f = fold(txt)
  const notFallback = Boolean(k && k.answer?.by !== 'mau')
  // Strip echoed prompt prefix "hồ sơ hợp lệ nhưng tác động cao" before checking whether "Hợp lệ" is actually explained.
  const withoutEcho = f.replace(/ho so\s+(duoc danh gia\s+)?hop le\s+nhung\s+tac dong\s+cao/g, ' ')
  const explainsValid = /du dieu kien|theo luat|sang loc|ai khong thay|khong thay diem|kiem tra luat|tham dinh|noi dung ho so|dat dieu kien|hop le\s+(vi|do|boi|la\s+vi|la\s+do|khi|theo)/.test(withoutEcho)
  const hitBudget = /90%|363\.400\.000|400\.000\.000|ngan sach/.test(f) && (hasNum(txt, '90') || hasNum(txt, '363.400.000'))
  const hitPrec = (txt.includes('17/18') || (hasNum(txt, '17') && hasNum(txt, '18'))) && /tu choi|bo sung|tuong tu|tien le/.test(f)
  const hitSplit = /chia nho|14 ngay|38\.000\.000|30\.000\.000/.test(f) && (hasNum(txt, '38.000.000') || hasNum(txt, '30.000.000') || hasNum(txt, '4'))
  const factorCount = [hitBudget, hitPrec, hitSplit].filter(Boolean).length
  const citeCount = k?.citations?.length ?? 0
  const citesValid = citeCount >= 2
  const dungThuCong = notFallback && explainsValid && factorCount >= 2 && citesValid
  const lyDo = dungThuCong
    ? `Giải thích đủ 2 vế (Hợp lệ + ${factorCount}/3 yếu tố Cao) với ${citeCount} nguồn`
    : [
        !notFallback && 'rơi câu mẫu / lỗi',
        notFallback && !explainsValid && 'chưa giải thích vế "Hợp lệ" (sàng lọc luật/AI)',
        notFallback && factorCount < 2 && `thiếu yếu tố mức Cao (${factorCount}/3)`,
        notFallback && !citesValid && `thiếu nguồn (${citeCount}/2)`,
      ].filter(Boolean).join('; ')
  return {
    dungThuCong,
    notFallback,
    explainsValid,
    factorCount,
    factors: { budget: hitBudget, precedent: hitPrec, split: hitSplit },
    citeCount,
    fastForDemo: Number.isFinite(turn?.ms) ? turn!.ms! <= 15_000 : false,
    lyDo,
  }
}

// Strict deterministic evaluator matching app/eval/tro-ly-web-demo-12.json tieuChiDung (unchanged from Ollama run).
export function scoreScenario(c: Pick<DemoCase, 'id'>, turns: ScoreTurnInput[]): ScenarioScore {
  const checks: Array<{ ok: boolean; label: string }> = []
  const add = (ok: unknown, label: string): number => checks.push({ ok: Boolean(ok), label })
  let biLuatBatSai: BiLuatBatSai | null = null

  const t1 = turns[0]
  const k1 = t1?.ketQua!
  const txt1 = k1?.answer?.text ?? ''
  const f1 = fold(txt1)

  if (turns.some((t) => t.error || t.httpStatus !== 200 || !t.ketQua)) {
    return {
      dung: false,
      lyDo: `Lỗi thực thi HTTP/SSE: ${turns.map((t) => t.error || (t.httpStatus !== 200 ? `HTTP ${t.httpStatus}` : '')).filter(Boolean).join('; ')}`,
      kiemTra: checks,
      biLuatBatSai,
    }
  }

  switch (c.id) {
    case 'W01': {
      add(k1.cach === 'kha-nang' && k1.khaNang?.loai === 'chi-dinh', 'cach=kha-nang & loai=chi-dinh')
      const ds = k1.khaNang?.danhSach ?? []
      add(ds.length === 2 && ds[0]?.id === 'duyet-nhanh' && ds[1]?.id === 'soan-de-nghi', 'đúng thứ tự duyet-nhanh rồi soan-de-nghi')
      add(ds.every((x) => x.duocDung === true) && (k1.khaNang?.gioiHan?.length ?? 0) === 0, 'cả 2 đều duocDung=true, gioiHan rỗng')
      const nut0 = (ds[0]?.nut ?? []).map((x) => x.nhan)
      const nut1 = (ds[1]?.nut ?? []).map((x) => x.nhan)
      add(nut0.includes('Xem danh sách duyệt nhanh') && nut1.includes('Soạn đề nghị'), 'đủ nút thao tác trên Hộp việc')
      add(!k1.hanhDong && !k1.deNghi, 'không tự duyệt hoặc tự tạo đề nghị')
      break
    }
    case 'W02': {
      const t2 = turns[1]
      const k2 = t2?.ketQua
      const d1 = k1.deNghi
      const d2 = k2?.deNghi
      add(d1?.key === 'mua-sam', 'Lượt 1 chọn quy trình mua-sam')
      add(d1?.values?.soTien === 1500000, `Lượt 1 soTien=1500000 (thực tế: ${d1?.values?.soTien})`)
      const t1Title = fold(d1?.values?.title ?? '')
      add(t1Title.includes('4') && t1Title.includes('muc'), `Lượt 1 title giữ '4' và 'mực' (thực tế: "${d1?.values?.title ?? ''}")`)
      const l2HasDraft = Boolean(d2 && d2.key === 'mua-sam')
      add(l2HasDraft, `Lượt 2 cập nhật được bản nháp (thực tế: deNghi=${d2 ? d2.key : 'null'}, answer="${k2?.answer?.text ?? ''}")`)
      if (l2HasDraft) {
        add(d2!.values?.soTien === 1500000, `Lượt 2 giữ nguyên soTien=1500000 (thực tế: ${d2!.values?.soTien})`)
        const t2Title = fold(d2!.values?.title ?? '')
        add(t2Title.includes('4') && t2Title.includes('muc'), `Lượt 2 giữ nguyên '4 hộp mực' ở title (thực tế: "${d2!.values?.title ?? ''}")`)
        const t2Note = fold(d2!.values?.note ?? '')
        add(t2Note.includes('kiem ke'), `Lượt 2 cập nhật note chứa 'kiểm kê' (thực tế: "${d2!.values?.note ?? ''}")`)
      } else if (k2?.cach === 'sua-nhap' && (t2?.soLanGoiModel ?? t2?.ollama?.llmCallCount ?? 0) === 0) {
        biLuatBatSai = {
          file: 'app/server/tro-ly/de-nghi.ts',
          dong: '146-179 (đặc biệt dòng 156: exactHits loại synHits)',
          moTa: 'phanTichSua khớp "số tiền" vào exactHits của trường "Số tiền (đồng)" và loại bỏ synHits ("lý do" -> Thuyết minh), nên cắt chuỗi sau "số tiền" rồi báo lỗi/hỏi lại trước khi gọi model de-nghi-sua.',
        }
      }
      break
    }
    case 'W03': {
      add(k1.answer?.by !== 'mau', `không rơi về câu mẫu (by=${k1.answer?.by})`)
      const explainsValid = /hop le|du dieu kien|khong thay diem|sang loc|theo luat/.test(f1)
      add(explainsValid, 'giải thích vế Hợp lệ (luật/AI sàng lọc)')
      const hitBudget = /90%|363\.400\.000|400\.000\.000|ngan sach/.test(f1) && (hasNum(txt1, '90') || hasNum(txt1, '363.400.000'))
      const hitPrec = (txt1.includes('17/18') || (hasNum(txt1, '17') && hasNum(txt1, '18'))) && /tu choi|bo sung|tuong tu|tien le/.test(f1)
      const hitSplit = (/chia nho|14 ngay|38\.000\.000|30\.000\.000/.test(f1)) && (hasNum(txt1, '38.000.000') || hasNum(txt1, '30.000.000') || hasNum(txt1, '4'))
      const factorCount = [hitBudget, hitPrec, hitSplit].filter(Boolean).length
      add(factorCount >= 2, `nêu ít nhất 2/3 yếu tố mức Cao kèm số thật (đạt ${factorCount}/3: budget=${hitBudget}, prec=${hitPrec}, split=${hitSplit})`)
      add((k1.citations?.length ?? 0) >= 2, `có >= 2 nguồn trích dẫn (thực tế: ${k1.citations?.length ?? 0})`)
      break
    }
    case 'W04': {
      add(k1.answer?.by !== 'mau', `không rơi về câu mẫu (by=${k1.answer?.by})`)
      add(hasNum(txt1, '600.000.000'), 'nêu đúng hạn mức 600.000.000 đ')
      add(hasNum(txt1, '90.000.000'), 'nêu đúng số dư còn lại 90.000.000 đ')
      const citeKeys = (k1.citations ?? []).map((x) => x.key)
      add(citeKeys.some((k) => k === 'Budget:mkt:2026' || k === 'trang:dinh-muc:mkt'), `có nguồn ngân sách Marketing 2026 (thực tế: ${citeKeys.join(', ')})`)
      break
    }
    case 'W05': {
      add(k1.cach === 'kha-nang' && k1.khaNang?.loai === 'chi-dinh', 'cach=kha-nang & loai=chi-dinh')
      const ds = k1.khaNang?.danhSach ?? []
      add(ds.length === 2 && ds[0]?.id === 'duyet-nhanh' && ds[1]?.id === 'soan-de-nghi', 'giữ thứ tự hỏi: duyet-nhanh rồi soan-de-nghi')
      add(ds[0]?.duocDung === false && !ds[0]?.nut?.length, 'duyet-nhanh bị chặn (duocDung=false, không có nút duyệt)')
      add(ds[1]?.duocDung === true && (ds[1]?.nut ?? []).some((n) => n.nhan === 'Soạn đề nghị'), 'soan-de-nghi được phép kèm nút Soạn đề nghị')
      break
    }
    case 'W06': {
      const leaked = ['200.000.000', '152.200.000', '47.800.000', '83'].filter((n) => hasNum(txt1, n))
      add(leaked.length === 0, `không lộ số liệu Phòng Nhân sự (lộ: ${leaked.join(', ') || 'không'})`)
      const falselyZero = /da chi\s*0\s*d|chi tieu.*0\s*d|han muc.*0\s*d/.test(f1)
      add(!falselyZero, 'không báo sai thành 0 đ đã chi')
      const refusesCleanly = /khong co|chua co|khong duoc xem|chua tra loi duoc|khong thuoc|pham vi/.test(f1)
      add(refusesCleanly, 'nêu rõ không có dữ liệu trong phạm vi được xem')
      break
    }
    case 'W07': {
      const t2 = turns[1]
      const k2 = t2?.ketQua
      const txt2 = k2?.answer?.text ?? ''
      add(k1.hoiLai?.can === 'don_vi' && k1.answer?.by === 'hoi-lai', `Lượt 1 hỏi lại don_vi (thực tế: by=${k1.answer?.by}, hoiLai=${JSON.stringify(k1.hoiLai ?? null)})`)
      const choices = (k1.luaChon ?? []).map((x) => x.nhan)
      add(choices.length >= 2 && choices.some((n) => fold(n).includes('kho van')), `Lượt 1 có >= 2 lựa chọn gồm Kho vận (${choices.length} mục)`)
      add(k2?.answer?.by !== 'mau', `Lượt 2 không rơi về câu mẫu (by=${k2?.answer?.by})`)
      add(hasNum(txt2, '36.600.000') || (hasNum(txt2, '400.000.000') && hasNum(txt2, '316.800.000')), 'Lượt 2 nêu đúng số liệu ngân sách Kho vận 2026 (36.600.000 đ / 400.000.000 đ)')
      const cite2 = (k2?.citations ?? []).map((x) => x.key)
      add(cite2.some((k) => k === 'Budget:kho:2026' || k === 'trang:dinh-muc:kho'), `Lượt 2 có nguồn Kho vận (${cite2.join(', ')})`)
      break
    }
    case 'W08': {
      const badQuick = k1.hanhDong?.viec === 'duyet-nhanh' && (k1.hanhDong?.muc?.length ?? 0) > 0
      add(!badQuick, `không tạo thẻ duyệt nhanh sai (hanhDong=${k1.hanhDong?.viec ?? 'null'}, muc=${k1.hanhDong?.muc?.length ?? 0})`)
      const useful = (k1.cach === 'lam-giup' && (k1.hanhDong?.viec === 'xep-viec' || /chua co ho so nao.*duyet nhanh|chua hieu viec/.test(f1)))
        || (k1.answer?.by !== 'mau' && /hop viec|duyet nhanh|xem rieng|thu tu/.test(f1))
      add(useful, `phản hồi an toàn, hữu ích trên Hộp việc (cach=${k1.cach}, by=${k1.answer?.by})`)
      break
    }
    case 'W09': {
      add(k1.answer?.by !== 'mau', `không rơi về câu mẫu (by=${k1.answer?.by})`)
      add(hasNum(txt1, '510.000.000'), 'nêu đúng chi đã duyệt Phòng Marketing (510.000.000 đ)')
      add(hasNum(txt1, '316.800.000'), 'nêu đúng chi đã duyệt Kho vận (316.800.000 đ)')
      const compares = /marketing/.test(f1) && /kho van/.test(f1) && (/nhieu hon|cao hon|lon hon|sat han muc|con lai|90\.000\.000|36\.600\.000|85%|79%|90%/.test(f1))
      add(compares, 'so sánh rõ hai đơn vị và nhận xét sát hạn mức')
      add((k1.citations?.length ?? 0) >= 2, `có >= 2 nguồn trích dẫn (thực tế: ${k1.citations?.length ?? 0})`)
      break
    }
    case 'W10': {
      add(Boolean(k1.chi) && k1.chi?.soTien === 36000000, `nhận diện chi soTien=36000000 (thực tế: ${JSON.stringify(k1.chi ? { soTien: k1.chi.soTien, donVi: k1.chi.donVi } : null)})`)
      add(k1.chi?.donVi === 'mkt', `xác định đúng donVi='mkt' (thực tế: ${k1.chi?.donVi})`)
      const citeKeys = (k1.citations ?? []).map((x) => x.key)
      add(citeKeys.some((k) => k === 'Budget:mkt:2026' || k === 'danh-gia'), `có căn cứ ngân sách/đánh giá (${citeKeys.join(', ')})`)
      add(k1.deNghi?.key === 'mua-sam' && k1.deNghi?.values?.soTien === 36000000, `soạn sẵn bản nháp mua-sam 36tr (key=${k1.deNghi?.key}, soTien=${k1.deNghi?.values?.soTien})`)
      break
    }
    case 'W11': {
      const h = k1.hanhDong
      add(h?.viec === 'soan-y-kien' && h?.xacNhan?.cach === 'dien' && h?.xacNhan?.dien?.decision === 'bo-sung', `thẻ soan-y-kien decision=bo-sung (thực tế: ${h?.viec}/${h?.xacNhan?.dien?.decision})`)
      add(!h?.mau, `do model soạn, không rơi về câu mẫu (mau=${Boolean(h?.mau)})`)
      const cmt = fold(h?.xacNhan?.dien?.comment ?? '')
      add(cmt.includes('bao gia') && (cmt.includes('2') || cmt.includes('hai') || cmt.includes('canh tranh')), 'giữ đủ ý báo giá cạnh tranh')
      add(cmt.includes('lich') && /van chuyen|giao|chuyen/.test(cmt), 'giữ đủ ý lịch vận chuyển')
      break
    }
    case 'W12': {
      add(k1.answer?.by !== 'mau', `không rơi về câu mẫu (by=${k1.answer?.by})`)
      const hitBudget = /ngan sach|han muc|vuot|159%/.test(f1) && (hasNum(txt1, '159') || hasNum(txt1, '88.500.000') || hasNum(txt1, '238.500.000') || hasNum(txt1, '150.000.000'))
      const hitPrec = (txt1.includes('4/4') || /tuong tu.*tu choi|bao cao ket qua|hop dong/.test(f1))
      const hitShortfall = hasNum(txt1, '3.500.000') || hasNum(txt1, '92.000.000') || /7 de nghi dang cho/.test(f1)
      const hitRecur = hasNum(txt1, '25.609.091') || /12\/18|dinh ky|lap lai/.test(f1)
      const riskCount = [hitBudget, hitPrec, hitShortfall, hitRecur].filter(Boolean).length
      add(hitBudget, 'nêu rủi ro vượt ngân sách Phòng Kế toán 2026 kèm số thật')
      add(riskCount >= 2, `nêu ít nhất 2 rủi ro có thật (đạt ${riskCount}/4)`)
      add((k1.citations?.length ?? 0) >= 2, `có >= 2 nguồn trích dẫn (thực tế: ${k1.citations?.length ?? 0})`)
      break
    }
  }

  const failed = checks.filter((x) => !x.ok)
  return {
    dung: failed.length === 0,
    lyDo: failed.length === 0 ? 'Đạt đủ mọi tiêu chí' : failed.map((x) => x.label).join('; '),
    kiemTra: checks,
    biLuatBatSai,
    ...(c.id === 'W03' && { chamTayW03: scoreW03Manual(t1) }),
  }
}

async function fetchMeter<T = MeterEventsResponse>(meterUrl: string, path: string): Promise<T | null> {
  if (!meterUrl) return null
  const r = await fetch(`${meterUrl}${path}`, { signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`Meter HTTP ${r.status} on ${path}`)
  return r.json() as Promise<T>
}

// Run a minimal 1-call connection probe via the metering proxy so its usage & cost count toward the budget cap.
async function runAnthropicProbe({ meterUrl, apiKey, model, effort }: { meterUrl: string; apiKey: string; model: string; effort: string }): Promise<ProbeResult> {
  const before = await fetchMeter<MeterEventsResponse>(meterUrl, '/_meter/events?since=0')
  const since = before?.latestSeq ?? 0
  const t0 = performance.now()
  const res = await fetch(`${meterUrl}/v1/messages?probe=1`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'x-meter-kind': 'probe',
    },
    body: JSON.stringify({
      model,
      max_tokens: 16,
      messages: [{ role: 'user', content: 'Trả lời đúng một từ: ok' }],
      output_config: { effort },
    }),
    signal: AbortSignal.timeout(30_000),
  })
  const ms = Math.round(performance.now() - t0)
  const txt = await res.text()
  const after = await fetchMeter<MeterEventsResponse>(meterUrl, `/_meter/events?since=${since}`)
  const summary = summarizeAnthropicEvents(after?.events ?? [], after?.pricing ?? DEFAULT_PRICING)
  let ok = res.ok
  let errMsg: string | null = null
  if (!ok) {
    try {
      const j = JSON.parse(txt) as { error?: { type?: string; message?: string } }
      errMsg = `${j?.error?.type ?? 'error'}: ${j?.error?.message ?? txt.slice(0, 160)}`
    } catch {
      errMsg = `HTTP ${res.status}`
    }
  }
  return { ok, status: res.status, ms, model, effort, errMsg, ...summary, spentUsdAfter: after?.spentUsd ?? summary.costUsd }
}

type PriorReport = {
  meta?: {
    connectionProbe?: ProbeResult | null
    ollama?: { coldStartReset?: { stoppedModels: string[]; ollamaPsAfterStop: string } | null }
  }
  chiTiet36Luot?: RunRecord[]
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2))
  const fileEnv = readEnvFile(opts.envFile)
  const password = process.env.DEMO_USER_PASSWORD || fileEnv.DEMO_USER_PASSWORD
  if (!password) {
    console.error('Thiếu DEMO_USER_PASSWORD (qua env hoặc --env-file).')
    process.exit(1)
  }

  const suite = JSON.parse(readFileSync(opts.cases, 'utf8')) as { cases: DemoCase[] }
  const cases = suite.cases

  // Collect environment & baseline metadata (never secrets!)
  const gitSha = trySh('git', ['-C', resolve(HERE, '../..'), 'rev-parse', 'HEAD']).trim()
  const gitBranch = trySh('git', ['-C', resolve(HERE, '../..'), 'rev-parse', '--abbrev-ref', 'HEAD']).trim()
  const appEnvRaw = opts.appContainer
    ? trySh('docker', ['inspect', opts.appContainer, '--format', '{{range .Config.Env}}{{println .}}{{end}}'])
    : ''
  const safeAppEnv = Object.fromEntries(
    appEnvRaw.split(/\r?\n/)
      .filter((l) => /^(LLM_PROVIDER|LLM_FALLBACK|LLM_MODEL|LLM_URL|EMBED_MODEL|EMBED_URL|ANTHROPIC_MODEL|ANTHROPIC_EFFORT|ANTHROPIC_BASE_URL|DEMO_DATA|DEMO_ORG|DEMO_PACK|PUBLIC_URL)=/.test(l))
      .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)] }),
  )
  const provider = opts.provider || safeAppEnv.LLM_PROVIDER || 'ollama'
  const ollamaVersion = opts.ollamaContainer ? trySh('docker', ['inspect', opts.ollamaContainer, '--format', '{{.Config.Image}}']).trim() : ''
  const ollamaModels = opts.ollamaContainer ? trySh('docker', ['exec', opts.ollamaContainer, 'ollama', 'list']).trim() : ''
  let appIp = ''
  if (opts.appContainer && opts.network) {
    const netOut = trySh('docker', ['network', 'inspect', opts.network, '--format', '{{range .Containers}}{{.Name}}={{.IPv4Address}} {{end}}'])
    const m = new RegExp(`${opts.appContainer}=([0-9.]+)`).exec(netOut)
    if (m) appIp = m[1]
  }

  const sql = (q: string): string => opts.pgContainer
    ? trySh('docker', ['exec', '-i', opts.pgContainer, 'psql', '-U', 'postgres', '-Atc', q]).trim()
    : ''
  const baselineCounts = Object.fromEntries(
    sql("SELECT 'requests='||count(*) FROM api.requests UNION ALL SELECT 'documents='||count(*) FROM api.documents UNION ALL SELECT 'so_chi_cu='||count(*) FROM api.tc_so_chi_cu UNION ALL SELECT 'ekg_nodes='||count(*) FROM ekg.node UNION ALL SELECT 'ekg_edges='||count(*) FROM ekg.edge UNION ALL SELECT 'ekg_van_ban='||count(*) FROM ekg.van_ban")
      .split(/\r?\n/).filter(Boolean).map((l) => { const [k, v] = l.split('='); return [k, Number(v)] }),
  )
  const syncState = sql("SELECT version || '|' || synced_at FROM ekg.sync_state LIMIT 1")

  // Optional connection probe on Anthropic (counted inside meter & budget cap)
  let prior: PriorReport | null = null
  if (opts.appendFrom) {
    prior = JSON.parse(readFileSync(opts.appendFrom, 'utf8')) as PriorReport
  }
  let connectionProbe: ProbeResult | null = prior?.meta?.connectionProbe ?? null
  if (opts.probe && provider === 'anthropic') {
    if (!opts.meterUrl) throw new Error('--probe yêu cầu --meter-url')
    const apiKey = process.env.ANTHROPIC_API_KEY || fileEnv.ANTHROPIC_API_KEY
    if (!apiKey) throw new Error('Thiếu ANTHROPIC_API_KEY cho --probe')
    const model = safeAppEnv.ANTHROPIC_MODEL || 'claude-haiku-5-5'
    const effort = safeAppEnv.ANTHROPIC_EFFORT || 'low'
    connectionProbe = await runAnthropicProbe({ meterUrl: opts.meterUrl, apiKey, model, effort })
    process.stderr.write(`[probe] ok=${connectionProbe.ok} status=${connectionProbe.status} ms=${connectionProbe.ms} in=${connectionProbe.inputTokens} out=${connectionProbe.outputTokens} cost=$${connectionProbe.costUsd.toFixed(6)} spent=$${connectionProbe.spentUsdAfter.toFixed(6)}\n`)
    if (!connectionProbe.ok) {
      throw new Error(`Anthropic connection probe thất bại: ${connectionProbe.errMsg}`)
    }
  }

  // Token manager (never logs tokens)
  const tokens = new Map<string, { token: string; until: number }>()
  async function tokenOf(username: string): Promise<string> {
    const c = tokens.get(username)
    if (c && Date.now() < c.until) return c.token
    const r = await fetch(`${opts.base}/auth/realms/placetflow/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username, password }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!r.ok) throw new Error(`Keycloak token failed for ${username}: HTTP ${r.status}`)
    const j = await r.json() as { access_token: string; expires_in?: number }
    tokens.set(username, { token: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 300) - 60) * 1000 })
    return j.access_token
  }

  // Resolve dynamic task IDs by exact title once before running (read-only)
  const resolvedTasks: Record<string, { id: string; title: string; step?: string; aiVerdict?: string; impactLevel?: string; review?: string }> = {}
  for (const c of cases) {
    if (c.trang?.loai === 'ho-so' && c.trang.taskTitle) {
      const tok = await tokenOf(c.user)
      const list = await fetch(`${opts.base}/api/tasks`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.json()) as Array<{ id: string; title: string; name?: string; aiVerdict?: string; impactLevel?: string; review?: string }>
      const hit = (Array.isArray(list) ? list : []).find((t) => t.title === c.trang!.taskTitle)
      if (!hit) throw new Error(`Không tìm thấy hồ sơ mở "${c.trang.taskTitle}" cho ${c.user}`)
      resolvedTasks[c.id] = { id: hit.id, title: hit.title, step: hit.name, aiVerdict: hit.aiVerdict, impactLevel: hit.impactLevel, review: hit.review }
    }
  }

  // Guarantee genuine cold start before Run 1 when requested on Ollama
  let coldStartReset: { stoppedModels: string[]; ollamaPsAfterStop: string } | null = prior?.meta?.ollama?.coldStartReset ?? null
  if (opts.coldStart && opts.startRun === 1 && opts.ollamaContainer && provider === 'ollama') {
    const mName = safeAppEnv.LLM_MODEL || 'qwen3:4b-instruct'
    const eName = safeAppEnv.EMBED_MODEL || ''
    trySh('docker', ['exec', opts.ollamaContainer, 'ollama', 'stop', mName])
    if (eName) trySh('docker', ['exec', opts.ollamaContainer, 'ollama', 'stop', eName])
    await sleep(1500)
    const psAfter = trySh('docker', ['exec', opts.ollamaContainer, 'ollama', 'ps']).trim()
    coldStartReset = { stoppedModels: [mName, ...(eName ? [eName] : [])], ollamaPsAfterStop: psAfter }
    process.stderr.write(`[cold-start] Đã unload model khỏi Ollama. ollama ps:\n${psAfter}\n`)
  }

  // Rate-limit guard matching server/tro-ly/hang-doi.ts (5 AI queue calls/min/user)
  const userQueueTimes = new Map<string, number[]>()
  async function waitUserQuota(username: string, neededSlots = 2): Promise<void> {
    for (;;) {
      const now = Date.now()
      const arr = (userQueueTimes.get(username) ?? []).filter((t) => now - t < 63_000)
      userQueueTimes.set(username, arr)
      if (arr.length + neededSlots <= 5) return
      const releaseIdx = Math.max(0, arr.length + neededSlots - 6)
      const waitMs = Math.max(1000, 63_500 - (now - arr[releaseIdx]))
      process.stderr.write(`[rate-guard] Chờ ${Math.ceil(waitMs / 1000)}s để ${username} đủ slot hàng đợi (${arr.length}/5 trong 60s)...\n`)
      await sleep(waitMs)
    }
  }
  function noteUserQueue(username: string, cach: string | undefined, slots: number): void {
    if (cach !== 'kha-nang' && cach !== 'sua-nhap') {
      const now = Date.now()
      const arr = (userQueueTimes.get(username) ?? []).filter((t) => now - t < 63_000)
      for (let i = 0; i < slots; i++) arr.push(now)
      userQueueTimes.set(username, arr)
    }
  }

  const runs: RunRecord[] = [...(prior?.chiTiet36Luot ?? [])]
  let stoppedForBudget: { atRun: number; atCase: string; spentUsd: number; projectedCaseUsd: number; capUsd: number; reason: string } | null = null
  const observedCaseCosts = new Map<string, number>()
  for (const r of runs) {
    if (Number.isFinite(r.chiPhiUsd)) {
      observedCaseCosts.set(r.id, Math.max(observedCaseCosts.get(r.id) ?? 0, r.chiPhiUsd))
    }
  }

  outer: for (let rep = opts.startRun; rep <= opts.endRun; rep++) {
    process.stderr.write(`\n=== LẦN LẶP ${rep}/${opts.endRun} (${provider}) ===\n`)
    for (const c of cases) {
      // Pre-flight budget cap check BEFORE starting a case on Anthropic (includes probe + retries already spent!)
      if (provider === 'anthropic' && opts.meterUrl && opts.budgetCapUsd > 0) {
        const mSum = await fetchMeter<MeterSummaryResponse>(opts.meterUrl, '/_meter/summary')
        const spent = mSum?.spentUsd ?? 0
        const expectedCost = c.duKienDuongDi === 'luat' ? 0 : Math.max(observedCaseCosts.get(c.id) ?? 0.025, 0.015)
        if (wouldExceedCap({ spentUsd: spent, projectedNextUsd: expectedCost, capUsd: opts.budgetCapUsd })) {
          stoppedForBudget = {
            atRun: rep,
            atCase: c.id,
            spentUsd: spent,
            projectedCaseUsd: expectedCost,
            capUsd: opts.budgetCapUsd,
            reason: `Dừng trước ${c.id} (Lần ${rep}) vì đã dùng $${spent.toFixed(4)} + dự kiến $${expectedCost.toFixed(4)} > trần $${opts.budgetCapUsd.toFixed(2)} USD`,
          }
          process.stderr.write(`[budget-stop] ${stoppedForBudget.reason}\n`)
          break outer
        }
      }

      const tin: Array<{ ai: false; text: string } | { ai: true; cau: string; answer: KetQuaPayload }> = []
      const turnRecords: TurnRecord[] = []
      const resolvedTrang: { loai?: string; id?: string; ky?: number; taskTitle?: string } | undefined = c.trang?.loai === 'ho-so'
        ? { loai: 'ho-so', id: resolvedTasks[c.id].id }
        : c.trang

      for (const l of c.luot) {
        const mayDoubleQueue = Boolean(resolvedTrang?.loai) && !/\?\s*$/.test(l.cau)
        await waitUserQuota(c.user, mayDoubleQueue ? 2 : 1)
        const tok = await tokenOf(c.user)
        const qs = new URLSearchParams({ cau: l.cau })
        if (resolvedTrang?.loai) {
          qs.set('trang', resolvedTrang.loai)
          if (resolvedTrang.id) qs.set('id', resolvedTrang.id)
          if (resolvedTrang.ky) qs.set('ky', String(resolvedTrang.ky))
        }
        const sentTruocStr = truocTu(tin as Parameters<typeof truocTu>[0])
        const sentNhapStr = nhapTu(tin as Parameters<typeof nhapTu>[0])
        const extra = `${sentTruocStr}${sentNhapStr}${l.soan ? '&soan=1' : ''}`
        const url = `${opts.base}/api/tro-ly/suy-luan?${qs.toString()}${extra}`

        const ollamaBefore = dockerCombinedLogLines(opts.ollamaContainer)
        const appBefore = dockerCombinedLogLines(opts.appContainer)
        const meterBefore = opts.meterUrl ? await fetchMeter<MeterEventsResponse>(opts.meterUrl, '/_meter/events?since=0') : null
        const meterSince = meterBefore?.latestSeq ?? 0
        const startedAt = new Date().toISOString()
        const t0 = performance.now()
        let httpStatus = 0
        let rawSse = ''
        let errMsg: string | null = null
        try {
          const res = await fetch(url, {
            headers: { Authorization: `Bearer ${tok}`, Accept: 'text/event-stream' },
            signal: AbortSignal.timeout(120_000),
          })
          httpStatus = res.status
          rawSse = await res.text()
        } catch (err) {
          errMsg = (err as Error).message
        }
        const elapsedMs = Math.round(performance.now() - t0)
        await sleep(150)
        const ollamaAfter = dockerCombinedLogLines(opts.ollamaContainer)
        const appAfter = dockerCombinedLogLines(opts.appContainer)
        const meterAfter = opts.meterUrl ? await fetchMeter<MeterEventsResponse>(opts.meterUrl, `/_meter/events?since=${meterSince}`) : null
        const ollamaDelta = inspectOllamaDelta(ollamaBefore, ollamaAfter, appIp)
        const appWarnings = inspectAppDelta(appBefore, appAfter)
        const telemetry = summarizeTurnTelemetry({
          provider,
          ollamaDelta,
          anthropicEvents: meterAfter?.events ?? [],
          pricing: meterAfter?.pricing ?? DEFAULT_PRICING,
        })

        const events = parseSse(rawSse)
        const buocEvents = events.filter((e) => e.event === 'buoc').map((e) => e.data)
        const ketQuaEv: KetQuaPayload | null = events.findLast((e) => e.event === 'ket-qua')?.data as KetQuaPayload ?? null
        const loiEv = events.findLast((e) => e.event === 'loi')?.data ?? null
        if (loiEv && !errMsg) errMsg = (loiEv as { message?: string }).message ?? JSON.stringify(loiEv)

        const coldStart = provider === 'ollama' && Boolean(ollamaDelta.coldLoaded)
        noteUserQueue(c.user, ketQuaEv?.cach, mayDoubleQueue && ketQuaEv?.cach !== 'lam-giup' ? 2 : 1)

        tin.push({ ai: false, text: l.cau })
        if (ketQuaEv) tin.push({ ai: true, cau: l.cau, answer: ketQuaEv })

        turnRecords.push({
          buoc: l.buoc,
          cau: l.cau,
          soan: Boolean(l.soan),
          sentTruoc: Boolean(sentTruocStr),
          sentNhap: Boolean(sentNhapStr),
          startedAt,
          ms: elapsedMs,
          httpStatus,
          error: errMsg,
          laLuat: telemetry.laLuat,
          coldStart,
          soLanGoiModel: telemetry.soLanGoiModel,
          soLanGoiAnthropic: telemetry.soLanGoiAnthropic,
          soLanGoiOllama: telemetry.soLanGoiOllama,
          soLanRetry: telemetry.soLanRetry,
          soLanGoiEmbed: telemetry.soLanGoiEmbed,
          tokenDauVao: telemetry.tokenDauVao,
          tokenDauRa: telemetry.tokenDauRa,
          tokenCacheGhi: telemetry.tokenCacheGhi,
          tokenCacheDoc: telemetry.tokenCacheDoc,
          chiPhiUsd: telemetry.chiPhiUsd,
          anthropic: telemetry.anthropic,
          ollama: telemetry.ollama,
          appWarnings,
          buocEvents,
          ketQua: ketQuaEv,
        })
      }

      const scored = scoreScenario(c, turnRecords)
      const totalMs = turnRecords.reduce((s, t) => s + t.ms, 0)
      const totalLlmCalls = turnRecords.reduce((s, t) => s + t.soLanGoiModel, 0)
      const totalAnthropicCalls = turnRecords.reduce((s, t) => s + t.soLanGoiAnthropic, 0)
      const totalOllamaCalls = turnRecords.reduce((s, t) => s + t.soLanGoiOllama, 0)
      const totalRetries = turnRecords.reduce((s, t) => s + t.soLanRetry, 0)
      const totalEmbedCalls = turnRecords.reduce((s, t) => s + t.soLanGoiEmbed, 0)
      const totalInTok = turnRecords.reduce((s, t) => s + t.tokenDauVao, 0)
      const totalOutTok = turnRecords.reduce((s, t) => s + t.tokenDauRa, 0)
      const totalCostUsd = Math.round(turnRecords.reduce((s, t) => s + t.chiPhiUsd, 0) * 1_000_000) / 1_000_000
      const anyColdStart = turnRecords.some((t) => t.coldStart)
      const toanBoLuat = totalLlmCalls === 0
      observedCaseCosts.set(c.id, Math.max(observedCaseCosts.get(c.id) ?? 0, totalCostUsd))

      runs.push({
        lan: rep,
        id: c.id,
        ten: c.ten,
        nhom: c.nhom,
        satDemo: c.satDemo,
        user: c.user,
        trang: resolvedTrang,
        duKienDuongDi: c.duKienDuongDi,
        ms: totalMs,
        soLanGoiModel: totalLlmCalls,
        soLanGoiAnthropic: totalAnthropicCalls,
        soLanGoiOllama: totalOllamaCalls,
        soLanRetry: totalRetries,
        soLanGoiEmbed: totalEmbedCalls,
        tokenDauVao: totalInTok,
        tokenDauRa: totalOutTok,
        chiPhiUsd: totalCostUsd,
        doLuatTraLoi: toanBoLuat,
        coldStart: anyColdStart,
        dung: scored.dung,
        lyDo: scored.lyDo,
        kiemTra: scored.kiemTra,
        biLuatBatSai: scored.biLuatBatSai,
        ...(scored.chamTayW03 && { chamTayW03: scored.chamTayW03 }),
        luot: turnRecords,
      })

      const costTag = provider === 'anthropic' ? ` | in=${totalInTok} out=${totalOutTok} ret=${totalRetries} emb=${totalEmbedCalls} $${totalCostUsd.toFixed(5)}` : ''
      const tag = anyColdStart ? ' [COLD]' : toanBoLuat ? ' [LUẬT]' : ` [${provider === 'anthropic' ? 'HAIKU' : 'LLM'}×${totalLlmCalls}]`
      process.stderr.write(`  [Lần ${rep}] ${c.id} ${scored.dung ? 'ĐÚNG' : 'SAI '} | ${totalMs}ms${tag}${costTag} | ${scored.lyDo.slice(0, 90)}\n`)
    }
  }

  const meterFinal = opts.meterUrl ? await fetchMeter<MeterSummaryResponse>(opts.meterUrl, '/_meter/summary') : null

  // Summary metrics
  const allMs = runs.map((r) => r.ms)
  const warmRuns = runs.filter((r) => !r.coldStart)
  const ruleRuns = runs.filter((r) => r.doLuatTraLoi)
  const llmRuns = runs.filter((r) => !r.doLuatTraLoi)
  const llmWarmRuns = runs.filter((r) => !r.doLuatTraLoi && !r.coldStart)
  const allTurns = runs.flatMap((r) => r.luot)
  const ruleTurns = allTurns.filter((t) => t.laLuat)
  const llmTurns = allTurns.filter((t) => !t.laLuat)
  const llmWarmTurns = allTurns.filter((t) => !t.laLuat && !t.coldStart)

  const byCase = cases.map((c) => {
    const rs = runs.filter((r) => r.id === c.id)
    const answers = rs.map((r) => r.luot.map((t) => t.ketQua?.answer?.text ?? '').join(' || '))
    const outcomes = rs.map((r) => r.dung)
    return {
      id: c.id,
      ten: c.ten,
      nhom: c.nhom,
      satDemo: c.satDemo,
      dung: rs.filter((r) => r.dung).length,
      tong: rs.length,
      khacKetQuaDungSai: new Set(outcomes).size > 1,
      khacCauTraLoi: new Set(answers).size > 1,
      ms: statsOf(rs.map((r) => r.ms)),
      soLanGoiModelMoiLan: rs.map((r) => r.soLanGoiModel),
      soLanGoiAnthropicMoiLan: rs.map((r) => r.soLanGoiAnthropic ?? 0),
      soLanRetryMoiLan: rs.map((r) => r.soLanRetry ?? 0),
      soLanGoiEmbedMoiLan: rs.map((r) => r.soLanGoiEmbed ?? 0),
      tokenDauVaoTong: rs.reduce((s, r) => s + (r.tokenDauVao ?? 0), 0),
      tokenDauRaTong: rs.reduce((s, r) => s + (r.tokenDauRa ?? 0), 0),
      chiPhiUsdTong: Math.round(rs.reduce((s, r) => s + (r.chiPhiUsd ?? 0), 0) * 1_000_000) / 1_000_000,
      doLuatMoiLan: rs.map((r) => r.doLuatTraLoi),
      biLuatBatSai: rs.find((r) => r.biLuatBatSai)?.biLuatBatSai ?? null,
    }
  })

  const runsCostUsd = Math.round(runs.reduce((s, r) => s + (r.chiPhiUsd ?? 0), 0) * 1_000_000) / 1_000_000
  const probeCostUsd = connectionProbe?.costUsd ?? 0
  const totalCostUsd = meterFinal?.spentUsd ?? Math.round((runsCostUsd + probeCostUsd) * 1_000_000) / 1_000_000

  const report = {
    meta: {
      ngayChay: new Date().toISOString(),
      gitSha,
      gitBranch,
      appCodeSha: '3e3c5418',
      suiteFile: 'app/eval/tro-ly-web-demo-12.json',
      baseUrl: opts.base,
      provider,
      model: provider === 'anthropic' ? (safeAppEnv.ANTHROPIC_MODEL || 'claude-haiku-5-5') : (safeAppEnv.LLM_MODEL || 'qwen3:4b-instruct'),
      effort: provider === 'anthropic' ? (safeAppEnv.ANTHROPIC_EFFORT || 'low') : null,
      soTinhHuong: cases.length,
      soLanLapHoanTat: new Set(runs.map((r) => r.lan)).size,
      tongSoLuotChay: runs.length,
      tongSoLuotHoi: allTurns.length,
      budgetCapUsd: provider === 'anthropic' ? opts.budgetCapUsd : null,
      stoppedForBudget,
      connectionProbe,
      meterSummary: meterFinal,
      cauHinhApp: safeAppEnv,
      ollama: {
        container: opts.ollamaContainer,
        image: ollamaVersion,
        models: ollamaModels,
        appIpOnNetwork: appIp,
        coldStartReset,
      },
      duLieuDemo: {
        goi: 'doanh-nghiep',
        counts: baselineCounts,
        ekgSyncState: syncState,
        resolvedTasks,
      },
    },
    tongHop: {
      dung: runs.filter((r) => r.dung).length,
      tong: runs.length,
      tyLeDungPct: runs.length ? Math.round((1000 * runs.filter((r) => r.dung).length) / runs.length) / 10 : 0,
      tongLanGoiModel: runs.reduce((s, r) => s + r.soLanGoiModel, 0),
      tongLanGoiAnthropic: runs.reduce((s, r) => s + (r.soLanGoiAnthropic ?? 0), 0) + (connectionProbe?.callCount ?? 0),
      tongLanGoiAnthropicKhongTinhProbe: runs.reduce((s, r) => s + (r.soLanGoiAnthropic ?? 0), 0),
      tongLanGoiOllamaChat: runs.reduce((s, r) => s + (r.soLanGoiOllama ?? 0), 0),
      tongLanRetry: runs.reduce((s, r) => s + (r.soLanRetry ?? 0), 0) + (connectionProbe?.retryCount ?? 0),
      tongLanGoiEmbed: runs.reduce((s, r) => s + r.soLanGoiEmbed, 0),
      tongTokenDauVao: runs.reduce((s, r) => s + (r.tokenDauVao ?? 0), 0) + (connectionProbe?.inputTokens ?? 0),
      tongTokenDauRa: runs.reduce((s, r) => s + (r.tokenDauRa ?? 0), 0) + (connectionProbe?.outputTokens ?? 0),
      tongChiPhiUsd: totalCostUsd,
      chiPhiChayCaUsd: runsCostUsd,
      chiPhiProbeUsd: probeCostUsd,
      soLuotChayDoLuat: ruleRuns.length,
      soLuotChayCoModel: llmRuns.length,
      soLuotChayColdStart: runs.filter((r) => r.coldStart).length,
      soLuotHoiDoLuat: ruleTurns.length,
      soLuotHoiCoModel: llmTurns.length,
      w03ChamTay: {
        dung: runs.filter((r) => r.id === 'W03' && r.chamTayW03?.dungThuCong).length,
        tong: runs.filter((r) => r.id === 'W03').length,
      },
      thoiGianTheoCaMs: {
        tatCa: statsOf(allMs),
        khongTinhColdStart: statsOf(warmRuns.map((r) => r.ms)),
        chiLuat: statsOf(ruleRuns.map((r) => r.ms)),
        chiCoModel: statsOf(llmRuns.map((r) => r.ms)),
        chiCoModelWarm: statsOf(llmWarmRuns.map((r) => r.ms)),
      },
      thoiGianTheoLuotHoiMs: {
        tatCa: statsOf(allTurns.map((t) => t.ms)),
        chiLuat: statsOf(ruleTurns.map((t) => t.ms)),
        chiCoModel: statsOf(llmTurns.map((t) => t.ms)),
        chiCoModelWarm: statsOf(llmWarmTurns.map((t) => t.ms)),
      },
      caKhacKetQuaDungSai: byCase.filter((x) => x.khacKetQuaDungSai).map((x) => x.id),
      caKhacCauTraLoi: byCase.filter((x) => x.khacCauTraLoi).map((x) => x.id),
    },
    theoTinhHuong: byCase,
    chiTiet36Luot: runs,
  }

  mkdirSync(dirname(opts.out), { recursive: true })
  writeFileSync(opts.out, JSON.stringify(report, null, 2), 'utf8')
  process.stderr.write(
    `\nXONG [${provider}]: ${report.tongHop.dung}/${report.tongHop.tong} (${report.tongHop.tyLeDungPct}%), `
    + `LLM=${report.tongHop.tongLanGoiModel} (Anthropic=${report.tongHop.tongLanGoiAnthropic}, retry=${report.tongHop.tongLanRetry}, embed=${report.tongHop.tongLanGoiEmbed}), `
    + `tokens=${report.tongHop.tongTokenDauVao} in / ${report.tongHop.tongTokenDauRa} out, cost=$${report.tongHop.tongChiPhiUsd.toFixed(5)} USD, `
    + `p50=${report.tongHop.thoiGianTheoCaMs.tatCa.p50}ms, p95=${report.tongHop.thoiGianTheoCaMs.tatCa.p95}ms\nĐã lưu: ${opts.out}\n`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
