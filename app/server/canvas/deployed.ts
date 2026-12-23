// SPDX-License-Identifier: Apache-2.0
// The decision tables a deployed process runs with, read back from the engine: the canvas opens a process with them, and the
// administration list asks with them whether the canvas could change it.
import { NS, byTag } from '../workflow/bpmn.ts'
import type { GwOptions } from '../infra/platform.ts'
import type { CanvasDmnFile } from './types.ts'

const enc = encodeURIComponent
type Read = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

// missing: keys the engine did not answer for.
export async function deployedTables(gw: Read, svc: string, doc: Document, log: { warn: (o: object, m: string) => void }): Promise<{ dmns: CanvasDmnFile[]; missing: string[] }> {
  const keys = [...new Set((byTag(doc, NS.flowable, 'string') as Element[]).filter((s) => (s.parentNode as Element).getAttribute('name') === 'decisionTableReferenceKey')
    .map((s) => s.textContent!.trim()))]
  const missing: string[] = []
  const files = new Map<string, CanvasDmnFile | null>() // "<deploymentId>\n<resourceName>" -> { name, xml } | null, one read per resource
  for (const key of keys) {
    try {
      const found = ((await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(key)}`)) as { data?: { deploymentId: string; resourceName: string }[] }).data?.[0]
      if (!found) { missing.push(key); continue }
      const id = `${found.deploymentId}\n${found.resourceName}`
      if (!files.has(id)) {
        files.set(id, null)
        const xml = await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(found.deploymentId)}/resourcedata/${enc(found.resourceName)}`, { raw: true }) as string
        files.set(id, { name: found.resourceName, xml })
      }
      if (!files.get(id)) missing.push(key)
    } catch (err) {
      log.warn({ err, detail: (err as { detail?: unknown }).detail, key }, 'deployed decision unavailable')
      missing.push(key)
    }
  }
  return { dmns: [...files.values()].filter(Boolean) as CanvasDmnFile[], missing }
}
