// SPDX-License-Identifier: Apache-2.0
// Which model services cannot be reached right now, so nobody waits for a connection that already failed. A call that could
// not connect marks its address; until a check in the background gets any answer from there, further calls fail at once.
// A slow answer or an HTTP error comes from a service that is there, so neither marks anything.
const CHECK_MS = 15_000
const CHECK_TIMEOUT_MS = 3000
const NO_CONNECTION = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'])

// All of fetch that is needed here, so a caller's own narrower type fits.
type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<unknown>

const down = new Map<string, ReturnType<typeof setTimeout>>()

// fetch and the SDK wrap the socket's error, each in its own way.
function couldNotConnect(e: unknown): boolean {
  for (let x = e as { code?: unknown; cause?: unknown } | null | undefined, i = 0; x && typeof x === 'object' && i < 5; x = x.cause as typeof x, i++) {
    if (NO_CONNECTION.has(x.code as string)) return true
  }
  return false
}

const answers = (url: string, fetchFn: Fetch): Promise<boolean> =>
  fetchFn(url, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) }).then((res) => { (res as Response).body?.cancel?.().catch(() => {}); return true }, () => false)

function mark(url: string, fetchFn: Fetch): void {
  clearTimeout(down.get(url))
  const timer = setTimeout(async () => {
    const back = await answers(url, fetchFn)
    if (down.get(url) !== timer) return
    if (back) down.delete(url)
    else mark(url, fetchFn)
  }, CHECK_MS)
  timer.unref()
  down.set(url, timer)
}

export const isDown = (url: string): boolean => down.has(url)

export async function reaching<T>(url: string, call: () => Promise<T>, fetchFn: Fetch = fetch): Promise<T> {
  if (down.has(url)) throw new Error('the model service could not be reached a moment ago')
  try {
    return await call()
  } catch (e) {
    if (couldNotConnect(e)) mark(url, fetchFn)
    throw e
  }
}

// At startup: the first person to ask does not wait either.
export async function checkNow(url: string, fetchFn: Fetch = fetch): Promise<void> {
  if (!(await answers(url, fetchFn))) mark(url, fetchFn)
}

export function forget(): void {
  for (const timer of down.values()) clearTimeout(timer)
  down.clear()
}
