#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Passive local metering proxy & pure telemetry helpers for Anthropic Messages API benchmarking.
// Forwards requests transparently to upstream (default https://api.anthropic.com) WITHOUT altering request/response bodies
// and WITHOUT ever logging API keys, prompts, or assistant text. Records only HTTP status, latency, model ID,
// SDK retry header (x-stainless-retry-count), token usage counts, and computed USD cost against a hard budget cap.
import { createServer } from 'node:http'
import type { IncomingMessage, Server } from 'node:http'
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type MeterPricing = {
  inputPerM: number
  outputPerM: number
  cacheWritePerM: number
  cacheReadPerM: number
}

export type TokenUsage = {
  input_tokens?: number
  inputTokens?: number
  output_tokens?: number
  outputTokens?: number
  cache_creation_input_tokens?: number
  cacheCreationTokens?: number
  cache_read_input_tokens?: number
  cacheReadTokens?: number
}

export type AnthropicEvent = {
  seq?: number | null
  ts?: string | null
  kind?: string
  status?: number | null
  durationMs?: number | null
  model?: string | null
  stopReason?: string | null
  retryCountHeader?: number
  isRetry?: boolean
  blockedByCap?: boolean
  inputTokens?: number
  outputTokens?: number
  cacheCreationTokens?: number
  cacheReadTokens?: number
  usage?: TokenUsage
  costUsd?: number
  spentUsd?: number
  spentUsdAfter?: number
  projectedNextUsd?: number
  capUsd?: number
  errorType?: string
}

export type AnthropicCallSummary = {
  seq: number | null
  ts: string | null
  kind: string
  status: number | null
  durationMs: number | null
  model: string | null
  stopReason: string | null
  retryCountHeader: number
  isRetry: boolean
  inputTokens: number
  outputTokens: number
  cacheCreationTokens: number
  cacheReadTokens: number
  costUsd: number
  errorType?: string
}

export type AnthropicEventsSummary = {
  callCount: number
  succeededCount: number
  retryCount: number
  errorCount: number
  blockedByCapCount: number
  inputTokens: number
  outputTokens: number
  cacheCreationTokens: number
  cacheReadTokens: number
  costUsd: number
  calls: AnthropicCallSummary[]
}

export type MeterServerOptions = {
  port?: number
  host?: string
  upstream?: string
  capUsd?: number
  logFile?: string
  pricing?: MeterPricing
}

// Default reference pricing for Claude Haiku tier (USD per 1M tokens).
// Overridable via env (METER_INPUT_PER_M, METER_OUTPUT_PER_M, METER_CACHE_WRITE_PER_M, METER_CACHE_READ_PER_M).
export const DEFAULT_PRICING: MeterPricing = {
  inputPerM: 1.0,
  outputPerM: 5.0,
  cacheWritePerM: 1.25,
  cacheReadPerM: 0.10,
}

export function pricingFromEnv(env: Record<string, string | undefined> = process.env): MeterPricing {
  const num = (k: string, fallback: number): number => {
    const v = Number(env[k])
    return Number.isFinite(v) && v >= 0 ? v : fallback
  }
  return {
    inputPerM: num('METER_INPUT_PER_M', DEFAULT_PRICING.inputPerM),
    outputPerM: num('METER_OUTPUT_PER_M', DEFAULT_PRICING.outputPerM),
    cacheWritePerM: num('METER_CACHE_WRITE_PER_M', DEFAULT_PRICING.cacheWritePerM),
    cacheReadPerM: num('METER_CACHE_READ_PER_M', DEFAULT_PRICING.cacheReadPerM),
  }
}

export function estimateCostUsd(usage: TokenUsage = {}, pricing: MeterPricing = DEFAULT_PRICING): number {
  const input = Number(usage?.input_tokens ?? usage?.inputTokens ?? 0) || 0
  const output = Number(usage?.output_tokens ?? usage?.outputTokens ?? 0) || 0
  const cacheWrite = Number(usage?.cache_creation_input_tokens ?? usage?.cacheCreationTokens ?? 0) || 0
  const cacheRead = Number(usage?.cache_read_input_tokens ?? usage?.cacheReadTokens ?? 0) || 0
  const usd = (input * pricing.inputPerM
    + output * pricing.outputPerM
    + cacheWrite * pricing.cacheWritePerM
    + cacheRead * pricing.cacheReadPerM) / 1_000_000
  return Math.round(usd * 1_000_000) / 1_000_000
}

export function wouldExceedCap({ spentUsd = 0, projectedNextUsd = 0, capUsd = 0.5 }: { spentUsd?: number; projectedNextUsd?: number; capUsd?: number }): boolean {
  if (!Number.isFinite(capUsd) || capUsd <= 0) return false
  return Number(spentUsd) + Number(projectedNextUsd) > Number(capUsd) + 1e-9
}

