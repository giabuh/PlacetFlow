// SPDX-License-Identifier: Apache-2.0
// Durable outbox & recovery loop for decision black box seals (api.hop_den).
// Why local durable spool instead of only a Postgres outbox: when /data/* fails with 503 (e.g. APISIX rate limit or PostgREST
// outage) right after Flowable commits a task, writing a Postgres outbox over /data/* would fail with the same 503.
// Two-phase flow:
//   1) stage(payload) writes an attempt-scoped staging file BEFORE Flowable complete (failing staging stops Flowable complete).
//   2) Flowable complete atomically stores attemptId in task-local variable `hopDenAttemptId` on THAT exact task_id, so
//      reconciliation never relies on username, file order, or process-level variables overwritten on later loop rounds.
//   3) Definitive 4xx/conflict rejects discard only that attemptId; uncertain Flowable failures (502/503/504/network drop)
//      immediately mark the attempt `reconciling` so it is visible in operational status and reconciled via Flowable history.
//   4) Reconciliation never auto-discards while Flowable history is missing or endTime is null: it keeps the snapshot in
//      `reconciling` with increasing backoff, surfaces its age, warns on repeated misses, and discards ONLY on definitive
//      evidence (task cancelled or another hopDenAttemptId won that exact task_id).
//   5) api.ghi_hop_den is idempotent by task_id, so retrying after a lost response produces exactly one hop_den row and one ledger line.
import { randomUUID } from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  GwClient,
  HopDenFlushResult,
  HopDenOutbox,
  HopDenPayload,
  HopDenPendingItem,
  HopDenSpoolEntry,
  HopDenSpoolRecord,
  HopDenStatus,
  HopDenStore,
  LogFnLike,
  LogLike,
} from './types.ts'

export const ATTEMPT_VAR = 'hopDenAttemptId'
const TICK_MS = 10_000
const STAGING_GRACE_MS = 30_000
const WARN_VERIFY_MISSES = 3
const RETRY_SEC = [5, 15, 30, 60, 120, 300]
const enc = encodeURIComponent

export const retryDelaySec = (attempts: number): number => RETRY_SEC[Math.min(Math.max(attempts, 1), RETRY_SEC.length) - 1]
const pendingKey = (taskId: string): string => `pending-${Buffer.from(String(taskId), 'utf8').toString('base64url')}.json`
const stageKey = (attemptId: string): string => `stage-${String(attemptId).replace(/[^a-zA-Z0-9_-]/g, '_')}.json`

type OutboxLog = LogLike & {
  info: LogFnLike
  warn: LogFnLike
  error: LogFnLike
}

type WinningAttemptVerdict =
  | { state: 'cancelled' }
  | { state: 'not-completed'; reason: 'history-open' | 'history-missing' }
  | { state: 'attempt-missing' }
  | { state: 'completed'; attemptId: string }

type HistoricVarItem = {
  variable?: { name?: unknown; value?: unknown }
  name?: unknown
  value?: unknown
}

// Safe summary for internal bookkeeping only; never exposes URLs or secrets.
function sanitizeError(err: unknown): string {
  const detail = String((err as { detail?: unknown } | null | undefined)?.detail ?? '')
  const status = detail.match(/-> (\d{3})\b/)?.[1]
  if (status) return `HTTP ${status}`
  if ((err as { status?: unknown } | null | undefined)?.status) return `HTTP ${(err as { status: unknown }).status}`
  return String((err as { code?: unknown; name?: unknown } | null | undefined)?.code || (err as { name?: unknown } | null | undefined)?.name || 'error').slice(0, 60)
}

