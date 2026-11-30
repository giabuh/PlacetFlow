// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { HttpError } from '../errors.ts'

// PostgREST reports our SQL's own "bad input" (errcode 22023) in the gateway detail.
export const badInput = (e) => /"code":\s*"22023"/.test(String(e?.detail ?? ''))

// Our own 4xx pass. A gateway error (gw always sets `detail`) or anything unexpected becomes the house 502 with `down` as
// its message; with `bad`, the SQL's 22023 is the caller's mistake instead: a 400 with that fixed message.
export async function orDown(down, fn, bad) {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof HttpError && e.status < 500 && !e.detail) throw e
    if (bad && badInput(e)) throw new HttpError(400, bad)
    throw Object.assign(new HttpError(502, down), { detail: e.detail ?? e.message })
  }
}
