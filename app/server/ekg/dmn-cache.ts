// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The XML of a deployed decision table, by its pinned key (`<key>__<md5>`). A pinned key names one deployment, so its XML never
// changes and is read once. null when no such decision is deployed (not cached: it may be deployed later).
const enc = encodeURIComponent
// shortcut: one entry per deployed decision for the life of the process; clear the map if deployments ever pile up.
const cache = new Map()

export async function dmnXml(gw, svc, pinnedKey) {
  if (cache.has(pinnedKey)) return cache.get(pinnedKey)
  const found = (await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(pinnedKey)}&latest=true`)).data?.[0]
  if (!found) return null
  const xml = await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(found.deploymentId)}/resourcedata/${enc(found.resourceName)}`, { raw: true })
  cache.set(pinnedKey, xml)
  return xml
}
export const clearDmnCache = () => cache.clear()
