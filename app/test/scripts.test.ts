// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const rootPath = fileURLToPath(root)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel: string): string => readFileSync(new URL(rel, root), 'utf8')

const SCRIPTS = ['scripts/up.sh', 'scripts/reset-demo.sh']
const BACKUP = ['scripts/sao-luu.sh', 'scripts/khoi-phuc.sh']

test('up.sh, reset-demo.sh and the backup scripts carry SPDX headers, LF line endings, strict mode and executable git permissions', { skip }, () => {
  for (const rel of [...SCRIPTS, ...BACKUP]) {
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

test('khoi-phuc.sh keeps the ollama model volume and never runs docker compose down -v', { skip }, () => {
  const code = read('scripts/khoi-phuc.sh').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  for (const line of code) {
    assert.equal(/\bdown\b[^#\n]*(-v\b|--volumes\b)/.test(line), false, `khoi-phuc.sh must not use down -v: ${line}`)
    if (/\bvolume\s+rm\b/.test(line)) assert.equal(/ollama/i.test(line), false, `khoi-phuc.sh must not remove ollama: ${line}`)
  }
})

// Run in a copy of the scripts, so every refusal happens before Docker is ever called.
function backupSandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'saoluu-'))
  mkdirSync(join(dir, 'scripts'))
  for (const rel of BACKUP) copyFileSync(new URL(rel, root), join(dir, rel))
  const run = (rel: string, ...args: string[]) => spawnSync('bash', [rel, ...args], { cwd: dir, encoding: 'utf8', input: '' })
  return { dir, run }
}

test('sao-luu.sh answers -h and refuses to run where nothing is installed', { skip }, () => {
  const { run } = backupSandbox()
  assert.equal(run('scripts/sao-luu.sh', '-h').status, 0)
  const r = run('scripts/sao-luu.sh')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /không có \.env/)
})

test('khoi-phuc.sh refuses a folder that is not a backup, a different .env without --env, and a tampered backup, before touching anything', { skip }, () => {
  const { dir, run } = backupSandbox()
  const bk = join(dir, 'bk')
  mkdirSync(bk)
  let r = run('scripts/khoi-phuc.sh', 'bk', '--yes')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /không phải bản sao lưu/)

  writeFileSync(join(bk, 'env'), 'POSTGRES_PASSWORD=cu\n')
  writeFileSync(join(bk, 'manifest.txt'), 'ngay: thu\n')
  execFileSync('bash', ['-c', 'echo "select 1;" | gzip > postgres.sql.gz && sha256sum env postgres.sql.gz > SHA256SUMS'], { cwd: bk })
  writeFileSync(join(dir, '.env'), 'POSTGRES_PASSWORD=moi\n')
  r = run('scripts/khoi-phuc.sh', 'bk', '--yes')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /--env sao-luu hoặc --env hien-tai/)

  writeFileSync(join(bk, 'env'), 'POSTGRES_PASSWORD=da-sua\n')
  r = run('scripts/khoi-phuc.sh', 'bk', '--yes', '--env', 'sao-luu')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /không khớp SHA256SUMS/)
  assert.equal(readFileSync(join(dir, '.env'), 'utf8'), 'POSTGRES_PASSWORD=moi\n', '.env is untouched by a refused restore')
})

test('init-env.sh --goi mac-dinh returns to the default enterprise demo, also after the school demo', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'initenv-'))
  mkdirSync(join(dir, 'scripts'))
  copyFileSync(new URL('scripts/init-env.sh', root), join(dir, 'scripts/init-env.sh'))
  const run = (...args: string[]) => execFileSync('bash', ['scripts/init-env.sh', ...args], { cwd: dir, stdio: 'pipe' })
  const state = () => {
    const env = readFileSync(join(dir, '.env'), 'utf8')
    return ['DEMO_PACK', 'DEMO_DATA', 'DEMO_ORG', 'KEYCLOAK_REALM_FILE', 'ORG_NAME'].map((k) => env.match(new RegExp(`^${k}=.*$`, 'm'))?.[0] ?? null)
  }
  run('--goi', 'mac-dinh')
  const expected = ['DEMO_PACK=mac-dinh', 'DEMO_DATA=true', 'DEMO_ORG=doanh-nghiep', 'KEYCLOAK_REALM_FILE=./platform/keycloak/realm-doanh-nghiep.json', null]
  assert.deepEqual(state(), expected)
  run('--goi', 'truong')
  assert.equal(state()[2], 'DEMO_ORG=truong')
  run('--goi', 'mac-dinh')
  assert.deepEqual(state(), expected)
})

