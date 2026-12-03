// SPDX-License-Identifier: Apache-2.0
// The bundled sample processes as canvas templates: a list, and one package read by id (never by path).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseXml, byTag, NS } from '../workflow/bpmn.ts'
import type { CanvasReadPackage, CanvasTemplateItem } from './types.ts'

const EXT = '.bpmn20.xml'

export function listTemplates(dir: string): CanvasTemplateItem[] {
  return readdirSync(dir).filter((f) => f.endsWith(EXT)).map((f) => {
    const proc = (byTag(parseXml(readFileSync(join(dir, f), 'utf8')), NS.bpmn, 'process') as Element[])[0]
    const doc = proc?.getElementsByTagNameNS(NS.bpmn, 'documentation')[0]
    return { id: f.slice(0, -EXT.length), name: proc?.getAttribute('name') ?? '', description: doc?.textContent!.trim() ?? '' }
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

// The id is only ever matched against the listing, so it reaches a path only as a file stem found there.
export function readTemplate(dir: string, id: unknown): CanvasReadPackage | null {
  if (typeof id !== 'string' || !listTemplates(dir).some((t) => t.id === id)) return null
  const own = new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.[^.]+\\.dmn$`) // one segment: "a.b" never takes a.b.x's tables
  const dmns = readdirSync(dir).filter((f) => own.test(f))
    .map((name) => ({ name, xml: readFileSync(join(dir, name), 'utf8') }))
  return { bpmn: readFileSync(join(dir, id + EXT), 'utf8'), dmns }
}