export function createFileStore(dir: string, log: LogLike = console): HopDenStore {
  let ensured = false
  async function ensure(): Promise<void> {
    if (ensured) return
    await mkdir(dir, { recursive: true })
    ensured = true
  }
  async function write(name: string, value: HopDenSpoolRecord): Promise<void> {
    await ensure()
    const target = join(dir, name)
    const tmp = join(dir, `.${name}.${process.pid}.${randomUUID()}.tmp`)
    const fh = await open(tmp, 'w')
    try {
      await fh.writeFile(JSON.stringify(value), 'utf8')
      await fh.sync()
    } finally {
      await fh.close()
    }
    await rename(tmp, target)
  }
  async function remove(name: string): Promise<void> {
    try {
      await unlink(join(dir, name))
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') throw e
    }
  }
  async function list(): Promise<HopDenSpoolEntry[]> {
    let files: string[]
    try {
      files = await readdir(dir)
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return []
      throw e
    }
    const entries: HopDenSpoolEntry[] = []
    for (const name of files) {
      if (!name.endsWith('.json') || name.startsWith('.')) continue
      if (!name.startsWith('pending-') && !name.startsWith('stage-')) continue
      try {
        const raw = await readFile(join(dir, name), 'utf8')
        const parsed = JSON.parse(raw) as HopDenSpoolRecord | null
        if (parsed && parsed.payload?.task_id) entries.push({ name, ...parsed })
      } catch (err) {
        log.error?.({ err, file: name }, 'decision black box spool file unreadable')
      }
    }
    return entries.sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt) || String(a.taskId).localeCompare(String(b.taskId)))
  }
  return { write, remove, list }
}

export function createMemoryStore(): HopDenStore {
  const map = new Map<string, HopDenSpoolRecord>()
  return {
    async write(name: string, value: HopDenSpoolRecord): Promise<void> { map.set(name, structuredClone(value)) },
    async remove(name: string): Promise<void> { map.delete(name) },
    async list(): Promise<HopDenSpoolEntry[]> {
      return [...map.entries()]
        .map(([name, v]) => ({ name, ...structuredClone(v) }))
        .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt) || String(a.taskId).localeCompare(String(b.taskId)))
    },
  }
}

function extractAttemptVar(vars: unknown): string | null {
  if (!Array.isArray(vars)) return null
  for (const item of vars as HistoricVarItem[]) {
    const v = item?.variable ?? item
    if (v?.name === ATTEMPT_VAR && typeof v.value === 'string' && v.value) return v.value
  }
  return null
}

