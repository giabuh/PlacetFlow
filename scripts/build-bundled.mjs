#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Usage: node scripts/build-bundled.mjs [dir]   dir defaults to app/processes/ (the school); the enterprise is app/processes/doanh-nghiep/.
// Writes <dir>/<key>.bpmn20.xml and <key>.*.dmn from <dir>/specs/<key>.json. The specs are the source;
// the generated files are committed so they can be read and compared, and deployBundled reads them.
// A spec may have `<key>.meanings.json` beside it (`{fieldId: meaning}`). These are the knowledge graph's field meanings, which the
// frozen spec format does not carry, and they go into the BPMN.
// Registry kinds come from the test copy of api.nguon_du_lieu: bytes must not depend on a running database.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { normalizeSpec } from '../app/server/builder/spec-normalize.js'
import { build, packageFiles } from '../app/server/builder/build.js'
import { formatMeanings, withMeanings } from '../app/server/workflow/meanings.js'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { SOURCES } from '../app/test/support/test-sources.js'

const dir = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + '/') : new URL('../app/processes/', import.meta.url)
for (const file of readdirSync(new URL('specs/', dir)).filter((f) => /^[a-z0-9-]+\.json$/.test(f))) {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`specs/${file}`, dir), 'utf8')))
  const sidecar = new URL(`specs/${spec.key}.meanings.json`, dir)
  const meant = existsSync(sidecar) ? JSON.parse(readFileSync(sidecar, 'utf8')) : {}
  const meanings = formatMeanings(spec.fields.map((f) => ({ id: f.id, meaning: meant[f.id] })))
  for (const { name, xml } of packageFiles(spec.key, build(spec, SOURCES))) writeFileSync(new URL(name, dir), name.endsWith('.bpmn20.xml') ? withMeanings(xml, meanings) : xml)
}
