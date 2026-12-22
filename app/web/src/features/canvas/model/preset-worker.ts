// SPDX-License-Identifier: Apache-2.0
// This worker is trusted application code. It only receives a declaration string.
import { parsePreset } from './preset.ts'

self.onmessage = (event:MessageEvent<string>) => {
  try { self.postMessage(parsePreset(event.data)) }
  catch { self.postMessage({error:true}) }
}
