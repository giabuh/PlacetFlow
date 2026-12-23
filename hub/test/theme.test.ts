// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const block = (css: string, start: string) => css.slice(css.indexOf(start), css.indexOf('\n}\n', css.indexOf(start)))

test('the hub looks like the app: same tokens, same base styles', () => {
  const app = read('../../app/web/src/theme.css'), hub = read('../src/web/theme.css')
  for (const start of ['@theme {', '@layer base {']) assert.equal(block(hub, start), block(app, start), `copy the "${start}" block of app/web/src/theme.css into hub/src/web/theme.css`)
})
