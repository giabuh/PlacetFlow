// SPDX-License-Identifier: Apache-2.0
// Design values live in theme.css only; screens and components use the token classes it generates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WEB = fileURLToPath(new URL('../..', import.meta.url))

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

test('only the canvas imports the frozen control and area class lists', () => {
  for (const [file, text] of sources()) {
    if (file.startsWith('features/canvas/') || file === 'ui/classes.js') continue
    assert.doesNotMatch(text, /import\s*\{[^}]*\b(control|area)\b[^}]*\}\s*from\s*['"][^'"]*classes\.js/, `${file}: imports control/area`)
  }
})

test('the old stylesheet is gone', () => {
  assert.equal(existsSync(new URL('../style.css', import.meta.url)), false)
})

// Spec §11: a word of the dictionary written literally is a word the organization cannot change. The public verification
// page keeps fixed words on purpose (spec §4.6), so verify.js is not scanned. An entry here needs a reason.
const DICTIONARY = /hồ sơ|đề nghị|văn bản|quy trình|người gửi|người duyệt|người nhận|đơn vị|phòng ban|hộp việc/i
const LITERAL_ALLOWED = []
const uncommented = (text) => text.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '')

test('no dictionary word is written literally on a screen', () => {
  for (const [file, text] of sources()) {
    if (!file.endsWith('.vue') && !['layout/nav.js', 'features/requests/inbox.js', 'ui/status.js'].includes(file)) continue
    uncommented(text).split('\n').forEach((line, i) => {
      if (DICTIONARY.test(line) && !LITERAL_ALLOWED.some((a) => line.includes(a))) assert.fail(`${file}:${i + 1}: ${line.trim()}`)
    })
  }
})

test('the canvas keeps the old look through a legacy token scope', () => {
  const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8')
  const block = (start) => { const i = theme.indexOf(start); return theme.slice(i, theme.indexOf('\n}', i)) }
  const decl = (css) => Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
  const now = decl(block('@theme {'))
  const legacy = decl(block('[data-theme-legacy] {'))
  // The values at 17f896b that the canvas was drawn with.
  const OLD = { '--color-canvas': '#ffffff', '--color-paper-soft': '#fafafa', '--color-blue': '#2563eb', '--color-ash': '#e5e5e5',
    '--radius-button': '8px', '--radius-card': '12px', '--radius-input': '6px', '--font-sans': '"Inter Variable", ui-sans-serif, system-ui, sans-serif' }
  for (const [name, value] of Object.entries(OLD)) assert.equal(legacy[name], value, `${name} in the legacy block`)
  for (const name of Object.keys(OLD)) assert.notEqual(now[name], undefined, `${name} still exists in @theme`)
  const OLD_ALL = {
    '--color-canvas': '#ffffff',
    '--color-paper': '#f5f5f5',
    '--color-paper-soft': '#fafafa',
    '--color-ash': '#e5e5e5',
    '--color-smoke': '#d4d4d4',
    '--color-ink': '#0a0a0a',
    '--color-charcoal': '#171717',
    '--color-slate': '#404040',
    '--color-steel': '#525252',
    '--color-fog': '#666666',
    '--color-silver': '#a3a3a3',
    '--color-blue': '#2563eb',
    '--color-blue-deep': '#1e40af',
    '--color-blue-tint': '#eaf2ff',
    '--color-green': '#15803d',
    '--color-green-tint': '#dcfce7',
    '--color-amber': '#b45309',
    '--color-amber-tint': '#fef3c7',
    '--color-red': '#dc2626',
    '--color-red-deep': '#b91c1c',
    '--color-red-tint': '#fee2e2',
    '--color-violet': '#7c3aed',
    '--font-sans': '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
    '--font-mono': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    '--text-micro': '11px',
    '--text-micro--line-height': '1.5',
    '--text-small': '12px',
    '--text-small--line-height': '1.5',
    '--text-body': '14px',
    '--text-body--line-height': '1.43',
    '--text-title': '15px',
    '--text-title--line-height': '1.4',
    '--text-heading': '18px',
    '--text-heading--line-height': '1.4',
    '--text-page': '24px',
    '--text-page--line-height': '1.33',
    '--text-stat': '30px',
    '--text-stat--line-height': '1.2',
    '--tracking-stat': '-0.03em',
    '--radius-pill': '9999px',
    '--radius-lg': '16px',
    '--radius-card': '12px',
    '--radius-button': '8px',
    '--radius-input': '6px',
  }
  for (const [name, value] of Object.entries(OLD_ALL)) {
    if (now[name] !== value) assert.equal(legacy[name], value, `${name} changed in @theme, so the legacy block must restore it`)
  }
  const canvas = readFileSync(new URL('../features/canvas/Canvas.vue', import.meta.url), 'utf8')
  assert.match(canvas, /data-theme-legacy/)
  assert.match(canvas, /provide\('legacyTheme', true\)/)
})

test('the block palette restores every token the legacy scope changes, from the root values', () => {
  const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8')
  const block = (start) => { const i = theme.indexOf(start); assert.ok(i >= 0, start); return theme.slice(i, theme.indexOf('\n}', i)) }
  const decl = (css) => Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
  const legacy = Object.keys(decl(block('[data-theme-legacy] {')))
  const keep = decl(block(':root {'))
  const current = decl(block('[data-theme-current] {'))
  assert.deepEqual(Object.keys(current).sort(), [...legacy].sort())
  for (const name of legacy) {
    const saved = name.replace(/^--/, '--current-')
    assert.equal(current[name], `var(${saved})`, `${name} in the current block`)
    assert.equal(keep[saved], `var(${name})`, `${saved} at the root`)
  }
  assert.match(readFileSync(new URL('../features/canvas/components/Palette.vue', import.meta.url), 'utf8'), /data-theme-current/)
})
