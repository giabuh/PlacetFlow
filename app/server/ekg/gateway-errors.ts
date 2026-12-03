// SPDX-License-Identifier: Apache-2.0
import { HttpError } from '../errors.ts'

// PostgREST reports our SQL's own "bad input" (errcode 22023) in the gateway detail.
export const badInput = (e: unknown): boolean => /"code":\s*"22023"/.test(String((e as { detail?: unknown } | null | undefined)?.detail ?? ''))

// Our own 4xx pass. A gateway error (gw always sets `detail`) or anything unexpected becomes the house 502 with `down` as
// its message; with `bad`, the SQL's 22023 is the caller's mistake instead: a 400 with that fixed message.
export async function orDown<T>(down: string, fn: () => Promise<T> | T, bad?: string): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof HttpError && e.status < 500 && !e.detail) throw e
    if (e instanceof HttpError && e.status === 429) throw e // the gateway's rate limit (gw): "busy, try again" says more than down
    if (bad && badInput(e)) throw new HttpError(400, bad)
    throw Object.assign(new HttpError(502, down), { detail: (e as { detail?: unknown; message?: string }).detail ?? (e as { message?: string }).message })
  }
}
