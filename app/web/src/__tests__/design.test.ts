// SPDX-License-Identifier: Apache-2.0
// Design values live in theme.css only; screens and components use the token classes it generates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WEB = fileURLToPath(new URL('../..', import.meta.url))

function* sources(dir = ROOT): Generator<[string, string]> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.(vue|ts)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) yield [relative(ROOT, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')] // "/" on Windows too, for the path checks below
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
    if (file.startsWith('features/canvas/') || file === 'ui/classes.ts' || file === 'ui/UiSelect.vue') continue // UiSelect's compact mode is the canvas look
    assert.doesNotMatch(text, /import\s*\{[^}]*\b(control|area)\b[^}]*\}\s*from\s*['"][^'"]*classes\.ts/, `${file}: imports control/area`)
  }
})

test('the old stylesheet is gone', () => {
  assert.equal(existsSync(new URL('../style.css', import.meta.url)), false)
})

// Spec §11: a word of the dictionary written literally is a word the organization cannot change. The public verification
// page keeps fixed words on purpose (spec §4.6), so verify.ts is not scanned. An entry here needs a reason.
const DICTIONARY = /hồ sơ|đề nghị|văn bản|quy trình|người gửi|người duyệt|người nhận|đơn vị|phòng ban|hộp việc/i
const LITERAL_ALLOWED: string[] = []
const uncommented = (text: string): string => text.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '')

test('no dictionary word is written literally on a screen', () => {
  for (const [file, text] of sources()) {
    if (!file.endsWith('.vue') && !['layout/nav.ts', 'features/requests/inbox.ts', 'ui/status.ts'].includes(file)) continue
    uncommented(text).split('\n').forEach((line, i) => {
      if (DICTIONARY.test(line) && !LITERAL_ALLOWED.some((a) => line.includes(a))) assert.fail(`${file}:${i + 1}: ${line.trim()}`)
    })
  }
})

// The text of a theme.css rule from its selector to the closing brace, and the custom properties declared in it.
const block = (theme: string, start: string): string => { const i = theme.indexOf(start); assert.ok(i >= 0, start); return theme.slice(i, theme.indexOf('\n}', i)) }
const decl = (css: string): Record<string, string> => Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string): number => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05) }

test('secondary text reads on every light surface, in both looks', () => {
  const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8')
  const now = decl(block(theme, '@theme {')), legacy = { ...now, ...decl(block(theme, '[data-theme-legacy] {')) }
  assert.equal(contrast('#000000', '#ffffff'), 21)
  const surfaces = ['canvas', 'paper', 'paper-soft', 'ash', 'row-hover', 'blue-tint', 'green-tint', 'amber-tint', 'red-tint']
  const sidebar = ['sidebar-bg', 'sidebar-chip', 'sidebar-active', 'sidebar-hover', 'sidebar-chip-hover']
  for (const [name, look] of Object.entries({ now, legacy })) for (const [text, on] of [['fog', surfaces], ['sidebar-muted', sidebar]] as const) for (const s of on) {
    const found = contrast(look['--color-' + text]!, look['--color-' + s]!)
    assert.ok(found >= 4.5, `${name}: ${text} on ${s} is ${found.toFixed(2)}:1`)
  }
})

test('the canvas keeps the old look through a legacy token scope', () => {
  const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8')
  const now = decl(block(theme, '@theme {'))
  const legacy = decl(block(theme, '[data-theme-legacy] {'))
  // The values at 17f896b that the canvas was drawn with.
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
  const legacy = Object.keys(decl(block(theme, '[data-theme-legacy] {')))
  const keep = decl(block(theme, ':root {'))
  const current = decl(block(theme, '[data-theme-current] {'))
  assert.deepEqual(Object.keys(current).sort(), [...legacy].sort())
  for (const name of legacy) {
    const saved = name.replace(/^--/, '--current-')
    assert.equal(current[name], `var(${saved})`, `${name} in the current block`)
    assert.equal(keep[saved], `var(${name})`, `${saved} at the root`)
  }
  assert.match(readFileSync(new URL('../features/canvas/components/Palette.vue', import.meta.url), 'utf8'), /data-theme-current/)
})

// The mini canvas on the pack screen has no [data-theme-legacy] ancestor, so block rules must hang off .vue-flow only.
test('block rules apply on every Vue Flow board, not only under the legacy theme', () => {
  const css = readFileSync(join(ROOT, 'theme.css'), 'utf8')
  assert.match(css, /^\.vue-flow \.blk-step \{/m)
  assert.doesNotMatch(css, /\[data-theme-legacy\][^{]*\.blk-/)
})
