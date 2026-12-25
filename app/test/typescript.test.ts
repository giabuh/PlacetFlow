// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRootUrl = new URL('../../', import.meta.url)
const inRepoRoot = existsSync(new URL('scripts/', repoRootUrl)) && existsSync(new URL('app/package.json', repoRootUrl))
const scopeRootUrl = inRepoRoot ? repoRootUrl : new URL('../', import.meta.url)
const scopeRoot = fileURLToPath(scopeRootUrl)

const SELF_REL = inRepoRoot ? 'app/test/typescript.test.ts' : 'test/typescript.test.ts'

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.wrangler',
  '.scratch', // work folders outside the repository
])

const SKIP_PREFIXES = [
  '.vitepress/cache',
  '.vitepress/dist',
  'website/.vitepress/cache',
  'website/.vitepress/dist',
  'website/.src',
  'docs/superpowers',
  'app/eval/results',
  'eval/results',
]

// Files allowed to remain JavaScript (or another language / historical record) per spec Exceptions.
const JS_EXCEPTIONS = {
  exact: new Set([
    'platform/keycloak/themes/placetflow/login/resources/js/demo-accounts.js',
    'platform/keycloak/themes/placetflow/login/resources/js/forgot-password.js',
    'platform/keycloak/themes/placetflow/login/resources/js/frame.js',
    'platform/keycloak/themes/placetflow/login/resources/js/no-account.js',
    'platform/keycloak/themes/placetflow/login/resources/js/oauth-switch.js',
  ]),
  prefixes: [
    'plugins/mst-check/',
    'app/eval/results/',
    'eval/results/',
    'docs/superpowers/',
  ],
}

const isSkippedPrefix = (rel: string): boolean => SKIP_PREFIXES.some((p) => rel === p || rel.startsWith(`${p}/`))

const isAllowedJs = (rel: string): boolean => JS_EXCEPTIONS.exact.has(rel) || JS_EXCEPTIONS.prefixes.some((p) => rel.startsWith(p))

function walkFiles(exts: readonly string[]): string[] {
  const out: string[] = []
  const visit = (dir: string, prefix: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(ent.name)) continue
      const rel = prefix ? posix.join(prefix, ent.name) : ent.name
      if (isSkippedPrefix(rel)) continue
      if (ent.isDirectory()) visit(join(dir, ent.name), rel)
      else if (exts.some((ext) => ent.name.endsWith(ext))) out.push(rel)
    }
  }
  visit(scopeRoot, '')
  return out.sort()
}

function listJsFiles(): string[] {
  if (existsSync(join(scopeRoot, '.git'))) {
    const out = execFileSync('git', ['ls-files', '*.js', '*.mjs'], { cwd: scopeRoot, encoding: 'utf8' })
    return out.split('\n').map((l) => l.trim()).filter(Boolean)
  }
  return walkFiles(['.js', '.mjs'])
}

const CODE_FILES = walkFiles(['.ts', '.mts', '.vue']).filter((rel) => rel !== SELF_REL)

// Strips comments and string literals from a single line so prose comments or test names containing ": any" / "as any" do not trigger false positives.
// For .vue files, double-quoted HTML attributes are kept intact so template expressions like `:x="v as any"` are still inspected.
function stripNonCode(line: string, isVue: boolean, state: { inBlock: boolean; inHtmlComment: boolean }): string {
  let out = ''
  let i = 0
  while (i < line.length) {
    if (state.inHtmlComment) {
      const end = line.indexOf('-->', i)
      if (end === -1) return out
      state.inHtmlComment = false
      i = end + 3
      continue
    }
    if (state.inBlock) {
      const end = line.indexOf('*/', i)
      if (end === -1) return out
      state.inBlock = false
      i = end + 2
      continue
    }
    if (isVue && line.startsWith('<!--', i)) {
      state.inHtmlComment = true
      i += 4
      continue
    }
    if (line.startsWith('/*', i)) {
      state.inBlock = true
      i += 2
      continue
    }
    if (line.startsWith('//', i)) break
    const ch = line[i]
    if (ch === '\'' || ch === '`' || (!isVue && ch === '"')) {
      const quote = ch
      i++
      while (i < line.length && line[i] !== quote) {
        if (line[i] === '\\') i++
        i++
      }
      i++
      out += ' '
      continue
    }
    out += ch
    i++
  }
  return out
}

const FORBIDDEN_DIRECTIVE = /@ts-(?:nocheck|ignore)\b/
const EXPECT_ERROR = /@(?:ts|vue)-expect-error\b(.*)$/
const EXPLICIT_ANY = /:\s*any\b|\bas\s+any\b|<any>|\bany\[\]/
const ANY_REASON = /\/\/\s*any:\s*\S/

test('no file contains @ts-nocheck or @ts-ignore', () => {
  assert.ok(CODE_FILES.length > 50, `expected >50 TypeScript/Vue files in scope, found ${CODE_FILES.length}`)
  const bad: string[] = []
  for (const rel of CODE_FILES) {
    const lines = readFileSync(join(scopeRoot, rel), 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      if (FORBIDDEN_DIRECTIVE.test(lines[i])) bad.push(`${rel}:${i + 1}: ${lines[i].trim()}`)
    }
  }
  assert.deepEqual(bad, [], `Forbidden TypeScript directive found:\n${bad.join('\n')}`)
})

test('every @ts-expect-error has a reason after it', () => {
  const bad: string[] = []
  for (const rel of CODE_FILES) {
    const lines = readFileSync(join(scopeRoot, rel), 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(EXPECT_ERROR)
      if (!m) continue
      const reason = m[1].replace(/\*\/|-->/g, '').trim()
      if (!/[A-Za-z0-9\p{L}]/u.test(reason)) bad.push(`${rel}:${i + 1}: ${lines[i].trim()}`)
    }
  }
  assert.deepEqual(bad, [], `@ts-expect-error without a reason:\n${bad.join('\n')}`)
})

test('every explicit any (": any", "as any", "<any>", "any[]") has // any: <reason> on its line', () => {
  const bad: string[] = []
  for (const rel of CODE_FILES) {
    const isVue = rel.endsWith('.vue')
    const lines = readFileSync(join(scopeRoot, rel), 'utf8').split('\n')
    const state = { inBlock: false, inHtmlComment: false }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const code = stripNonCode(line, isVue, state)
      if (!EXPLICIT_ANY.test(code)) continue
      if (!ANY_REASON.test(line)) bad.push(`${rel}:${i + 1}: ${line.trim()}`)
    }
  }
  assert.deepEqual(bad, [], `Explicit any without // any: <reason>:\n${bad.join('\n')}`)
})

test('no .js or .mjs file outside the Exceptions', () => {
  const bad = listJsFiles().filter((rel) => !isAllowedJs(rel))
  assert.deepEqual(bad, [], `Unexpected .js/.mjs file outside Exceptions:\n${bad.join('\n')}`)
})
