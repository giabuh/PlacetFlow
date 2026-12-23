// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel: string): string => readFileSync(new URL(rel, root), 'utf8')

const walk = (relDir: string, exts: string[]): string[] => {
  const base = fileURLToPath(new URL(relDir, root))
  const out: string[] = []
  const visit = (dir: string, prefix: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const rel = `${prefix}/${ent.name}`
      if (ent.isDirectory()) visit(join(dir, ent.name), rel)
      else if (exts.some((ext) => ent.name.endsWith(ext))) out.push(rel)
    }
  }
  visit(base, relDir.replace(/\/$/, ''))
  return out
}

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
  'docs/DEMO_SCRIPT.md',
  'docs/design/so-do-kien-truc.png',
  'docs/design/so-do-kien-truc-chi-tiet.png',
  'docs/THIRD_PARTY_NOTICES.md',
  'scripts/third-party.mts',
  '.env.example',
  'docs/API_REFERENCE.md',
  'docs/USER_GUIDE.md',
  'docs/README.md',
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

test('governance and template files point to giabuh/PlacetFlow and never leak old repo URLs', { skip }, () => {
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
    'docs/DEMO_SCRIPT.md',
    'docs/guides/JUDGING_GUIDE.md',
    'README.md',
    ...walk('app/web/src', ['.ts', '.mts', '.vue']),
  ]
  for (const rel of checked) {
    const text = read(rel)
    assert.equal(text.includes('thanhheo7749-ui/dx-os'), false, `${rel} still references thanhheo7749-ui/dx-os`)
    assert.equal(text.includes('anhnguyen888/olp-2026-os'), false, `${rel} still references anhnguyen888/olp-2026-os`)
    // The repo was renamed from CORE-DX; GitHub redirects, but a judge following `git clone … && cd CORE-DX` would not.
    assert.equal(/CORE-DX/i.test(text), false, `${rel} still uses the old repo name CORE-DX`)
  }
  // NOTICE must keep crediting the mentor's repo (Apache-2.0 attribution), but not the old name.
  assert.equal(read('NOTICE').includes('anhnguyen888/olp-2026-os'), true)
  assert.equal(/CORE-DX/i.test(read('NOTICE')), false, 'NOTICE still uses the old repo name CORE-DX')
  assert.equal(read('SECURITY.md').includes('https://github.com/giabuh/PlacetFlow/security/advisories/new'), true)
  assert.equal(read('.github/ISSUE_TEMPLATE/config.yml').includes('https://github.com/giabuh/PlacetFlow'), true)
  assert.equal(read('app/web/src/features/canvas/model/guide.ts').includes('https://github.com/giabuh/PlacetFlow/blob/main/docs/guides/DEPLOY_FOR_ORGANIZATION.md'), true)
})

test('gateway config only exposes the allowlisted placetflow realm and theme paths on public /auth routes to keycloak', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const routesSection = yaml.split(/^routes:\s*$/m)[1] ?? ''
  const blocks = routesSection.split(/^\s*-\s+id:\s*/m).slice(1)
  const ALLOWED_AUTH_URIS = new Set(['/auth/realms/placetflow', '/auth/realms/placetflow/*', '/auth/resources/*'])

  let foundPublicAuthRoute = false
  for (const raw of blocks) {
    const id = raw.split(/\r?\n/, 1)[0].trim()
    if (!raw.includes('"keycloak:8080"')) continue
    if (raw.includes('plugin_config_id: service-only')) continue
    // A route whose sole function is an unconditional 403 blocker is allowed as a catch-all guard.
    if (/return\s+function\(\)\s+return\s+403\b/.test(raw)) continue

    foundPublicAuthRoute = true
    assert.equal(/\buri:\s*\S+/.test(raw), false, `route "${id}" to keycloak:8080 must use explicit uris allowlist, not single uri`)
    const urisMatch = raw.match(/uris:\s*\[([^\]]+)\]/)
    assert.ok(urisMatch, `route "${id}" to keycloak:8080 must declare uris: [...]`)
    const uris = urisMatch[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
    assert.ok(uris.length > 0, `route "${id}" must have at least one URI`)
    for (const u of uris) {
      assert.equal(
        ALLOWED_AUTH_URIS.has(u),
        true,
        `route "${id}" exposes "${u}" to keycloak:8080; only ${[...ALLOWED_AUTH_URIS].join(', ')} are allowed`
      )
    }
    assert.match(raw, /request_uri/, `route "${id}" must inspect raw request_uri for matrix parameters`)
    assert.match(raw, /\.uri\b/, `route "${id}" must inspect normalized uri for matrix parameters`)
  }
  assert.equal(foundPublicAuthRoute, true, 'expected at least one public /auth route to keycloak:8080')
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
    'docs/DEMO_SCRIPT.md',
    'docs/THIRD_PARTY_NOTICES.md',
    'scripts/third-party.mts',
    '.env.example',
    'docs/API_REFERENCE.md',
    'docs/USER_GUIDE.md',
    'docs/README.md',
  ]
  for (const rel of spdxFiles) {
    // REUSE-IgnoreStart
    assert.match(read(rel), /SPDX-License-Identifier:\s*(Apache-2\.0|CC-BY-4\.0)/, `${rel} lacks SPDX header`)
    // REUSE-IgnoreEnd
  }
})

