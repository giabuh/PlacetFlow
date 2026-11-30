// SPDX-License-Identifier: Apache-2.0
// The mock loads server modules in the browser: templates.ts reads process.env at load, and the file-size checks count bytes
// with Buffer. Imported first by api.mock.ts.
globalThis.process ??= { env: {} } as NodeJS.Process
globalThis.Buffer ??= { byteLength: (s: unknown) => new TextEncoder().encode(String(s)).length } as unknown as BufferConstructor
