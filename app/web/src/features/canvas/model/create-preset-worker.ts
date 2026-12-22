// SPDX-License-Identifier: Apache-2.0
export function createPresetWorker() {
  return new Worker(new URL('./preset-worker.ts', import.meta.url), { type: 'module' })
}
