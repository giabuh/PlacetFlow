// SPDX-License-Identifier: Apache-2.0
// The app routes on the hash (core/router.ts), so a link to an element of the page (href="#f-x") would be read as an
// unknown page and send the user to the app portal. Such a link must handle its click itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('..', import.meta.url))
const vueFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? vueFiles(join(dir, e.name)) : e.name.endsWith('.vue') ? [join(dir, e.name)] : []))

test('an in-page link (href="#…" that is not a route) handles its own click', () => {
  const bad = []
  for (const file of vueFiles(SRC)) {
    for (const tag of readFileSync(file, 'utf8').match(/<a\b[^>]*>/g) ?? []) {
      const inPage = /\shref="#(?!\/)/.test(tag) || /:href="`#(?!\/)/.test(tag)
      if (inPage && !/@click\.prevent/.test(tag)) bad.push(`${file.slice(SRC.length)}: ${tag}`)
    }
  }
  assert.deepEqual(bad, [])
})
