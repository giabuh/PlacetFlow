#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Usage: node scripts/build-bundled.mts [dir...]   dir defaults to app/processes/ (the school); the enterprise sample is
// app/processes/doanh-nghiep/, a pack's is its processes/ (e.g. app/goi/doanh-nghiep/processes).
// Writes <dir>/<key>.bpmn20.xml and <key>.*.dmn from <dir>/specs/<key>.json. The specs are the source;
// the generated files are committed so they can be read and compared, and deployBundled reads them.
// A process drawn on the canvas instead (one the frozen spec format cannot hold, such as a write block) is its graph,
// <dir>/canvas/<key>.json, written to <dir>/<key>.bpmn20.xml the way the canvas deploys it.
// A spec may have `<key>.meanings.json` beside it (`{fieldId: meaning}`), the knowledge graph's field meanings, and `<key>.hints.json`
// (`{fieldId: hint}`), what people read under a field. The frozen spec format carries neither; they go into the BPMN.
// Registry kinds come from the test copy of api.nguon_du_lieu: bytes must not depend on a running database.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { normalizeSpec } from '../app/server/builder/spec-normalize.ts'
import { build, packageFiles } from '../app/server/builder/build.ts'
import { validateSpec } from '../app/server/builder/spec.ts'
import { availableTemplates } from '../app/server/workflow/templates.ts'
import { formatMeanings, withHints, withMeanings } from '../app/server/workflow/meanings.ts'
import { graphToPackage } from '../app/server/canvas/write.ts'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { ENTERPRISE_SOURCES as SOURCES } from '../app/test/support/test-sources.ts'

const dirs = process.argv.length > 2 ? process.argv.slice(2).map((d) => pathToFileURL(resolve(d) + '/')) : [new URL('../app/processes/', import.meta.url)]
for (const dir of dirs) {
  // <key>.meanings.json and <key>.hints.json beside a spec are its sidecars, not specs.
  // A pack may hold only processes drawn on the canvas: then it has no specs/ folder.
  for (const file of (existsSync(new URL('specs/', dir)) ? readdirSync(new URL('specs/', dir)) : []).filter((f) => /^[a-z0-9-]+\.json$/.test(f))) {
    const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`specs/${file}`, dir), 'utf8')))
    // A spec the designer would refuse must not reach a committed BPMN either.
    const errors = validateSpec(spec, { sources: SOURCES, templates: availableTemplates(true) })
    if (errors.length) throw new Error(`${file}: ${errors.map((e) => `${e.field}: ${e.message}`).join('; ')}`)
    const beside = (kind: string): Record<string, string> => { const at = new URL(`specs/${spec.key}.${kind}.json`, dir); return existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : {} }
    const meant = beside('meanings'), hints = beside('hints')
    const meanings = formatMeanings(spec.fields.map((f) => ({ id: f.id, meaning: meant[f.id] })))
    for (const { name, xml } of packageFiles(spec.key, build(spec, SOURCES))) writeFileSync(new URL(name, dir), name.endsWith('.bpmn20.xml') ? withHints(withMeanings(xml, meanings), hints) : xml)
  }
  const drawn = new URL('canvas/', dir)
  for (const file of existsSync(drawn) ? readdirSync(drawn).filter((f) => /^[a-z0-9-]+\.json$/.test(f)) : []) {
    const pkg = graphToPackage(JSON.parse(readFileSync(new URL(file, drawn), 'utf8')), { sources: SOURCES })
    writeFileSync(new URL(`${pkg.key}.bpmn20.xml`, dir), pkg.bpmn)
    for (const [name, xml] of Object.entries(pkg.dmns)) writeFileSync(new URL(`${pkg.key}.${name}.dmn`, dir), xml)
  }
}
