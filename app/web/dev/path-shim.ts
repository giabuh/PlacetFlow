// SPDX-License-Identifier: Apache-2.0
// node:path for server modules the mock loads in the browser (org/demo.ts, reached through org/config.ts); only join is used.
export const join = (...parts: string[]): string => parts.join('/')