test('init-env.sh starts a new .env with AI off, above the commented choices of .env.example, copied once; an older .env is not switched off', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'initenv-'))
  mkdirSync(join(dir, 'scripts'))
  copyFileSync(new URL('scripts/init-env.sh', root), join(dir, 'scripts/init-env.sh'))
  copyFileSync(new URL('.env.example', root), join(dir, '.env.example'))
  const run = () => execFileSync('bash', ['scripts/init-env.sh'], { cwd: dir, stdio: 'pipe' })
  run()
  run()
  const env = readFileSync(join(dir, '.env'), 'utf8')
  assert.equal(env.match(/^# === 3\. AI/gm)?.length, 1)
  for (const block of ['# --- A.', '# --- B.', '# --- C.', '# LLM_PROVIDER=openai', '# OPENAI_MODEL=']) assert.ok(env.includes(block), block)
  assert.deepEqual(env.match(/^(LLM_PROVIDER|OPENAI_|ANTHROPIC_|COMPOSE_PROFILES).*/gm), ['LLM_PROVIDER=off'])
  // The file is sourced and read by compose: the later line wins, so turning a block on is enough.
  assert.ok(env.indexOf('LLM_PROVIDER=off') < env.indexOf('# === 3. AI'))
  const picked = env.replace('# LLM_PROVIDER=ollama', 'LLM_PROVIDER=ollama')
  writeFileSync(join(dir, 'picked.env'), picked)
  assert.equal(execFileSync('bash', ['-c', '. ./picked.env; echo $LLM_PROVIDER'], { cwd: dir }).toString().trim(), 'ollama')
  writeFileSync(join(dir, '.env'), 'DEMO_USER_PASSWORD=cu\nCOMPOSE_PROFILES=ollama\n')
  run()
  assert.doesNotMatch(readFileSync(join(dir, '.env'), 'utf8'), /^LLM_PROVIDER/m)
  assert.doesNotMatch(env, /=== 4\./)
})

test('init-env.sh gives quan.tri its own password in a new .env only, never in one that already has secrets', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'initenv-'))
  mkdirSync(join(dir, 'scripts'))
  copyFileSync(new URL('scripts/init-env.sh', root), join(dir, 'scripts/init-env.sh'))
  const run = () => execFileSync('bash', ['scripts/init-env.sh'], { cwd: dir, stdio: 'pipe' })
  const get = (k: string): string | undefined => readFileSync(join(dir, '.env'), 'utf8').match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]
  run()
  const own = get('QUAN_TRI_PASSWORD')!
  assert.match(own, /^[A-Za-z0-9]{20,}$/)
  assert.notEqual(own, get('DEMO_USER_PASSWORD'))
  run()
  assert.equal(get('QUAN_TRI_PASSWORD'), own, 'a second run keeps it')
  // An install made before QUAN_TRI_PASSWORD: Keycloak already holds quan.tri on DEMO_USER_PASSWORD.
  writeFileSync(join(dir, '.env'), 'DEMO_USER_PASSWORD=cu\n')
  run()
  assert.equal(get('QUAN_TRI_PASSWORD'), undefined)
  assert.equal(get('DEMO_USER_PASSWORD'), 'cu')
})

test('up.sh asks for the sample only on a fresh clone with a terminal; reset-demo.sh only when no pack, no --yes and a terminal', { skip }, () => {
  assert.match(read('scripts/up.sh'), /if \[ ! -f \.env \] && \[ -t 0 \]; then[\s\S]*Chọn bản cài[\s\S]*init-env\.sh --truong[\s\S]*init-env\.sh --sach/)
  assert.match(read('scripts/reset-demo.sh'), /if \[ -z "\$pack" \] && \[ "\$yes" != 1 \] && \[ -t 0 \]; then[\s\S]*Chọn bộ mẫu/)
})

test('doctor.sh stack section only warns: a sick stack prints ✗ but leaves the exit code as the host checks set it', { skip }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'doctor-stub-'))
  const stub = (name: string, body: string) => writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 })
  stub('curl', 'case "$*" in *http_code*) echo 200;; *) echo \'{"issuer":"x"}\';; esac')
  const docker = (psA: string) => stub('docker', `case "$1 $2" in
  "info "*|"version "*) [ "$1" = version ] && echo 27.0.0; exit 0;;
  "compose version") echo 2.30.0;;
  "compose config") echo app; echo keycloak;;
  "compose ps") case "$*" in *" -a "*) ${psA};; *--status*) echo app; echo keycloak; echo old-profile;; esac;;
esac`)
  const run = () => spawnSync('bash', ['scripts/doctor.sh'], { cwd: rootPath, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
  docker('echo "app running 0 healthy"; echo "keycloak running 0 healthy"')
  const good = run()
  assert.match(good.stdout, /✓ Dịch vụ: mọi container/)
  docker('echo "app running 0 healthy"; echo "keycloak running 0 unhealthy"')
  const sick = run()
  assert.match(sick.stdout, /✗ Dịch vụ chưa khỏe: keycloak/)
  assert.equal(sick.status, good.status, 'the stack section must not change the exit code')
  stub('docker', 'case "$1 $2" in "compose ps") exit 1;; "compose config") exit 0;; esac; exit 0')
  assert.match(run().stdout, existsSync(join(rootPath, '.env')) ? /Không đọc được trạng thái Compose/ : /Chưa có tệp \.env/)
})
