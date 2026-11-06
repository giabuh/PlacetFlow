#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Writes <dir>/<key>.bpmn20.xml and <key>.*.dmn from <dir>/specs/<key>.json, for app/processes/ or the directories given
// (a pack's processes/, e.g. app/goi/doanh-nghiep/processes). The specs are the source;
// the generated files are committed so they can be read and compared, and deployBundled reads them.
// Registry kinds come from the test copy of api.nguon_du_lieu: bytes must not depend on a running database.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { normalizeSpec } from '../app/server/builder/spec-normalize.js'
import { build, packageFiles } from '../app/server/builder/build.js'
import { validateSpec } from '../app/server/builder/spec.js'
import { availableTemplates } from '../app/server/workflow/templates.js'
import { SOURCES } from '../app/test/support/test-sources.js'
import { pathToFileURL } from 'node:url'

const dirs = process.argv.length > 2 ? process.argv.slice(2).map((d) => pathToFileURL(d.endsWith('/') ? d : `${d}/`)) : [new URL('../app/processes/', import.meta.url)]
for (const dir of dirs) {
  for (const file of readdirSync(new URL('specs/', dir)).filter((f) => f.endsWith('.json'))) {
    const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`specs/${file}`, dir), 'utf8')))
    // A spec the designer would refuse must not reach a committed BPMN either.
    const errors = validateSpec(spec, { sources: SOURCES, templates: availableTemplates(true) })
    if (errors.length) throw new Error(`${file}: ${errors.map((e) => `${e.field}: ${e.message}`).join('; ')}`)
    for (const { name, xml } of packageFiles(spec.key, build(spec, SOURCES))) writeFileSync(new URL(name, dir), xml)
  }
}
