// SPDX-License-Identifier: Apache-2.0
// Live health measurements of the six core services for system administrators (GET /api/admin/status), and the webhook line.
// Pure functions with injected dependencies; never imports llm.ts, agent.ts or screening.ts.
import { HttpError } from '../errors.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import * as platform from '../infra/platform.ts'
import { webhookStatus } from '../integrations/webhook.ts'
import type { CheckFn, CheckResult, CheckSpec, HopDenStatus, ServiceId, ServiceSpec, ServiceStatus, StatusDeps, SystemStatusResponse, WebhookStatus } from './types.ts'

export const DEFAULT_TIMEOUT_MS = 3000
export const CACHE_TTL_MS = 5000

export const SERVICES: ServiceSpec[] = [
  { id: 'identity', label: 'Định danh (Keycloak)' },
  { id: 'gateway', label: 'Cổng API (APISIX)' },
  { id: 'data', label: 'Dữ liệu (PostgreSQL + PostgREST)' },
  { id: 'workflow', label: 'Quy trình (Flowable)' },
  { id: 'storage', label: 'Lưu trữ tệp (SeaweedFS)' },
  { id: 'ai', label: 'AI' },
]

export const ALLOWED_NOTES: string[] = [
  'Không phản hồi trong 3 giây',
  'Không phản hồi đúng hạn',
  'Không kết nối được dịch vụ',
  'Không đọc được cấu hình định danh',
  'Cổng trả 200 khi không có token (mất kiểm soát truy cập)',
  'Cổng trả mã trạng thái bất thường',
  'Lưu trữ tệp báo lỗi máy chủ',
  'Cấu hình có khóa, chưa gọi thử',
  'Chưa cấu hình khóa API',
  'Chưa cấu hình tên model (OPENAI_MODEL)',
  'Dịch vụ AI trả mã trạng thái bất thường',
]

const SAFE_TOKEN = /^[0-9A-Za-z._-]{1,32}$/
const SAFE_MODEL = /^[0-9A-Za-z._:-]{1,64}$/
const DYNAMIC_NOTE_PATTERNS = [
  /^Không phản hồi trong \d{1,3} giây$/,
  /^Flowable [0-9A-Za-z._-]{1,32}( \([0-9A-Za-z._-]{1,32}\))?$/,
  /^Model [0-9A-Za-z._:-]{1,64} sẵn sàng$/,
  /^Đang tải model [0-9A-Za-z._:-]{1,64}$/,
]

export function isAllowedNote(note: unknown): note is string {
  if (typeof note !== 'string' || !note) return false
  if (/https?:\/\/|[\\/]/i.test(note)) return false
  if (ALLOWED_NOTES.includes(note)) return true
  return DYNAMIC_NOTE_PATTERNS.some((re) => re.test(note))
}

function timeoutNote(timeoutMs: number): string {
  if (timeoutMs >= 1000 && timeoutMs % 1000 === 0) {
    return `Không phản hồi trong ${timeoutMs / 1000} giây`
  }
  return 'Không phản hồi đúng hạn'
}

export const isSystemAdmin = (roles: unknown): boolean => Array.isArray(roles) && roles.includes(SYSTEM_ADMIN)

export function requireSystemAdmin(user: { roles?: unknown } | null | undefined): void {
  if (!isSystemAdmin(user?.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
}

export async function runChecks(specs: CheckSpec[], { timeoutMs = DEFAULT_TIMEOUT_MS }: { timeoutMs?: number } = {}): Promise<ServiceStatus[]> {
  return Promise.all(specs.map(async ({ id, label, fn }) => {
    const started = Date.now()
    const signal = AbortSignal.timeout(timeoutMs)
    let timer: ReturnType<typeof setTimeout> | undefined
    let timedOut = false
    try {
      const res = await Promise.race<CheckResult | void>([
        Promise.resolve().then(() => fn({ signal })),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true
            reject(new Error('timeout'))
          }, timeoutMs)
        }),
      ])
      const ok = Boolean(res?.ok ?? true)
      const ms = Math.max(0, Date.now() - started)
      const rawNote = res?.note
      const note = isAllowedNote(rawNote) ? rawNote : (!ok ? 'Không kết nối được dịch vụ' : undefined)
      return { id, label, ok, ms, ...(note !== undefined && { note }), ...(res?.off && { off: true as const }) }
    } catch (err) {
      const ms = Math.max(0, Date.now() - started)
      const isAbort = timedOut || signal.aborted || (err as { name?: unknown } | null)?.name === 'TimeoutError' || (err as { name?: unknown } | null)?.name === 'AbortError'
      const note = isAbort ? timeoutNote(timeoutMs) : 'Không kết nối được dịch vụ'
      return { id, label, ok: false, ms, note }
    } finally {
      clearTimeout(timer)
    }
  }))
}

function formatEngineNote(eng: unknown): string | undefined {
  const version = (eng as { version?: unknown } | null)?.version
  const name = (eng as { name?: unknown } | null)?.name
  if (typeof version !== 'string' || !SAFE_TOKEN.test(version)) return undefined
  if (typeof name === 'string' && SAFE_TOKEN.test(name)) return `Flowable ${version} (${name})`
  return `Flowable ${version}`
}

