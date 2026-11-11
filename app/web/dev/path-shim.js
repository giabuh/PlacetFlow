// SPDX-License-Identifier: Apache-2.0
// node:path for server modules the mock loads in the browser (org/demo.js, reached through org/config.js); only join is used.
export const join = (...parts) => parts.join('/')
