// SPDX-License-Identifier: Apache-2.0
// The XML of a deployed decision table, by its pinned key (`<key>__<md5>`). A pinned key names one deployment, so its XML never
// changes and is read once. null when no such decision is deployed (not cached: it may be deployed later).
import type { GwClient } from './types.ts'

const enc = encodeURIComponent
// shortcut: one entry per deployed decision for the life of the process; clear the map if deployments ever pile up.
const cache = new Map<string, string>()

export async function dmnXml(gw: GwClient, svc: string, pinnedKey: string): Promise<string | null> {
  if (cache.has(pinnedKey)) return cache.get(pinnedKey)!
  const found = (await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(pinnedKey)}&latest=true`) as { data?: Array<{ deploymentId: string; resourceName: string }> }).data?.[0]
  if (!found) return null
  const xml = await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(found.deploymentId)}/resourcedata/${enc(found.resourceName)}`, { raw: true }) as string
  cache.set(pinnedKey, xml)
  return xml
}
export const clearDmnCache = (): void => cache.clear()
