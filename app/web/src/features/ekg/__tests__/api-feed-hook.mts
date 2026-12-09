// SPDX-License-Identifier: Apache-2.0
// A module hook for a test that must feed a component's own api() calls: core/api.ts becomes a function that calls
// globalThis.__api (the test sets it). Register it after dev/mount-sfc.mts, whose own hook would otherwise answer first.
import type { LoadHook } from 'node:module'

export const load: LoadHook = (url, context, next) => {
  if (url.endsWith('/web/src/core/api.ts')) {
    return Promise.resolve({ format: 'module', shortCircuit: true,
      source: 'export const kc = {}; export const api = (...a) => globalThis.__api(...a); export const stream = async () => { throw new Error("no stream") }' })
  }
  return next(url, context)
}
