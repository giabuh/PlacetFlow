#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Writes app/processes/<key>.bpmn20.xml and <key>.*.dmn from app/processes/specs/<key>.json. The specs are the source;
// the generated files are committed so they can be read and compared, and deployBundled reads them.
// Registry kinds come from the test copy of api.nguon_du_lieu: bytes must not depend on a running database.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { normalizeSpec } from '../app/server/builder/spec-normalize.js'
import { build, packageFiles } from '../app/server/builder/build.js'
import { SOURCES } from '../app/test/support/test-sources.js'

const dir = new URL('../app/processes/', import.meta.url)
for (const file of readdirSync(new URL('specs/', dir)).filter((f) => f.endsWith('.json'))) {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`specs/${file}`, dir), 'utf8')))
  for (const { name, xml } of packageFiles(spec.key, build(spec, SOURCES))) writeFileSync(new URL(name, dir), xml)
}
