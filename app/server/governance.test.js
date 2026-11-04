// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

const REQUIRED_FILES = [
  'LICENSE',
  'NOTICE',
  'CODE_OF_CONDUCT.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CHANGELOG.md',
  'README.md',
  'REUSE.toml',
  '.editorconfig',
  'LICENSES/Apache-2.0.txt',
  'LICENSES/OFL-1.1.txt',
  'LICENSES/CC-BY-4.0.txt',
  '.github/dependabot.yml',
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml',
  '.github/ISSUE_TEMPLATE/documentation.yml',
  '.github/ISSUE_TEMPLATE/config.yml',
  'scripts/doctor.sh',
  'docs/CODE_STYLE_GUIDE.md',
  'docs/DEVELOPMENT_SETUP.md',
  'docs/demo-script.md',
  'docs/design/so-do-kien-truc-dxos.png',
]

test('all open-source governance, diagnostic and documentation files exist with LF line endings', { skip }, () => {
  for (const rel of REQUIRED_FILES) {
    assert.equal(existsSync(new URL(rel, root)), true, `missing required file: ${rel}`)
    if (!rel.endsWith('.png')) {
      const content = read(rel)
      assert.equal(content.includes('\r\n'), false, `${rel} contains CRLF line endings`)
    }
  }
})

test('governance and template files point to giabuh/CORE-DX and never leak old repo URLs', { skip }, () => {
  const checked = [
    'CODE_OF_CONDUCT.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/documentation.yml',
    '.github/ISSUE_TEMPLATE/config.yml',
    'docs/CODE_STYLE_GUIDE.md',
    'docs/DEVELOPMENT_SETUP.md',
    'docs/demo-script.md',
  ]
  for (const rel of checked) {
    const text = read(rel)
    assert.equal(text.includes('thanhheo7749-ui/dx-os'), false, `${rel} still references thanhheo7749-ui/dx-os`)
    assert.equal(text.includes('anhnguyen888/olp-2026-os'), false, `${rel} still references anhnguyen888/olp-2026-os`)
  }
  assert.equal(read('SECURITY.md').includes('https://github.com/giabuh/CORE-DX/security/advisories/new'), true)
  assert.equal(read('.github/ISSUE_TEMPLATE/config.yml').includes('https://github.com/giabuh/CORE-DX'), true)
})

test('REUSE.toml covers NOTICE and every new governance YAML/script/doc carries an SPDX header', { skip }, () => {
  assert.equal(read('REUSE.toml').includes('"NOTICE"'), true, 'REUSE.toml must annotate NOTICE')
  const spdxFiles = [
    '.editorconfig',
    'CODE_OF_CONDUCT.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    '.github/dependabot.yml',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/documentation.yml',
    '.github/ISSUE_TEMPLATE/config.yml',
    'scripts/doctor.sh',
    'docs/CODE_STYLE_GUIDE.md',
    'docs/DEVELOPMENT_SETUP.md',
    'docs/demo-script.md',
  ]
  for (const rel of spdxFiles) {
    assert.match(read(rel), /SPDX-License-Identifier:\s*(Apache-2\.0|CC-BY-4\.0)/, `${rel} lacks SPDX header`)
  }
})