// The files in git's index: what GitHub will show. Local notes (.ke-hoach/, docs/superpowers/) neither count nor get
// checked; a new file counts once it is added. -z: paths with Vietnamese letters come unquoted.
const tracked = (): string[] => execFileSync('git', ['ls-files', '-z'], { cwd: fileURLToPath(root), encoding: 'utf8' }).split('\0').filter(Boolean)
// GitHub's heading anchors: lower case, punctuation dropped, each space a hyphen, a repeated heading numbered -1, -2…
const slug = (heading: string): string => heading.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-')
const FENCED = /```[\s\S]*?```/g
function anchorsOf(text: string): Set<string> {
  const seen = new Map<string, number>()
  const out = new Set<string>()
  for (const [, heading] of text.replace(FENCED, '').matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = slug(heading.replaceAll('`', '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'))
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    out.add(n ? `${base}-${n}` : base)
  }
  return out
}

test('every relative link in the docs, and every link to this repository on GitHub, leads to a file and heading that exist', { skip }, () => {
  const files = tracked()
  const paths = new Set(files)
  const exists = (rel: string): boolean => paths.has(rel.replace(/\/$/, '')) || files.some((f) => f.startsWith(rel.endsWith('/') ? rel : `${rel}/`))
  const problems: string[] = []
  for (const file of files.filter((f) => f.endsWith('.md'))) {
    // Links inside code are examples, not links.
    const text = read(file).replace(FENCED, '').replace(/`[^`\n]*`/g, '')
    for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)|<(?:img|a)\s[^>]*?(?:src|href)="([^"]+)"/g)) {
      const target = m[1] ?? m[2]
      if (/^(https?:|mailto:)/.test(target)) continue
      const [path, hash] = decodeURIComponent(target).split('#')
      const rel = path ? posix.normalize(posix.join(posix.dirname(file), path)) : file
      if (!exists(rel)) problems.push(`${file}: ${target} (no such file)`)
      else if (hash && rel.endsWith('.md') && !anchorsOf(read(rel)).has(hash.toLowerCase())) problems.push(`${file}: ${target} (no such heading)`)
    }
  }
  for (const file of files.filter((f) => /\.(md|yml|ts|mts|vue)$/.test(f))) {
    for (const [, rel] of read(file).matchAll(/https:\/\/github\.com\/giabuh\/PlacetFlow\/blob\/main\/([^)\s'"`#]+)/g)) {
      if (!exists(rel)) problems.push(`${file}: ${rel} on GitHub (no such file)`)
    }
  }
  assert.deepEqual(problems, [])
})

