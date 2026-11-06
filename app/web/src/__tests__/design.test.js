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
  const canvas = readFileSync(new URL('../features/canvas/Canvas.vue', import.meta.url), 'utf8')
  assert.match(canvas, /data-theme-legacy/)
  assert.match(canvas, /provide\('legacyTheme', true\)/)
})
