// SPDX-License-Identifier: Apache-2.0
// Unit tests for web assistant evaluation metering (Anthropic calls, input/output tokens, retries, local embeddings,
// budget cap guard, and shared W03 manual rubric) using synthetic/mock telemetry only (zero paid calls).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { inspectOllamaDelta, summarizeTurnTelemetry, scoreW03Manual } from '../tro-ly-web-demo.ts'
import { DEFAULT_PRICING, estimateCostUsd, startMeterServer, summarizeAnthropicEvents, wouldExceedCap } from '../anthropic-meter.ts'
import type { AnthropicEventsSummary } from '../anthropic-meter.ts'

test('câu do luật trả lời có 0 lượt gọi Anthropic, 0 token, 0 retry và 0 embedding', () => {
  const ollamaBefore = { stdout: ['[GIN] 2026/11/23 - 16:00:00 | 200 | 1.2s | 172.19.0.4 | POST "/v1/chat/completions"'], stderr: [] }
  const ollamaAfter = { stdout: [...ollamaBefore.stdout], stderr: [] }
  const ollamaDelta = inspectOllamaDelta(ollamaBefore, ollamaAfter, '172.19.0.4')

  const t = summarizeTurnTelemetry({
    provider: 'anthropic',
    ollamaDelta,
    anthropicEvents: [],
    pricing: DEFAULT_PRICING,
  })

  assert.equal(t.laLuat, true)
  assert.equal(t.soLanGoiModel, 0)
  assert.equal(t.soLanGoiAnthropic, 0)
  assert.equal(t.soLanGoiOllama, 0)
  assert.equal(t.soLanRetry, 0)
  assert.equal(t.soLanGoiEmbed, 0)
  assert.equal(t.tokenDauVao, 0)
  assert.equal(t.tokenDauRa, 0)
  assert.equal(t.chiPhiUsd, 0)
})

test('câu qua Haiku có 1 lượt gọi dù log Ollama không có chat (và vẫn đếm riêng embedding local)', () => {
  const ollamaBefore = { stdout: [], stderr: [] }
  // Ollama logs contain ONLY a local embedding call and ZERO /v1/chat/completions lines.
  const ollamaAfter = {
    stdout: ['[GIN] 2026/11/23 - 16:10:01 | 200 |   88.5ms |      172.19.0.4 | POST     "/api/embed"'],
    stderr: [],
  }
  const ollamaDelta = inspectOllamaDelta(ollamaBefore, ollamaAfter, '172.19.0.4')
  assert.equal(ollamaDelta.llmCallCount, 0)
  assert.equal(ollamaDelta.embedCallCount, 1)

  const anthropicEvents = [
    {
      seq: 1,
      ts: '2026-11-23T16:10:01.000Z',
      kind: 'messages',
      status: 200,
      durationMs: 1420,
      model: 'claude-haiku-5-5',
      stopReason: 'tool_use',
      retryCountHeader: 0,
      isRetry: false,
      inputTokens: 2100,
      outputTokens: 340,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
    },
  ]

  const t = summarizeTurnTelemetry({
    provider: 'anthropic',
    ollamaDelta,
    anthropicEvents,
    pricing: DEFAULT_PRICING,
  })

  assert.equal(t.laLuat, false)
  assert.equal(t.soLanGoiModel, 1)
  assert.equal(t.soLanGoiAnthropic, 1)
  assert.equal(t.soLanGoiOllama, 0)
  assert.equal(t.soLanRetry, 0)
  assert.equal(t.soLanGoiEmbed, 1)
  assert.equal(t.tokenDauVao, 2100)
  assert.equal(t.tokenDauRa, 340)
  assert.equal(t.chiPhiUsd, estimateCostUsd({ inputTokens: 2100, outputTokens: 340 }, DEFAULT_PRICING))
  assert.ok(t.chiPhiUsd > 0)
})

test('đếm đúng SDK retry, token và chặn trước lượt có thể vượt trần 0,50 USD (tính cả probe + retry)', () => {
  const events = [
    { seq: 1, kind: 'probe', status: 200, durationMs: 400, model: 'claude-haiku-5-5', retryCountHeader: 0, inputTokens: 20, outputTokens: 5 },
    { seq: 2, kind: 'messages', status: 529, durationMs: 310, model: null, retryCountHeader: 0, inputTokens: 0, outputTokens: 0, errorType: 'overloaded_error' },
    { seq: 3, kind: 'messages', status: 200, durationMs: 1800, model: 'claude-haiku-5-5', retryCountHeader: 1, inputTokens: 3000, outputTokens: 500 },
    { seq: 4, kind: 'messages', status: 402, blockedByCap: true, errorType: 'budget_cap_exceeded' },
  ]
  const s = summarizeAnthropicEvents(events, DEFAULT_PRICING)
  assert.equal(s.callCount, 3)
  assert.equal(s.succeededCount, 2)
  assert.equal(s.errorCount, 1)
  assert.equal(s.retryCount, 1)
  assert.equal(s.blockedByCapCount, 1)
  assert.equal(s.inputTokens, 3020)
  assert.equal(s.outputTokens, 505)

  assert.equal(wouldExceedCap({ spentUsd: 0.48, projectedNextUsd: 0.03, capUsd: 0.50 }), true)
  assert.equal(wouldExceedCap({ spentUsd: 0.45, projectedNextUsd: 0.04, capUsd: 0.50 }), false)
})

