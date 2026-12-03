// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALLOWED_NOTES, SERVICES, clearStatusCache, createChecks, isAllowedNote, measureStatus, runChecks } from '../status.ts'
import type { CheckResult, CheckSpec, StatusFetch, SystemStatusResponse } from '../types.ts'
import type { AuthUser, gw as gwFn } from '../../infra/platform.ts'
import { buildApp } from '../../index.ts'

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

test('runChecks runs all six service checks in parallel (~100ms each finishes in under 300ms)', async () => {
  const specs = SERVICES.map((s) => ({
    ...s,
    fn: async () => {
      await delay(100)
      return { ok: true }
    },
  }))
  const started = Date.now()
  const rows = await runChecks(specs, { timeoutMs: 1000 })
  const elapsed = Date.now() - started
  assert.ok(elapsed < 300, `expected parallel run under 300ms, took ${elapsed}ms`)
  assert.equal(rows.length, 6)
  assert.deepEqual(rows.map((r) => r.id), ['identity', 'gateway', 'data', 'workflow', 'storage', 'ai'])
  assert.ok(rows.every((r) => r.ok === true && typeof r.ms === 'number' && r.ms >= 80))
})

test('runChecks cuts a hanging check at timeoutMs with ok:false and a Vietnamese note', async () => {
  const specs: CheckSpec[] = [
    { id: 'ai', label: 'AI', fn: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))) },
  ]
  const [row] = await runChecks(specs, { timeoutMs: 120 })
  assert.equal(row.id, 'ai')
  assert.equal(row.ok, false)
  assert.ok(row.ms >= 100 && row.ms < 500, `expected timeout around 120ms, got ${row.ms}ms`)
  assert.equal(typeof row.note, 'string')
  assert.match(row.note!, /Không phản hồi/)
  assert.equal(isAllowedNote(row.note), true)
})

test('runChecks strips unexpected fields and never leaks URLs, stack traces or raw error messages', async () => {
  const secretError = new Error('connect ECONNREFUSED http://keycloak:8080/auth/realms/placetflow secret-key-123')
  const specs: CheckSpec[] = [
    {
      id: 'identity',
      label: 'Định danh (Keycloak)',
      fn: async () => { throw secretError },
    },
    {
      id: 'workflow',
      label: 'Quy trình (Flowable)',
      fn: async () => ({
        ok: true,
        note: 'http://flowable:8080/internal-leak',
        url: 'http://flowable:8080',
        stack: secretError.stack,
        secret: 'top-secret',
      } as CheckResult),
    },
  ]
  const rows = await runChecks(specs, { timeoutMs: 500 })
  const serialized = JSON.stringify(rows)
  assert.equal(serialized.includes('http://'), false)
  assert.equal(serialized.includes('keycloak:8080'), false)
  assert.equal(serialized.includes('flowable:8080'), false)
  assert.equal(serialized.includes('ECONNREFUSED'), false)
  assert.equal(serialized.includes('secret'), false)

  for (const r of rows) {
    for (const k of Object.keys(r)) {
      assert.ok(['id', 'label', 'ok', 'ms', 'note'].includes(k), `unexpected key: ${k}`)
    }
    if (r.note !== undefined) {
      assert.equal(isAllowedNote(r.note), true, `note not in allowlist: ${r.note}`)
    }
  }
  assert.equal(rows[0].ok, false)
  assert.equal(ALLOWED_NOTES.includes(rows[0].note!), true)
})