export function createChecks({
  fetch: fetchFn = fetch,
  gw = platform.gw,
  bffToken = platform.bffToken,
  env = process.env,
}: StatusDeps = {}): CheckSpec[] {
  const keycloakUrl = env.KEYCLOAK_URL ?? process.env.KEYCLOAK_URL ?? 'http://keycloak:8080/auth'
  const gatewayUrl = env.GATEWAY_URL ?? process.env.GATEWAY_URL ?? 'http://gateway:9080'
  const s3Url = env.S3_URL ?? process.env.S3_URL ?? `${gatewayUrl}/storage`
  const provider = String(env.LLM_PROVIDER ?? process.env.LLM_PROVIDER ?? 'ollama').toLowerCase()
  const llmUrl = env.LLM_URL ?? process.env.LLM_URL ?? 'http://ollama:11434/v1'
  const rawModel = String(env.LLM_MODEL ?? process.env.LLM_MODEL ?? 'qwen3:4b-instruct')
  const safeModel = SAFE_MODEL.test(rawModel) ? rawModel : 'AI'
  const anthropicKey = String(env.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? '').trim()

  const map: Record<ServiceId, CheckFn> = {
    identity: async ({ signal }) => {
      const res = await fetchFn(`${keycloakUrl}/realms/placetflow/.well-known/openid-configuration`, { signal })
      return res.status === 200
        ? { ok: true }
        : { ok: false, note: 'Không đọc được cấu hình định danh' }
    },
    gateway: async ({ signal }) => {
      const res = await fetchFn(`${gatewayUrl}/data/`, { signal })
      if (res.status === 401) return { ok: true }
      if (res.status === 200) {
        return { ok: false, note: 'Cổng trả 200 khi không có token (mất kiểm soát truy cập)' }
      }
      return { ok: false, note: 'Cổng trả mã trạng thái bất thường' }
    },
    data: async () => {
      await gw(await bffToken(), '/data/')
      return { ok: true }
    },
    workflow: async () => {
      const eng = await gw(await bffToken(), '/workflow/management/engine')
      return { ok: true, note: formatEngineNote(eng) }
    },
    storage: async ({ signal }) => {
      // Through the gateway with the service token: a 401/403 there is a gateway fault, not a healthy store.
      const res = await fetchFn(`${s3Url}/`, { method: 'HEAD', headers: { Authorization: `Bearer ${await bffToken()}` }, signal })
      if (res.status === 401 || res.status === 403) return { ok: false, note: 'Cổng trả mã trạng thái bất thường' }
      return res.status < 500
        ? { ok: true }
        : { ok: false, note: 'Lưu trữ tệp báo lỗi máy chủ' }
    },
    ai: async ({ signal }) => {
      if (provider === 'off') return { ok: true, off: true }
      if (provider === 'anthropic') {
        return anthropicKey
          ? { ok: true, note: 'Cấu hình có khóa, chưa gọi thử' }
          : { ok: false, note: 'Chưa cấu hình khóa API' }
      }
      if (provider === 'openai') {
        if (!String(env.OPENAI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim()) return { ok: false, note: 'Chưa cấu hình khóa API' }
        return String(env.OPENAI_MODEL ?? process.env.OPENAI_MODEL ?? '').trim()
          ? { ok: true, note: 'Cấu hình có khóa, chưa gọi thử' }
          : { ok: false, note: 'Chưa cấu hình tên model (OPENAI_MODEL)' }
      }
      const res = await fetchFn(`${llmUrl}/models`, { signal })
      if (res.status !== 200) {
        return { ok: false, note: 'Dịch vụ AI trả mã trạng thái bất thường' }
      }
      const body = await res.json!().catch(() => ({})) as { data?: unknown; models?: unknown } | null
      const list = body?.data ?? body?.models ?? []
      const ids = Array.isArray(list) ? list.map((m: { id?: unknown; name?: unknown } | null) => String(m?.id ?? m?.name ?? '')) : []
      const baseModel = rawModel.split(':')[0]
      const loaded = ids.some((id) => id === rawModel || id.startsWith(`${rawModel}:`) || id === baseModel)
      if (!loaded) {
        return { ok: false, note: `Đang tải model ${safeModel}` }
      }
      return { ok: true, note: `Model ${safeModel} sẵn sàng` }
    },
  }

  return SERVICES.map((s) => ({ ...s, fn: map[s.id] }))
}

type CachedStatus = Omit<SystemStatusResponse, 'hopDen'>

let cached: CachedStatus | null = null
let cachedUntil = 0
let inFlight: Promise<CachedStatus> | null = null

export function clearStatusCache(): void {
  cached = null
  cachedUntil = 0
  inFlight = null
}

export async function measureStatus(deps: StatusDeps = {}): Promise<SystemStatusResponse> {
  const readHopDen = async (): Promise<HopDenStatus> => (deps.hopDenStatus ? deps.hopDenStatus() : { pending: 0, reconciling: 0, total: 0, oldestAt: null, oldestAgeMs: null, lastRecoveredAt: null })
  const now = Date.now()
  if (cached && now < cachedUntil) return { ...cached, hopDen: await readHopDen() }
  if (inFlight) return { ...(await inFlight), hopDen: await readHopDen() }

  inFlight = (async (): Promise<CachedStatus> => {
    try {
      const [services, webhook] = await Promise.all([runChecks(createChecks(deps), { timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS }),
        webhookStatus({ gw: deps.gw as typeof platform.gw ?? platform.gw, bffToken: deps.bffToken ?? platform.bffToken, env: deps.env ?? process.env }) as Promise<WebhookStatus>])
      const result = { checkedAt: new Date().toISOString(), services, webhook }
      cached = result
      cachedUntil = Date.now() + CACHE_TTL_MS
      return result
    } finally {
      inFlight = null
    }
  })()
  return { ...(await inFlight), hopDen: await readHopDen() }
}