test('chấm tay W03 phân biệt rõ câu chỉ lặp lại đề bài với câu giải thích đủ hai vế Hợp lệ và Tác động Cao', () => {
  // Mirrors Ollama W03 Run 3: explains 2 Cao factors with citations, but only echoes "Hồ sơ Hợp lệ..."
  const echoOnly = scoreW03Manual({
    ms: 19907,
    ketQua: {
      answer: {
        by: 'ai',
        text: 'Hồ sơ Hợp lệ nhưng tác động Cao do có 17/18 đề nghị tương tự trong 12 tháng bị từ chối hoặc phải bổ sung; đồng thời trong 14 ngày có 4 đề nghị khác cộng lại 38.000.000 đ vượt ngưỡng 30.000.000 đ.',
      },
      citations: [{ key: 'trang:yeu-to:precedent.similar' }, { key: 'trang:yeu-to:anomaly.split' }],
    },
  })
  assert.equal(echoOnly.explainsValid, false)
  assert.equal(echoOnly.dungThuCong, false)
  assert.equal(echoOnly.fastForDemo, false)

  // Full explanation of BOTH halves + 2 Cao factors + >=2 citations + fast latency
  const fullBoth = scoreW03Manual({
    ms: 4200,
    ketQua: {
      answer: {
        by: 'ai',
        text: 'Hồ sơ được đánh giá Hợp lệ vì đủ điều kiện theo luật của quy trình và AI sàng lọc không thấy điểm bất thường về nội dung. Tuy nhiên, tác động ở mức Cao vì nếu duyệt Ngân sách Kho vận 2026 đã dùng 90% (363.400.000 đ trên 400.000.000 đ), 17/18 đề nghị tương tự bị từ chối hoặc phải bổ sung, và có 4 đề nghị khác trong 14 ngày cộng lại 38.000.000 đ vượt ngưỡng 30.000.000 đ.',
      },
      citations: [{ key: 'trang:ai' }, { key: 'trang:ngan-sach' }, { key: 'trang:yeu-to:precedent.similar' }],
    },
  })
  assert.equal(fullBoth.explainsValid, true)
  assert.equal(fullBoth.factorCount, 3)
  assert.equal(fullBoth.dungThuCong, true)
  assert.equal(fullBoth.fastForDemo, true)
})

test('proxy đo Anthropic (dữ liệu giả): đếm đúng lượt gọi, token, retry và chặn trước khi vượt trần', async () => {
  let upstreamHits = 0
  const upstream = createServer((req, res) => {
    upstreamHits++
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        id: `msg_mock_${upstreamHits}`,
        model: 'claude-haiku-5-5',
        stop_reason: 'tool_use',
        usage: { input_tokens: 4000, output_tokens: 1000 },
        content: [{ type: 'tool_use', id: 'tu_1', name: 'tra_loi', input: {} }],
      }))
    })
  })
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r))
  const upPort = (upstream.address() as AddressInfo).port
  // Each mock call costs (4000*1 + 1000*5)/1e6 = $0.009; cap=$0.025 allows 2 calls ($0.018) and blocks the 3rd BEFORE hitting upstream.
  const meter = await startMeterServer({
    port: 0,
    host: '127.0.0.1',
    upstream: `http://127.0.0.1:${upPort}`,
    capUsd: 0.025,
    pricing: DEFAULT_PRICING,
  })
  const mPort = (meter.address() as AddressInfo).port
  const base = `http://127.0.0.1:${mPort}`

  try {
    // 1st call (normal)
    const r1 = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'mock-key', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi' }] }),
    })
    assert.equal(r1.status, 200)

    // 2nd call (simulated SDK retry header)
    const r2 = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'mock-key', 'anthropic-version': '2023-06-01', 'x-stainless-retry-count': '1' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi retry' }] }),
    })
    assert.equal(r2.status, 200)

    // 3rd call must be blocked BEFORE reaching upstream ($0.018 + projected >= $0.009 > $0.025)
    const r3 = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'mock-key', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'blocked' }] }),
    })
    assert.equal(r3.status, 402)
    assert.equal(upstreamHits, 2)

    const summary = await fetch(`${base}/_meter/summary`).then((r) => r.json()) as { summary: AnthropicEventsSummary; spentUsd: number }
    assert.equal(summary.summary.callCount, 2)
    assert.equal(summary.summary.retryCount, 1)
    assert.equal(summary.summary.blockedByCapCount, 1)
    assert.equal(summary.summary.inputTokens, 8000)
    assert.equal(summary.summary.outputTokens, 2000)
    assert.equal(summary.spentUsd, 0.018)
  } finally {
    await new Promise<Error | undefined>((r) => meter.close(r))
    await new Promise<Error | undefined>((r) => upstream.close(r))
  }
})
