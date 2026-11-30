// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const dir = new URL('../../../../platform/keycloak/themes/placetflow/login/', import.meta.url)
const skip = existsSync(dir) ? false : 'platform/ is outside the Docker build context'
const read: (url: URL) => string = url => readFileSync(url, 'utf8')
const tokens: (css: string) => Record<string, string> = css => Object.fromEntries([...css.matchAll(/(--(?:color|radius|shadow|text)-[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))

test('login theme tokens match theme.css', { skip }, () => {
  const theme = read(new URL('../theme.css', import.meta.url))
  const shared = tokens(theme.slice(theme.indexOf('@theme {'), theme.indexOf('\n}', theme.indexOf('@theme {'))))
  const css = read(new URL('resources/css/placetflow.css', dir))
  const root = css.match(/:root\s*{([^}]*)}/)![1]
  const ours = tokens(root)
  assert.ok(Object.keys(shared).length > 10, 'theme.css token parse found too few tokens')
  for (const name of ['--color-paper', '--color-ink', '--color-ash', '--color-blue', '--color-red']) assert.ok(name in ours, `placetflow.css lacks ${name}`)
  for (const [name, value] of Object.entries(ours)) if (name in shared) assert.equal(value, shared[name], name)
})

test('theme keeps the parent styles', { skip }, () => {
  const props = read(new URL('theme.properties', dir))
  assert.match(props, /^parent=keycloak\.v2$/m)
  assert.match(props, /^styles=.*css\/placetflow\.css$/m)
  assert.match(props, /^styles=css\/styles\.css /m)
})
