// SPDX-License-Identifier: Apache-2.0
// Design values live in theme.css only; screens and components use the token classes it generates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const WEB = fileURLToPath(new URL('..', import.meta.url))

function* sources(dir = ROOT) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.(vue|js)$/.test(entry.name) && !entry.name.endsWith('.test.js')) yield [relative(ROOT, path), readFileSync(path, 'utf8')]
  }
  // The two HTML entry pages carry classes too.
  if (dir === ROOT) {
    for (const name of readdirSync(WEB).filter((n) => n.endsWith('.html'))) yield [`../${name}`, readFileSync(join(WEB, name), 'utf8')]
  }
}

// Sizes are steps of 4px; a step above 80 (320px) is a hard-coded width in disguise: add a token instead.
const SIZED = /(?<![\w-])-?(?:w|h|size|min-w|max-w|min-h|max-h|p[xytrbl]?|m[xytrbl]?|gap(?:-[xy])?|inset(?:-[xy])?|top|left|right|bottom|translate-[xy])-(\d+(?:\.\d+)?)(?![\w.])/g

test('templates use theme tokens only', () => {
  for (const [file, text] of sources()) {
    assert.doesNotMatch(text, /#[0-9a-fA-F]{3,8}\b/, `${file}: hex colour`)
    assert.doesNotMatch(text, /\brgba?\(/, `${file}: rgb() colour`)
    assert.doesNotMatch(text, /[a-z]-\[[^\]]+\]/, `${file}: arbitrary Tailwind value`)
    assert.doesNotMatch(text, /[a-z]-\(--[\w-]+\)/, `${file}: CSS variable shorthand bypasses the tokens`)
    for (const [cls, step] of text.matchAll(SIZED)) assert.ok(Number(step) <= 80, `${file}: ${cls} is not a design size`)
  }
})

test('the old stylesheet is gone', () => {
  assert.equal(existsSync(new URL('./style.css', import.meta.url)), false)
})
