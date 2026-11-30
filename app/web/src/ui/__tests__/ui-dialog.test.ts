// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// UiDialog teleports, so a server render shows nothing; the template's class strings are checked instead.
const src = readFileSync(new URL('../UiDialog.vue', import.meta.url), 'utf8')
const tag = (re) => src.match(re)?.[0] ?? ''

test('a tall dialog is capped at the screen, its body scrolls and its footer stays outside the body', () => {
  assert.match(tag(/<form [^>]*>/s), /\bmax-h-dialog\b.*\bflex-col\b|\bflex-col\b.*\bmax-h-dialog\b/s)
  assert.match(tag(/<div class="[^"]*p-5\.5">/), /\boverflow-y-auto\b.*\bmin-h-0\b|\bmin-h-0\b.*\boverflow-y-auto\b/)
  const body = src.indexOf('overflow-y-auto')
  const footer = src.indexOf('border-t border-ash')
  assert.ok(footer > body && src.slice(body, footer).includes('<slot />') && src.slice(body, footer).includes('</div>'))
})
