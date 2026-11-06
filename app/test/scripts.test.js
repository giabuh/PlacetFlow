// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const rootPath = fileURLToPath(root)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

const SCRIPTS = ['scripts/up.sh', 'scripts/reset-demo.sh']

test('up.sh and reset-demo.sh carry SPDX headers, LF line endings, strict mode and executable git permissions', { skip }, () => {
  for (const rel of SCRIPTS) {
    assert.equal(existsSync(new URL(rel, root)), true, `missing script: ${rel}`)
    const text = read(rel)
    assert.equal(text.includes('\r'), false, `${rel} contains CR characters`)
    const lines = text.split('\n')
    // REUSE-IgnoreStart
    assert.equal(lines[1], '# SPDX-License-Identifier: Apache-2.0', `${rel} must have SPDX header on line 2`)
    // REUSE-IgnoreEnd
    assert.match(text, /^set -euo pipefail$/m, `${rel} must enable set -euo pipefail`)
    const ls = execFileSync('git', ['ls-files', '-s', rel], { cwd: rootPath, encoding: 'utf8' }).trim()
    assert.match(ls, /^100755\s/, `${rel} must be tracked with mode 100755 in git (got "${ls}")`)
  }
})

test('up.sh and reset-demo.sh never remove or overwrite .env and never print secret values', { skip }, () => {
  for (const rel of SCRIPTS) {
    const codeLines = read(rel)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
    for (const line of codeLines) {
      assert.equal(/\brm\b[^#\n]*\.env\b/.test(line), false, `${rel} must not rm .env: ${line}`)
      assert.equal(/>+\s*[^\s#]*\.env\b/.test(line), false, `${rel} must not redirect into .env: ${line}`)
    }
  }
  const up = read('scripts/up.sh')
  assert.equal(/\$(\{)?DEMO_USER_PASSWORD\b/.test(up), false, 'up.sh must not print $DEMO_USER_PASSWORD')
  assert.equal(/\$(\{)?KEYCLOAK_ADMIN_PASSWORD\b/.test(up), false, 'up.sh must not print $KEYCLOAK_ADMIN_PASSWORD')
})

test('reset-demo.sh keeps the ollama model volume and never runs docker compose down -v', { skip }, () => {
  const text = read('scripts/reset-demo.sh')
  const codeLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
  for (const line of codeLines) {
    assert.equal(/\bdown\b[^#\n]*(-v\b|--volumes\b)/.test(line), false, `reset-demo.sh must not use down -v: ${line}`)
    if (/\bvolume\s+rm\b/.test(line)) {
      assert.equal(/ollama/i.test(line), false, `reset-demo.sh volume removal must not touch ollama: ${line}`)
    }
  }
})