test('platform checks: gateway answering 200 without a token is reported as ok:false with an explicit note', async () => {
  const fakeFetch: StatusFetch = async (url) => {
    if (String(url).endsWith('/data/')) return { status: 200, ok: true }
    if (String(url).includes('/models')) return { status: 200, ok: true, json: async () => ({ data: [{ id: 'qwen3:4b-instruct' }] }) }
    return { status: 200, ok: true, json: async () => ({}) }
  }
  const fakeGw = async (_tok: string, path: string) => (path.includes('/engine') ? { name: 'default', version: '7.1.0' } : {})
  const checks = createChecks({
    fetch: fakeFetch,
    gw: fakeGw,
    bffToken: async () => 'svc-token',
    env: { LLM_PROVIDER: 'ollama', LLM_MODEL: 'qwen3:4b-instruct' },
  })
  const rows = await runChecks(checks)
  const gwRow = rows.find((r) => r.id === 'gateway')!
  assert.equal(gwRow.ok, false)
  assert.match(gwRow.note!, /200/)
  assert.equal(isAllowedNote(gwRow.note), true)

  const wfRow = rows.find((r) => r.id === 'workflow')!
  assert.equal(wfRow.ok, true)
  assert.equal(wfRow.note, 'Flowable 7.1.0 (default)')
})

test('platform checks: storage is checked through the gateway /storage route with the service token; 401/403 is a fault', async () => {
  const seen: { url: string; auth?: string }[] = []
  const storageFetch = (code: number): StatusFetch => async (url, init) => {
    if (String(url).includes('/storage')) {
      seen.push({ url: String(url), auth: (init?.headers as Record<string, string> | undefined)?.Authorization })
      return { status: code }
    }
    return { status: String(url).endsWith('/data/') ? 401 : 200 }
  }
  const storageRow = async (code: number) => (await runChecks(createChecks({ fetch: storageFetch(code), gw: async () => ({}), bffToken: async () => 'svc',
    env: { GATEWAY_URL: 'http://gw:9080', LLM_PROVIDER: 'anthropic' } }))).find((r) => r.id === 'storage')!
  assert.equal((await storageRow(200)).ok, true)
  assert.deepEqual(seen[0], { url: 'http://gw:9080/storage/', auth: 'Bearer svc' })
  for (const code of [401, 403]) {
    const { ok, note } = await storageRow(code)
    assert.deepEqual([ok, note], [false, 'Cổng trả mã trạng thái bất thường'])
  }
  assert.equal((await storageRow(500)).note, 'Lưu trữ tệp báo lỗi máy chủ')
})