export function createHopDenOutbox({
  gw,
  bffToken,
  log = console,
  dir,
  store,
  now = Date.now,
  tickMs = TICK_MS,
  stagingGraceMs = STAGING_GRACE_MS,
  warnVerifyMisses = WARN_VERIFY_MISSES,
}: {
  gw: GwClient
  bffToken: () => Promise<string>
  log?: OutboxLog
  dir?: string
  store?: HopDenStore
  now?: () => number
  tickMs?: number
  stagingGraceMs?: number
  warnVerifyMisses?: number
}): HopDenOutbox {
  const backend = store ?? (dir ? createFileStore(dir, log) : createMemoryStore())
  const iso = (ms: number): string => new Date(ms).toISOString()
  const nowIso = (): string => iso(now())
  // Tracks attempts currently in-flight inside THIS process during Flowable complete.
  // Any staging file on disk whose attemptId is NOT in this set (e.g. after a restart) is immediately visible as reconciling.
  const inFlight = new Set<string>()
  let timer: ReturnType<typeof setInterval> | null = null
  let busy = false
  let lastRecoveredAt: string | null = null

  async function stage(payload: HopDenPayload, { capturedAt }: { capturedAt?: string } = {}): Promise<string> {
    const attemptId = randomUUID()
    const ts = capturedAt ?? iso(now())
    await backend.write(stageKey(attemptId), {
      v: 1,
      stage: 'staging',
      attemptId,
      taskId: payload.task_id,
      capturedAt: ts,
      attempts: 0,
      verifyMisses: 0,
      nextTry: iso(now()),
      lastError: null,
      payload,
    })
    inFlight.add(attemptId)
    return attemptId
  }

  async function discard(attemptId: string | null | undefined): Promise<void> {
    if (!attemptId) return
    inFlight.delete(attemptId)
    await backend.remove(stageKey(attemptId))
  }

  // Called when Flowable complete failed with an uncertain error (502/503/504/network reset):
  // keeps the staged snapshot and marks it immediately visible as awaiting reconciliation.
  async function markReconciling(attemptId: string | null | undefined, err: unknown): Promise<void> {
    if (!attemptId) return
    inFlight.delete(attemptId)
    const name = stageKey(attemptId)
    const entries = await backend.list()
    const found = entries.find((e) => e.name === name)
    if (!found) return
    await backend.write(name, {
      v: 1,
      stage: 'reconciling',
      attemptId: found.attemptId,
      taskId: found.taskId,
      capturedAt: found.capturedAt,
      attempts: found.attempts ?? 0,
      verifyMisses: found.verifyMisses ?? 0,
      nextTry: iso(now()),
      lastError: sanitizeError(err),
      payload: found.payload,
    })
  }

  async function confirm(attemptId: string | null | undefined, payload: HopDenPayload, capturedAt = iso(now())): Promise<void> {
    if (attemptId) inFlight.delete(attemptId)
    const ts = iso(now())
    await backend.write(pendingKey(payload.task_id), {
      v: 1,
      stage: 'pending',
      attemptId: attemptId ?? null,
      taskId: payload.task_id,
      capturedAt,
      attempts: 0,
      verifyMisses: 0,
      nextTry: ts,
      lastError: null,
      payload,
    })
    if (attemptId) await backend.remove(stageKey(attemptId)).catch(() => {})
  }

  // Immediate best-effort write right after Flowable complete. Preserves the exact log message on failure and keeps
  // the confirmed pending file intact for background/startup recovery.
  async function deliverNow(svc: string, payload: HopDenPayload, capturedAt = iso(now()), attemptId: string | null = null): Promise<{ ok: true; res: unknown } | { ok: false; err: unknown }> {
    try {
      const res = await gw(svc, '/data/rpc/ghi_hop_den', { method: 'POST', body: { p: payload } })
      await backend.remove(pendingKey(payload.task_id)).catch(() => {})
      return { ok: true, res }
    } catch (err) {
      log.error({ err, task: payload.task_id, processInstanceId: payload.process_instance_id }, 'decision black box not recorded')
      const nextTry = iso(now() + retryDelaySec(1) * 1000)
      await backend.write(pendingKey(payload.task_id), {
        v: 1,
        stage: 'pending',
        attemptId,
        taskId: payload.task_id,
        capturedAt,
        attempts: 1,
        verifyMisses: 0,
        nextTry,
        lastError: sanitizeError(err),
        payload,
      }).catch((spoolErr) => log.error({ err: spoolErr, task: payload.task_id }, 'decision black box spool update failed'))
      return { ok: false, err }
    }
  }

  // Reads Flowable's historic record strictly for THIS taskId along with its task-local hopDenAttemptId.
  // Never infers the winning click from username, file sort order, or process-level variables.
  async function readWinningAttempt(svc: string, entry: HopDenSpoolEntry): Promise<WinningAttemptVerdict> {
    const res = await gw(svc, `/workflow/history/historic-task-instances?taskId=${enc(entry.taskId)}&includeTaskLocalVariables=true`) as { data?: Array<{ deleteReason?: string | null; endTime?: string | null; variables?: unknown }> } | null
    const hist = res?.data?.[0] ?? null
    if (hist?.deleteReason) return { state: 'cancelled' }
    if (!hist || !hist.endTime) return { state: 'not-completed', reason: hist ? 'history-open' : 'history-missing' }
    let attemptId = extractAttemptVar(hist.variables)
    if (!attemptId) {
      const varsRes = await gw(svc, `/workflow/history/historic-variable-instances?taskId=${enc(entry.taskId)}`) as { data?: unknown } | null
      attemptId = extractAttemptVar(varsRes?.data)
    }
    if (!attemptId) return { state: 'attempt-missing' }
    return { state: 'completed', attemptId }
  }

  async function saveReconciling(entry: HopDenSpoolEntry, patch: { attempts?: number; verifyMisses?: number; nextTry?: string; lastError?: string | null }): Promise<void> {
    await backend.write(entry.name, {
      v: 1,
      stage: 'reconciling',
      attemptId: entry.attemptId,
      taskId: entry.taskId,
      capturedAt: entry.capturedAt,
      attempts: patch.attempts ?? entry.attempts ?? 0,
      verifyMisses: patch.verifyMisses ?? entry.verifyMisses ?? 0,
      nextTry: patch.nextTry ?? iso(now()),
      lastError: patch.lastError ?? entry.lastError ?? null,
      payload: entry.payload,
    })
  }

  async function resolveStaged(entry: HopDenSpoolEntry, svc: string, pendingIds: Set<string>, checkCache: Map<string, WinningAttemptVerdict>): Promise<HopDenSpoolEntry | null> {
    if (pendingIds.has(entry.taskId)) {
      await backend.remove(entry.name)
      return null
    }
    let verdict: WinningAttemptVerdict
    try {
      if (!checkCache.has(entry.taskId)) checkCache.set(entry.taskId, await readWinningAttempt(svc, entry))
      verdict = checkCache.get(entry.taskId)!
    } catch (e) {
      // Transient Flowable/gateway failure: never discard, never consume a verify miss.
      const attempts = (entry.attempts ?? 0) + 1
      const nextTry = iso(now() + retryDelaySec(attempts) * 1000)
      log.warn({ err: e, task: entry.taskId, attemptId: entry.attemptId }, 'decision black box stage verification deferred')
      await saveReconciling(entry, { attempts, nextTry, lastError: sanitizeError(e) }).catch(() => {})
      return null
    }

    if (verdict.state === 'cancelled') {
      await backend.remove(entry.name)
      return null
    }

    if (verdict.state === 'not-completed') {
      // Never auto-discard while history is missing or endTime is null: keep in reconciling with
      // increasing backoff so operators see the snapshot age and warnings. Only definitive evidence
      // (cancelled task or another winning hopDenAttemptId) discards a staged snapshot.
      const verifyMisses = (entry.verifyMisses ?? 0) + 1
      const attempts = (entry.attempts ?? 0) + 1
      const nextTry = iso(now() + retryDelaySec(attempts) * 1000)
      const capturedMs = Date.parse(entry.capturedAt)
      const ageMs = Number.isFinite(capturedMs) ? Math.max(0, now() - capturedMs) : 0
      if (verifyMisses >= warnVerifyMisses) {
        log.warn(
          { task: entry.taskId, attemptId: entry.attemptId, verifyMisses, capturedAt: entry.capturedAt, ageMs, nextTry },
          'decision black box task still not completed in history; keeping in reconciling for operator review',
        )
      }
      await saveReconciling(entry, { attempts, verifyMisses, nextTry, lastError: verdict.reason ?? 'history-pending' })
      return null
    }

    if (verdict.state === 'attempt-missing') {
      // Completed task has no visible hopDenAttemptId yet: defer rather than guessing by username or file order.
      const attempts = (entry.attempts ?? 0) + 1
      const verifyMisses = (entry.verifyMisses ?? 0) + 1
      const nextTry = iso(now() + retryDelaySec(attempts) * 1000)
      log.warn({ task: entry.taskId, attemptId: entry.attemptId, verifyMisses }, 'decision black box winning attempt id not visible')
      await saveReconciling(entry, { attempts, verifyMisses, nextTry, lastError: 'attempt-id-missing' })
      return null
    }

    // verdict.state === 'completed' with an authoritative task-local winning attemptId
    if (verdict.attemptId !== entry.attemptId) {
      // Another click won this task: discard this losing snapshot immediately.
      await backend.remove(entry.name)
      return null
    }

    const promoted: HopDenSpoolRecord = {
      v: 1,
      stage: 'pending',
      attemptId: entry.attemptId,
      taskId: entry.taskId,
      capturedAt: entry.capturedAt,
      attempts: 0,
      verifyMisses: 0,
      nextTry: iso(now()),
      lastError: null,
      payload: entry.payload,
    }
    await backend.write(pendingKey(entry.taskId), promoted)
    await backend.remove(entry.name)
    pendingIds.add(entry.taskId)
    return { name: pendingKey(entry.taskId), ...promoted }
  }

  async function flush({ force = false, onStartup = false }: { force?: boolean; onStartup?: boolean } = {}): Promise<HopDenFlushResult> {
    if (busy) return { recovered: 0, skipped: true }
    busy = true
    let recovered = 0
    try {
      const entries = await backend.list()
      if (!entries.length) return { recovered: 0, remaining: 0, reconciling: 0 }
      const pending = entries.filter((e) => e.stage === 'pending')
      const staged = entries.filter((e) => e.stage === 'staging' || e.stage === 'reconciling')
      const pendingIds = new Set(pending.map((e) => e.taskId))
      const checkCache = new Map<string, WinningAttemptVerdict>()
      let svc: string | null = null
      const token = async (): Promise<string> => (svc ??= await bffToken())

      for (const s of staged) {
        if (s.stage === 'staging' && inFlight.has(s.attemptId as string)) continue
        const age = now() - Date.parse(s.capturedAt)
        if (s.stage === 'staging' && !onStartup && !force && Number.isFinite(age) && age < stagingGraceMs) continue
        const dueAt = Date.parse(s.nextTry)
        if (s.stage === 'reconciling' && !force && !onStartup && Number.isFinite(dueAt) && dueAt > now()) continue
        try {
          const promoted = await resolveStaged(s, await token(), pendingIds, checkCache)
          if (promoted) pending.push(promoted)
        } catch (err) {
          log.warn({ err, task: s.taskId, attemptId: s.attemptId }, 'decision black box stage recovery failed')
        }
      }

      for (const item of pending) {
        const dueAt = Date.parse(item.nextTry)
        if (!force && !onStartup && Number.isFinite(dueAt) && dueAt > now()) continue
        try {
          const res = await gw(await token(), '/data/rpc/ghi_hop_den', { method: 'POST', body: { p: item.payload } }) as { seq?: number } | null
          await backend.remove(item.name)
          lastRecoveredAt = iso(now())
          recovered++
          log.info({ task: item.taskId, processInstanceId: item.payload.process_instance_id, seq: res?.seq ?? null }, 'decision black box recovered')
        } catch (err) {
          const attempts = (item.attempts ?? 0) + 1
          const nextTry = iso(now() + retryDelaySec(attempts) * 1000)
          log.warn({ err, task: item.taskId, processInstanceId: item.payload.process_instance_id, attempts, nextTry }, 'decision black box retry failed')
          await backend.write(item.name, {
            v: 1,
            stage: 'pending',
            attemptId: item.attemptId ?? null,
            taskId: item.taskId,
            capturedAt: item.capturedAt,
            attempts,
            verifyMisses: 0,
            nextTry,
            lastError: sanitizeError(err),
            payload: item.payload,
          }).catch((spoolErr) => log.error({ err: spoolErr, task: item.taskId }, 'decision black box spool update failed'))
        }
      }
      const after = await status()
      return { recovered, remaining: after.pending, reconciling: after.reconciling }
    } finally {
      busy = false
    }
  }

  function isAwaitingEntry(e: HopDenSpoolEntry): boolean {
    if (e.stage === 'pending' || e.stage === 'reconciling') return true
    if (e.stage === 'staging') {
      if (!inFlight.has(e.attemptId as string)) return true
      const age = now() - Date.parse(e.capturedAt)
      return Number.isFinite(age) && age >= stagingGraceMs
    }
    return false
  }

  async function listPending(): Promise<HopDenPendingItem[]> {
    const entries = await backend.list()
    const cur = now()
    return entries
      .filter(isAwaitingEntry)
      .map((e) => {
        const capturedMs = Date.parse(e.capturedAt)
        return {
          taskId: e.taskId,
          attemptId: e.attemptId ?? null,
          processInstanceId: e.payload.process_instance_id,
          processKey: e.payload.quy_trinh,
          decision: e.payload.quyet_dinh,
          by: e.payload.nguoi,
          capturedAt: e.capturedAt,
          ageMs: Number.isFinite(capturedMs) ? Math.max(0, cur - capturedMs) : 0,
          attempts: e.attempts ?? 0,
          verifyMisses: e.verifyMisses ?? 0,
          nextTry: e.nextTry,
          stage: e.stage === 'pending' ? 'pending' : 'reconciling',
        }
      })
  }

  async function status(): Promise<HopDenStatus> {
    const items = await listPending()
    const pending = items.filter((i) => i.stage === 'pending').length
    const reconciling = items.filter((i) => i.stage === 'reconciling').length
    return {
      pending,
      reconciling,
      total: pending + reconciling,
      oldestAt: items[0]?.capturedAt ?? null,
      oldestAgeMs: items[0]?.ageMs ?? null,
      lastRecoveredAt,
    }
  }

  async function tick(): Promise<void> {
    try {
      await flush()
    } catch (err) {
      log.warn({ err }, 'decision black box recovery tick failed')
    }
  }

  function start(): void {
    if (timer) return
    status().then((s) => {
      if (s.total > 0) log.warn({ pending: s.pending, reconciling: s.reconciling, oldestAt: s.oldestAt }, 'decision black box has seals awaiting recovery')
    }).catch(() => {})
    flush({ onStartup: true }).catch((err) => log.warn({ err }, 'decision black box startup recovery failed'))
    timer = setInterval(tick, tickMs)
    timer.unref?.()
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  return { nowIso, stage, discard, markReconciling, confirm, deliverNow, flush, listPending, status, tick, start, stop }
}
