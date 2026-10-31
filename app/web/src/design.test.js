// SPDX-License-Identifier: Apache-2.0
// Design values live in theme.css only; screens and components use the token classes it generates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('.', import.meta.url))

function* sources(dir = ROOT) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.(vue|js)$/.test(entry.name) && !entry.name.endsWith('.test.js')) yield [relative(ROOT, path), readFileSync(path, 'utf8')]
  }
}

test('templates use theme tokens only', () => {
  for (const [file, text] of sources()) {
    assert.doesNotMatch(text, /#[0-9a-fA-F]{3,8}\b/, `${file}: hex colour`)
    assert.doesNotMatch(text, /\brgba?\(/, `${file}: rgb() colour`)
    assert.doesNotMatch(text, /[a-z]-\[[^\]]+\]/, `${file}: arbitrary Tailwind value`)
  }
})

test('the old stylesheet is gone', () => {
  assert.equal(existsSync(new URL('./style.css', import.meta.url)), false)
})
