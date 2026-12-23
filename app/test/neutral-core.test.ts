// SPDX-License-Identifier: Apache-2.0
// The workflow is the central abstraction: no application code may know one business. The Studio began with enrollment, so
// its words are what would leak. Templates, fixtures, sample data, dev mocks (web/dev), tests and SQL history are not scanned
// or are listed here; everything else that says one of these words needs an entry with a reason.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('../../', import.meta.url).pathname
// The image is built from app/ alone: hub/ is not there, and its entries are not checked then.
const SCANNED = ['app/server', 'app/web/src', 'app/web', 'hub/src'].filter((dir) => existsSync(join(ROOT, dir)))
const present = (path: string) => !path.startsWith('hub/') || SCANNED.includes('hub/src')
// Substrings, so that placementPage, studentOptions and paymentOut count too. "replacement" does not, nor does ./lop.ts, the
// Vietnamese name of the shared class lists.
const WORDS = /(?<!re)placement|enroll?(?:ment|ed|s?\b)|student|payment|tuition|\bfees?\b|soBuoi|\blop\b(?!\.ts)|reviewOne|reviewTwo|học viên|ghi danh|xếp lớp|học phí|\b(?:hoc[ -]?vien|ghi[ -]?danh|xep[ -]?lop|hoc[ -]?phi)\b|ghiDanh/iu

// A path ending in / covers a folder.
const FREE: Record<string, string> = {
  'app/server/studio/enrollment/': 'the adapter for applications of the earlier Studio',
  'app/server/documents/': 'the certificate built from the sample student list; its fields are stored data',
  'app/web/src/features/documents/': 'shows that certificate; the names come from its API',
  'app/server/studio/templates.ts': 'templates: sample workflows a designer copies',
  'app/web/src/features/canvas/StudioPanel.vue': 'the editor of the earlier Studio',
  'app/web/src/features/canvas/components/StudioGuest.vue': 'the editor of the earlier Studio',
  'app/web/src/features/canvas/components/StudioHistory.vue': 'the editor of the earlier Studio',
  'app/web/src/features/canvas/components/StudioImpact.vue': 'the editor of the earlier Studio',
  'app/web/src/features/canvas/components/StudioPresets.vue': 'the editor of the earlier Studio',
  'app/web/src/features/canvas/components/StudioSuggestion.vue': 'the editor of the earlier Studio',
  'app/web/src/features/requests/Enrollment.vue': 'reception of the earlier Studio',
  'app/web/src/features/requests/CustomerHistory.vue': 'what a customer of the earlier Studio sent',
  'app/web/src/features/intake/': 'the public form of the earlier Studio',
}
// Files that belong to everyone and may only point at the adapter, or use a word in another sense: at most this many lines.
// Lower a number when lines go. Raising one means a business is moving into the core.
const CAPPED: Record<string, [lines: number, reason: string]> = {
  'app/server/studio/kind.ts': [6, 'picks the adapter for a draft without a kind'],
  'app/server/studio/release.ts': [3, 'picks the adapter that builds the files'],
  'app/server/studio/routes.ts': [3, 'registers the adapter routes; the API names the kind'],
  'app/server/requests/access.ts': [2, 'asks the adapter for the released page and its reviewer rule'],
  'app/server/requests/routes.ts': [2, 'asks the adapter for the released page'],
  'app/server/requests/types.ts': [1, 'the type of that page'],
  'app/web/src/App.vue': [4, 'shows reception only when an application of the earlier Studio exists'],
  'hub/src/worker/rules.ts': [12, 'describes packages of the earlier format already in the catalog'],
  'app/server/ai/agent.ts': [1, 'student_id: personal data kept away from the model'],
  'app/server/mcp/che.ts': [1, 'student_id: personal data masked in answers'],
  'app/server/mcp/types.ts': [1, 'a field of the document API'],
  'app/server/mcp/tools/cong-viec.ts': [1, 'a field of the document API'],
  'hub/src/worker/api.ts': [2, 'reviewOne: the route that shows one package under review'],
}

const textOf = (path: string) => readFileSync(join(ROOT, path), 'utf8')
// Comments may explain where a business went; only code is checked. Line numbers stay those of the file.
const codeOf = (text: string) => text.replace(/<!--[\s\S]*?-->|^[ \t]*\/\*[\s\S]*?\*\//gm, (c) => c.replace(/[^\n]/g, '')).replace(/(^|\s)\/\/ .*$/gm, '$1')
const hitsIn = (text: string) => codeOf(text).split('\n').flatMap((line, i) => WORDS.test(line) ? [`${i + 1}: ${line.trim().slice(0, 140)}`] : [])
const files = SCANNED.flatMap((dir) => (readdirSync(join(ROOT, dir), { recursive: dir !== 'app/web' }) as string[])
  .map((f) => dir + '/' + f.replaceAll('\\', '/'))
  .filter((f) => (dir === 'app/web' ? f.endsWith('.html') : /\.(ts|vue|html)$/.test(f)) && !f.includes('/__tests__/') && !f.endsWith('.test.ts')))
const isFree = (f: string) => Object.keys(FREE).some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p))

test('the guard sees the words in any form and leaves other words alone', () => {
  for (const s of ["step === 'placement'", 'placementPage', 'Enrollment', 'enrolled', 'studentOptions', 'paymentOut', "['lop', 'soBuoi']", 'Ghi danh mới', 'Xếp lớp', '/ghi-danh/'])
    assert.equal(hitsIn(s).length, 1, s)
  for (const s of ['a replacement', 'const a = 1 // enrollment', '<!-- the enrollment\nStudio -->', "from './lop.ts'", 'feedback', 'học', 'develop']) assert.deepEqual(hitsIn(s), [], s)
  assert.deepEqual(hitsIn("\n// note\nopen('http://x/ghi-danh')"), ["3: open('http://x/ghi-danh')"])
  assert.ok(files.length > 300, 'the scan reads the application')
})

test('application code knows no enrollment outside the adapter and the listed files', () => {
  const over = files.filter((f) => !isFree(f)).flatMap((f) => {
    const hits = hitsIn(textOf(f))
    return hits.length > (CAPPED[f]?.[0] ?? 0) ? [`${f} (${hits.length} lines, ${CAPPED[f]?.[0] ?? 0} allowed)\n  ${hits.join('\n  ')}`] : []
  })
  assert.deepEqual(over, [], 'Move the business to a template or the workflow configuration:\n' + over.join('\n'))
})

test('every entry still names a file that needs it', () => {
  for (const p of [...Object.keys(FREE), ...Object.keys(CAPPED)].filter(present)) assert.ok(existsSync(join(ROOT, p)), p + ' is gone: drop the entry')
  for (const [f, [lines]] of Object.entries(CAPPED).filter(([f]) => present(f))) assert.equal(hitsIn(textOf(f)).length, lines, f + ': set the number to the lines left')
  for (const p of Object.keys(FREE)) {
    const within = statSync(join(ROOT, p)).isDirectory() ? files.filter((f) => f.startsWith(p)) : [p]
    assert.ok(within.some((f) => hitsIn(textOf(f)).length), p + ' needs no entry any more')
  }
})
