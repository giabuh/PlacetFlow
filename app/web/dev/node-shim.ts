// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The mock loads server modules in the browser: templates.js reads process.env at load, and the file-size checks count bytes
// with Buffer. Imported first by api.mock.js.
globalThis.process ??= { env: {} }
globalThis.Buffer ??= { byteLength: (s) => new TextEncoder().encode(String(s)).length }
