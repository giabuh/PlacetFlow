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

// One flat look (decisions D46, D47): no pressed edges, no bar down one side of a rounded box, nothing that moves on arrival.
test('no part of the retired looks comes back', () => {
  for (const [file, text] of sources()) {
    if (file.startsWith('features/landing/')) continue // a page of its own, with its own stylesheet
    assert.doesNotMatch(text, /\bshadow-(?!overlay\b)[a-z]/, `${file}: only what floats has a shadow (shadow-overlay)`)
    assert.doesNotMatch(text, /\b(?:rise-in|reveal-x|grow-x|vao-trang)\b/, `${file}: entrance animation`)
    assert.doesNotMatch(text, /data-theme-|legacyTheme/, `${file}: there is one theme`)
    for (const [list] of text.matchAll(/(["'`])[^"'`\n]*\1/g)) assert.ok(!(/\brounded-(?:card|md|lg|button|input)\b/.test(list) && /\bborder-[lrtb]-[2-9]\b/.test(list)), `${file}: accent bar on a rounded box: ${list.slice(0, 80)}`)
  }
  const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8')
  assert.deepEqual(Object.keys(decl(block(theme, '@theme {'))).filter((n) => n.startsWith('--shadow-')), ['--shadow-overlay'])
})

test('every shared component and icon the screens name exists, and the gallery shows every component', () => {
  const gallery = readFileSync(new URL('../../dev/Gallery.vue', import.meta.url), 'utf8')
  for (const name of readdirSync(new URL('../ui/', import.meta.url)).filter((n) => /^Ui\w+\.vue$/.test(n))) assert.match(gallery, new RegExp(`<${name.slice(0, -4)}\\b`), `${name} is not in web/dev/Gallery.vue`)
  const drawn = new Set([...readFileSync(new URL('../ui/UiIcon.vue', import.meta.url), 'utf8').matchAll(/^  '([\w-]+)': \[/gm)].map((m) => m[1]))
  for (const [file, text] of sources()) for (const [tag] of text.matchAll(/<Ui(?:Icon|IconButton|Button|Empty)\b(?:[^>"]|"[^"]*")*>/g)) {
    const [, bound, value] = tag.match(tag.startsWith('<UiIcon ') ? /\s(:?)name="([^"]*)"/ : /\s(:?)icon="([^"]*)"/) ?? []
    if (value === undefined) continue
    // Of a bound name only the literals it chooses between can be read here.
    const names = bound ? [...value.matchAll(/(?:\?\??|:)\s*'([\w-]+)'/g)].map((m) => m[1]) : [value]
    for (const n of names) assert.ok(drawn.has(n), `${file}: no icon "${n}" in UiIcon.vue`)
  }
})

test('the old stylesheet is gone', () => {
  assert.equal(existsSync(new URL('../style.css', import.meta.url)), false)
})

// Spec §11: a word of the dictionary written literally is a word the organization cannot change. The public verification
// page keeps fixed words on purpose (spec §4.6), so verify.ts is not scanned. An entry here needs a reason.
const DICTIONARY = /hồ sơ|đề nghị|văn bản|quy trình|người gửi|người duyệt|người nhận|đơn vị|phòng ban|việc cần làm/i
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

test('text reads on every light surface, and the edge of a control is seen', () => {
  const look = decl(block(readFileSync(new URL('../theme.css', import.meta.url), 'utf8'), '@theme {'))
  assert.equal(contrast('#000000', '#ffffff'), 21)
  const surfaces = ['canvas', 'paper', 'paper-soft', 'ash', 'row-hover', 'blue-tint', 'green-tint', 'amber-tint', 'red-tint']
  const sidebar = ['sidebar-bg', 'sidebar-chip', 'sidebar-active', 'sidebar-hover', 'sidebar-chip-hover']
  const check = (text: string, on: string[], least: number) => { for (const s of on) {
    const found = contrast(look['--color-' + text]!, look['--color-' + s]!)
    assert.ok(found >= least, `${text} on ${s} is ${found.toFixed(2)}:1`)
  } }
  check('fog', surfaces, 4.5)
  check('sidebar-muted', sidebar, 4.5)
  check('field', ['canvas', 'paper', 'paper-soft'], 3)
})

test('block rules hang off .vue-flow, so every board has them', () => {
  assert.match(readFileSync(join(ROOT, 'theme.css'), 'utf8'), /^\.vue-flow \.blk-step \{/m)
})