export function summarizeAnthropicEvents(events: AnthropicEvent[] = [], pricing: MeterPricing = DEFAULT_PRICING): AnthropicEventsSummary {
  const calls: AnthropicCallSummary[] = []
  let succeededCount = 0
  let retryCount = 0
  let errorCount = 0
  let blockedByCapCount = 0
  let inputTokens = 0
  let outputTokens = 0
  let cacheCreationTokens = 0
  let cacheReadTokens = 0
  let costUsd = 0

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue
    if (ev.blockedByCap) {
      blockedByCapCount++
      continue
    }
    const retryHeader = Number(ev.retryCountHeader ?? 0) || 0
    const isRetry = Boolean(ev.isRetry ?? retryHeader > 0)
    const inTok = Number(ev.inputTokens ?? ev.usage?.input_tokens ?? 0) || 0
    const outTok = Number(ev.outputTokens ?? ev.usage?.output_tokens ?? 0) || 0
    const cwTok = Number(ev.cacheCreationTokens ?? ev.usage?.cache_creation_input_tokens ?? 0) || 0
    const crTok = Number(ev.cacheReadTokens ?? ev.usage?.cache_read_input_tokens ?? 0) || 0
    const evCost = Number.isFinite(ev.costUsd)
      ? ev.costUsd!
      : estimateCostUsd({ inputTokens: inTok, outputTokens: outTok, cacheCreationTokens: cwTok, cacheReadTokens: crTok }, pricing)

    if ((ev.status as number) >= 200 && (ev.status as number) < 300) succeededCount++
    else errorCount++
    if (isRetry) retryCount++

    inputTokens += inTok
    outputTokens += outTok
    cacheCreationTokens += cwTok
    cacheReadTokens += crTok
    costUsd += evCost

    calls.push({
      seq: ev.seq ?? null,
      ts: ev.ts ?? null,
      kind: ev.kind ?? 'messages',
      status: ev.status ?? null,
      durationMs: ev.durationMs ?? null,
      model: ev.model ?? null,
      stopReason: ev.stopReason ?? null,
      retryCountHeader: retryHeader,
      isRetry,
      inputTokens: inTok,
      outputTokens: outTok,
      cacheCreationTokens: cwTok,
      cacheReadTokens: crTok,
      costUsd: Math.round(evCost * 1_000_000) / 1_000_000,
      ...(ev.errorType && { errorType: ev.errorType }),
    })
  }

  return {
    callCount: calls.length,
    succeededCount,
    retryCount,
    errorCount,
    blockedByCapCount,
    inputTokens,
    outputTokens,
    cacheCreationTokens,
    cacheReadTokens,
    costUsd: Math.round(costUsd * 1_000_000) / 1_000_000,
    calls,
  }
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => resolveBody(Buffer.concat(chunks)))
    req.on('error', rejectBody)
  })
}

