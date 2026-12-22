// SPDX-License-Identifier: Apache-2.0
// Writes the JSON Schemas of docs/schema from the constants the readers use. Run it after changing the package or page format.
import { writeFileSync } from 'node:fs'
import { applicationSchema, pageSchema } from '../../app/server/studio/schema.ts'

for (const [name, schema] of [['application-v3', applicationSchema()], ['page-layout', pageSchema()]] as const) {
  const url = new URL('../../docs/schema/' + name + '.schema.json', import.meta.url)
  writeFileSync(url, JSON.stringify(schema, null, 2) + '\n')
  console.log(url.pathname)
}