test('platform checks: ollama model loading vs ready, and anthropic key check without calling paid API', async () => {
  let fetchCount = 0
  const missingModelFetch: StatusFetch = async (url) => {
    fetchCount++
    if (String(url).endsWith('/data/')) return { status: 401, ok: false }
    if (String(url).includes('/models')) return { status: 200, ok: true, json: async () => ({ data: [] }) }
    return { status: 200, ok: true }
  }
  const rowsLoading = await runChecks(createChecks({
    fetch: missingModelFetch,
    gw: async () => ({ name: 'default', version: '7.1.0' }),
    bffToken: async () => 'svc',
    env: { LLM_PROVIDER: 'ollama', LLM_MODEL: 'qwen3:4b-instruct' },
  }))
  const aiLoading = rowsLoading.find((r) => r.id === 'ai')!
  assert.equal(aiLoading.ok, false)
  assert.equal(aiLoading.note, 'Đang tải model qwen3:4b-instruct')

  let anthropicFetched = false
  const anthropicFetch: StatusFetch = async (url) => {
    if (String(url).includes('anthropic') || String(url).includes('/models')) anthropicFetched = true
    if (String(url).endsWith('/data/')) return { status: 401, ok: false }
    return { status: 200, ok: true }
  }
  const rowsAnthropic = await runChecks(createChecks({
    fetch: anthropicFetch,
    gw: async () => ({ name: 'default', version: '7.1.0' }),
    bffToken: async () => 'svc',
    env: { LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-test' },
  }))
  const aiAnthropic = rowsAnthropic.find((r) => r.id === 'ai')!
  assert.equal(anthropicFetched, false)
  assert.equal(aiAnthropic.ok, true)
  assert.equal(aiAnthropic.note, 'Cấu hình có khóa, chưa gọi thử')

  const aiOf = async (env: NodeJS.ProcessEnv) => (await runChecks(createChecks({ fetch: anthropicFetch, gw: async () => ({ name: 'default', version: '7.1.0' }), bffToken: async () => 'svc', env })))
    .find((r) => r.id === 'ai')!
  const aiOpenai = await aiOf({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'gpt-x' })
  assert.deepEqual([aiOpenai.ok, aiOpenai.note], [true, 'Cấu hình có khóa, chưa gọi thử'])
  assert.equal((await aiOf({ LLM_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-x' })).note, 'Chưa cấu hình khóa API')
  assert.equal((await aiOf({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test' })).note, 'Chưa cấu hình tên model (OPENAI_MODEL)')
  assert.equal(anthropicFetched, false)
})

test('GET /api/admin/status enforces 401 without token, 403 without quan-tri-he-thong, 200 with 6 services and 5s cache', async () => {
  clearStatusCache()
  let gwCalls = 0
  const fakeFetch: StatusFetch = async (url) => {
    if (String(url).endsWith('/data/')) return { status: 401, ok: false }
    if (String(url).includes('/models')) return { status: 200, ok: true, json: async () => ({ data: [{ id: 'qwen3:4b-instruct' }] }) }
    return { status: 200, ok: true }
  }
  const fakeGw = async (_tok: string, path: string) => {
    if (path === '/data/cau_hinh_to_chuc?select=ten_to_chuc,tu_ngu&id=eq.1') return []
    gwCalls++
    if (path === '/workflow/management/engine') return { name: 'default', version: '7.1.0' }
    return {}
  }
  const users: Record<string, AuthUser> = {
    sv: { id: 'u1', username: '2280600001', name: 'SV', roles: ['sinh-vien'] } as AuthUser,
    ht: { id: 'u2', username: 'qt.hethong', name: 'QT', roles: ['quan-tri-he-thong'] } as AuthUser,
  }
  const app = await buildApp({
    logger: false,
    verifyUser: async (h) => {
      const k = h?.replace('Bearer ', '')
      if (!k || !users[k]) {
        const { HttpError } = await import('../../errors.ts')
        throw new HttpError(401, 'Chưa đăng nhập')
      }
      return users[k]
    },
    bffToken: async () => 'svc',
    gw: fakeGw as typeof gwFn,
    fetch: fakeFetch,
  })

  try {
    const r401 = await app.inject({ method: 'GET', url: '/api/admin/status' })
    assert.equal(r401.statusCode, 401)

    const r403 = await app.inject({ method: 'GET', url: '/api/admin/status', headers: { authorization: 'Bearer sv' } })
    assert.equal(r403.statusCode, 403)
    assert.equal((r403.json() as { message: string }).message, 'Chỉ quản trị hệ thống được dùng chức năng này')

    const r200a = await app.inject({ method: 'GET', url: '/api/admin/status', headers: { authorization: 'Bearer ht' } })
    assert.equal(r200a.statusCode, 200)
    const bodyA = r200a.json() as SystemStatusResponse
    assert.equal(typeof bodyA.checkedAt, 'string')
    assert.deepEqual(bodyA.services.map((s) => s.id), ['identity', 'gateway', 'data', 'workflow', 'storage', 'ai'])
    assert.ok(bodyA.services.every((s) => s.ok === true))
    assert.equal(gwCalls, 3) // /data/, /workflow/management/engine and /data/webhook_trang_thai
    assert.equal(bodyA.webhook.on, false, 'no WEBHOOK_URL: the webhook line says off')

    const r200b = await app.inject({ method: 'GET', url: '/api/admin/status', headers: { authorization: 'Bearer ht' } })
    assert.equal(r200b.statusCode, 200)
    assert.equal((r200b.json() as SystemStatusResponse).checkedAt, bodyA.checkedAt)
    assert.equal(gwCalls, 3, 'second call within 5s must use the cached status')
  } finally {
    await app.close()
  }
})