export function startMeterServer({
  port = Number(process.env.METER_PORT || 8787),
  host = process.env.METER_HOST || '0.0.0.0',
  upstream = (process.env.UPSTREAM_ANTHROPIC_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  capUsd = Number(process.env.BUDGET_CAP_USD || 0.5),
  logFile = process.env.METER_LOG || '',
  pricing = pricingFromEnv(),
}: MeterServerOptions = {}): Promise<Server> {
  const events: AnthropicEvent[] = []
  let seq = 0
  let spentUsd = 0
  let maxObservedCallUsd = 0

  function record(ev: AnthropicEvent): void {
    events.push(ev)
    if (logFile) {
      try {
        mkdirSync(dirname(logFile), { recursive: true })
        appendFileSync(logFile, `${JSON.stringify(ev)}\n`, 'utf8')
      } catch {}
    }
  }

  // Conservative projection for the incoming call before forwarding upstream.
  function projectCallUsd(rawBody: Buffer): number {
    const approxInTok = Math.max(1000, Math.ceil(rawBody.length / 2.2))
    const approxOutTok = 800
    const bySize = estimateCostUsd({ inputTokens: approxInTok, outputTokens: approxOutTok }, pricing)
    return Math.max(bySize, maxObservedCallUsd, 0.008)
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost')

    if (req.method === 'GET' && url.pathname === '/_meter/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({ ok: true, capUsd, spentUsd: Math.round(spentUsd * 1_000_000) / 1_000_000, events: events.length }))
    }

    if (req.method === 'GET' && url.pathname === '/_meter/events') {
      const since = Number(url.searchParams.get('since') || 0)
      const slice = events.filter((e) => (e.seq ?? 0) > since)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({
        latestSeq: seq,
        capUsd,
        spentUsd: Math.round(spentUsd * 1_000_000) / 1_000_000,
        pricing,
        events: slice,
      }))
    }

    if (req.method === 'GET' && url.pathname === '/_meter/summary') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({
        latestSeq: seq,
        capUsd,
        spentUsd: Math.round(spentUsd * 1_000_000) / 1_000_000,
        remainingUsd: Math.round(Math.max(0, capUsd - spentUsd) * 1_000_000) / 1_000_000,
        pricing,
        summary: summarizeAnthropicEvents(events, pricing),
      }))
    }

    // Transparent forward to upstream Anthropic API
    const rawBody = req.method === 'GET' || req.method === 'HEAD' ? Buffer.alloc(0) : await readBody(req)
    const retryCountHeader = Number(req.headers['x-stainless-retry-count'] ?? 0) || 0
    const isRetry = retryCountHeader > 0
    const kind = url.searchParams.get('probe') === '1' || req.headers['x-meter-kind'] === 'probe' ? 'probe' : 'messages'
    const projectedNextUsd = projectCallUsd(rawBody)

    if (wouldExceedCap({ spentUsd, projectedNextUsd, capUsd })) {
      const blockedEv: AnthropicEvent = {
        seq: ++seq,
        ts: new Date().toISOString(),
        kind,
        status: 402,
        durationMs: 0,
        retryCountHeader,
        isRetry,
        blockedByCap: true,
        spentUsd: Math.round(spentUsd * 1_000_000) / 1_000_000,
        projectedNextUsd,
        capUsd,
        errorType: 'budget_cap_exceeded',
      }
      record(blockedEv)
      res.writeHead(402, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({
        type: 'error',
        error: {
          type: 'budget_cap_exceeded',
          message: `Budget cap $${capUsd.toFixed(2)} would be exceeded (spent $${spentUsd.toFixed(4)}, projected next $${projectedNextUsd.toFixed(4)})`,
        },
      }))
    }

    const fwdHeaders: Record<string, string | string[]> = {}
    for (const [k, v] of Object.entries(req.headers)) {
      const lk = k.toLowerCase()
      if (['host', 'connection', 'content-length', 'accept-encoding', 'x-meter-kind'].includes(lk)) continue
      if (v !== undefined) fwdHeaders[k] = v
    }

    const upstreamPath = `${upstream}${url.pathname}${url.search}`
    const t0 = performance.now()
    let status = 502
    let respText = ''
    let respContentType = 'application/json'
    let errorType: string | null = null
    let model: string | null = null
    let stopReason: string | null = null
    let usage: TokenUsage = {}

    try {
      const up = await fetch(upstreamPath, {
        method: req.method,
        headers: fwdHeaders as HeadersInit,
        ...(rawBody.length ? { body: rawBody as unknown as BodyInit } : {}),
        signal: AbortSignal.timeout(55_000),
      })
      status = up.status
      respContentType = up.headers.get('content-type') || 'application/json'
      respText = await up.text()
      try {
        const parsed = JSON.parse(respText) as { model?: string; stop_reason?: string; usage?: TokenUsage; error?: { type?: string } }
        model = parsed?.model ?? null
        stopReason = parsed?.stop_reason ?? null
        usage = parsed?.usage ?? {}
        if (parsed?.error?.type) errorType = parsed.error.type
      } catch {}
    } catch (err) {
      status = 502
      errorType = (err as Error)?.name || 'upstream_fetch_error'
      respText = JSON.stringify({ type: 'error', error: { type: errorType, message: 'Meter proxy upstream error' } })
    }

    const durationMs = Math.round(performance.now() - t0)
    const callCost = estimateCostUsd(usage, pricing)
    spentUsd += callCost
    if (callCost > maxObservedCallUsd) maxObservedCallUsd = callCost

    const ev: AnthropicEvent = {
      seq: ++seq,
      ts: new Date().toISOString(),
      kind,
      status,
      durationMs,
      model,
      stopReason,
      retryCountHeader,
      isRetry,
      inputTokens: Number(usage?.input_tokens ?? 0) || 0,
      outputTokens: Number(usage?.output_tokens ?? 0) || 0,
      cacheCreationTokens: Number(usage?.cache_creation_input_tokens ?? 0) || 0,
      cacheReadTokens: Number(usage?.cache_read_input_tokens ?? 0) || 0,
      costUsd: callCost,
      spentUsdAfter: Math.round(spentUsd * 1_000_000) / 1_000_000,
      ...(errorType && { errorType }),
    }
    record(ev)

    res.writeHead(status, { 'Content-Type': respContentType })
    res.end(respText)
  })

  return new Promise((resolveSrv) => {
    server.listen(port, host, () => {
      process.stderr.write(`[anthropic-meter] listening on http://${host}:${port} -> ${upstream} (cap=$${capUsd.toFixed(2)} USD)\n`)
      resolveSrv(server)
    })
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startMeterServer()
}