test('.env.example names every variable the compose files read', { skip }, () => {
  const named = new Set([...read('.env.example').matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map(([, name]) => name))
  const used = ['docker-compose.yml', 'app/compose.yml', 'app/compose.gpu.yml'].flatMap((f) => [...read(f).matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map(([, name]) => name))
  assert.deepEqual([...new Set(used)].filter((name) => !named.has(name)).sort(), [])
})

test('docs/API_REFERENCE.md lists exactly the routes the server registers', { skip }, () => {
  const code = new Set(walk('app/server/', ['.ts']).filter((f) => !f.endsWith('.test.ts'))
    .flatMap((f) => [...read(f).matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*['`]([^'`]+)['`]/g)].map(([, method, path]) => `${method.toUpperCase()} ${path}`)))
  const documented = new Set([...read('docs/API_REFERENCE.md').matchAll(/`(GET|POST|PUT|PATCH|DELETE) (\/[^`\s]*)`/g)].map(([, method, path]) => `${method} ${path}`))
  assert.deepEqual([...code].filter((r) => !documented.has(r)).sort(), [], 'routes missing from docs/API_REFERENCE.md')
  assert.deepEqual([...documented].filter((r) => !code.has(r)).sort(), [], 'documented routes the server does not register')
})

test('npm test runs every app/ test file', { skip }, () => {
  const script = (JSON.parse(read('app/package.json')) as { scripts: { test: string } }).scripts.test
  const roots = [...script.matchAll(/"([a-z]+)\/\*\*\/\*\.test\.ts"/g)].map((m) => m[1])
  const missed = tracked().filter((f) => f.startsWith('app/') && f.endsWith('.test.ts') && !roots.includes(f.split('/')[1]))
  assert.deepEqual(missed, [], 'a test file outside the npm test globs never runs')
})

test('service-only admits only the service account of the listed client, never a person token issued to it', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const block = yaml.split(/^\s*-\s+id:\s*/m).find((b) => b.startsWith('service-only'))!
  assert.ok(block, 'plugin config service-only exists')
  // A token from token exchange (scripts/setup-chat.sh) has azp = placetflow-bff but a person's preferred_username.
  assert.match(block, /claims\.preferred_username\s*~=\s*"service-account-"\s*\.\.\s*rule\[1\]/)
})

test('storage is reached only by the BFF service account, without the token, and the data rate limit is per caller', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const routes = (yaml.split(/^routes:\s*$/m)[1] ?? '').split(/^\s*-\s+id:\s*/m).slice(1)
  const route = routes.find((b) => /^storage\s/.test(b))!
  assert.ok(route, 'route storage exists')
  assert.match(route, /plugin_config_id: service-only/)
  assert.match(route, /remove: \["Authorization", "X-Access-Token"\]/)
  assert.match(route, /"storage:8333": 1/)
  const service = yaml.split(/^\s*-\s+id:\s*/m).find((b) => b.startsWith('service-only'))!
  assert.match(service, /\["storage"\] = \{ "placetflow-bff", /)
  const auth = yaml.split(/^\s*-\s+id:\s*/m).find((b) => b.startsWith('auth\n'))!
  assert.match(auth, /key: pf_caller\n\s+rejected_code: 429/)
  assert.doesNotMatch(auth, /key: remote_addr/)
  assert.match(routes.find((b) => /^data\s/.test(b))!, /ctx\.var\.pf_caller = "user:" \.\. who/)
})

test('identity writes carry only the keys the BFF sends: no composites on a new role, no attributes or credentials on users', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const block = yaml.split(/^\s*-\s+id:\s*/m).find((b) => b.startsWith('service-only'))!
  assert.match(block, /m == "POST" and u == "\/roles" and body_of\(\{ name = true, description = true \}\)/)
  assert.match(block, /m == "POST" and u == "\/users" and user_body\(\)/)
  assert.match(block, /m == "PUT" and u:match\(uuid \.\. "\$"\) and id\(\) and user_body\(\)/)
  assert.match(block, /b\.username:lower\(\):match\("\^%s\*service%-account%-"\)/, 'no service-account-* user through /identity')
  assert.doesNotMatch(block, /"POST"\) and \(u == "\/users" or u == "\/roles"\)/, 'no body-free POST rule for users or roles')
  assert.doesNotMatch(block, /"PUT"\) and u:match\(uuid \.\. "\$"\) and id\(\)\)/, 'no body-free PUT rule on a user')
})

test('identity may delete only a plugin-<id> client and only without a body', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const block = yaml.split(/^\s*-\s+id:\s*/m).find((b) => b.startsWith('service-only'))!
  assert.match(block, /m == "DELETE" and u:match\("\^\/clients\/plugin%-\[a-z0-9%-\]\+\$"\) and \(core\.request\.get_body\(\) or ""\) == ""/)
  const deletes = block.split('\n').filter((l) => /m == "DELETE"/.test(l) && !l.trim().startsWith('--'))
  // Of the DELETE rules only the realm-role removal on a user and the plugin client; one rule names /clients/.
  assert.equal(deletes.filter((l) => /\/clients\//.test(l)).length, 1)
  assert.ok(!/\^\/clients\/\(/.test(block) && !/\/clients\/\[\^/.test(block), 'no catch-all client path')
  // The same Lua pattern, run in JS: realm-management, account and uuid clients do not match; a plugin client does.
  const re = /^\/clients\/plugin-[a-z0-9-]+$/
  for (const p of ['/clients/realm-management', '/clients/account', '/clients/plugin', '/clients/plugin-x/client-secret', '/clients/0f2b8c3e-0000-4000-8000-000000000000']) assert.ok(!re.test(p), p)
  assert.ok(re.test('/clients/plugin-mst-check'))
})

test('identity reads the credential list of one user (passkey status) and no other credentials path', { skip }, () => {
  const block = read('platform/apisix/apisix.yaml').split(/^\s*-\s+id:\s*/m).find((b) => b.startsWith('service-only'))!
  // Every code line that names credentials is the one read-only rule (comments aside).
  const lines = block.split('\n').filter((l) => l.includes('credentials') && !l.trim().startsWith('--') && !/^\s*#/.test(l))
  assert.equal(lines.length, 1, 'exactly one rule names credentials')
  assert.match(lines[0], /^\s*or \(m == "GET" and u:match\(uuid \.\. "\/credentials\$"\) and id\(\)\)/)
})

test('a chat page opened without a chat session goes to the Keycloak sign-in; the API and the sign-in steps pass', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const block = (yaml.split(/^routes:\s*$/m)[1] ?? '').split(/^\s*-\s+id:\s*/m).slice(1).find((b) => /^chat\s/.test(b))!
  assert.ok(block, 'route chat exists')
  assert.match(block, /ngx\.var\.cookie_MMAUTHTOKEN/)
  assert.match(block, /"\/chat\/oauth\/gitlab\/login\?redirect_to="/)
  for (const p of ['api', 'oauth', 'signup', 'static']) assert.ok(block.includes(`"^/chat/${p}/"`), `/chat/${p}/ is never redirected`)
})

test('the /auth route keeps the front proxy https and its port (443 when none is sent), never a fixed proto/port header', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const block = (yaml.split(/^routes:\s*$/m)[1] ?? '').split(/^\s*-\s+id:\s*/m).slice(1).find((b) => /^auth\s/.test(b))!
  assert.ok(block, 'route auth exists')
  assert.doesNotMatch(block, /^\s*X-Forwarded-(Proto|Port):/m, 'a fixed proto/port overrides the front proxy (https)')
  assert.match(block, /"X-Forwarded-Port", https and \(core\.request\.header\(ctx, "X-Forwarded-Port"\) or "443"\)/, 'an https proxy on another port keeps its port')
})

test('internal app routes (/noi-bo/*) are not reachable through the public gateway', { skip }, () => {
  const yaml = read('platform/apisix/apisix.yaml')
  const routes = (yaml.split(/^routes:\s*$/m)[1] ?? '').split(/^\s*-\s+id:\s*/m).slice(1)
  const block = routes.find((b) => b.startsWith('noi-bo-blocked'))!
  assert.ok(block, 'route noi-bo-blocked exists')
  assert.match(block, /uris:\s*\["\/noi-bo",\s*"\/noi-bo\/\*"\]/)
  assert.match(block, /priority:\s*10/)
  assert.match(block, /return function\(\) return 404\b/)
})

test('up.sh runs the passkey step-up setup, which sets the LoA map, the two-level flow and binds it as the realm browser flow', { skip }, () => {
  assert.match(read('scripts/up.sh'), /\.\/scripts\/setup-passkey\.sh/)
  assert.match(read('scripts/up.sh'), /PASSKEY_STEP_UP:-on\}" = off/, 'up.sh must honour PASSKEY_STEP_UP=off')
  const sh = read('scripts/setup-passkey.sh')
  for (const part of ['acr.loa.map', '"pw":1', '"passkey":2', 'loa-max-age', 'webauthn-authenticator-passwordless',
    'webauthn-register-passwordless', 'placetflow-buoc-them', '--undo', 'browserFlow']) {
    assert.ok(sh.includes(part), `setup-passkey.sh lacks ${part}`)
  }
  assert.ok(!/grep[^\n]*COMPOSE_PROJECT_NAME/.test(sh), 'the script must not require COMPOSE_PROJECT_NAME in .env (default installs have none)')
  assert.match(sh, /trap '[^\n]*' ERR INT TERM/, 'an interrupted build must remove the half-built flow')
})

// An address can hold what a person typed: a search, a name, a phone number.
test('the access log of the gateway names the path of a request, never its query or the page before it', { skip }, () => {
  const formats = [...read('platform/apisix/config.yaml').matchAll(/^    access_log_format: (.+)$/gm)].map((m) => m[1])
  assert.equal(formats.length, 1)
  const used = [...formats[0].matchAll(/\$\{?(\w+)/g)].map((m) => m[1])
  assert.deepEqual(used.filter((v) => ['request', 'request_uri', 'request_line', 'args', 'query_string', 'upstream_uri', 'http_referer'].includes(v) || v.startsWith('arg_')), [])
  for (const v of ['request_method', 'uri', 'status', 'request_time', 'body_bytes_sent', 'upstream_status', 'upstream_response_time', 'request_id', 'remote_addr']) assert.ok(used.includes(v), v)
})
