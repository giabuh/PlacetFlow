#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The wording guard (spec §4.8): nothing a company can reach holds a school word. API answers as administrator and staff,
// static HTML, the built JS and CSS those pages name, one issued paper, and the login page. Not covered: the rendered DOM
// beyond strings in the bundle, and model output. Run by scripts/e2e-sach.sh, which has the tokens and the ids.
import { execFileSync } from 'node:child_process'
import { loadWords, findSchoolWords, htmlText, jsonStrings, missingEvidence } from '../app/eval/school-words.ts'

const { ADMIN_TOKEN, STAFF_TOKEN, TASK_TOKEN, TASK_ID, DOC_ID, PDF_FILE } = process.env
const PUB = process.env.PLACETFLOW_URL ?? 'http://localhost:9080'
const WORDS = loadWords(new URL('../app/examples/school-words.txt', import.meta.url))
const BOTH_PATHS = ['/config', '/roles', '/processes', '/tasks', '/requests', '/documents', '/overview', '/insights/processes']
const ADMIN_PATHS = ['/admin/processes', '/admin/builder/catalog']
const bearer = (token: string | undefined): RequestInit => ({ headers: { authorization: `Bearer ${token}` } })

async function get(url: string | URL, options?: RequestInit): Promise<string> {
  const res = await fetch(url, options)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

const orgName = (JSON.parse(await get(`${PUB}/api/config`, bearer(ADMIN_TOKEN))) as { orgName: string }).orgName
let hits = 0
let scanned = 0
const problems: string[] = []

// A green run must come from scans that read something: these are the answers that cannot be empty for anyone.
function need(where: string, ok: boolean, what: string): void {
  if (!ok) { console.log(`FAIL evidence: ${where} ${what}`); problems.push(`${where}: ${what}`) }
}

// The raw text, then, for JSON, every decoded string: an escape such as \n or \u00ea cannot hide a word.
function scan(where: string, text: string, extra: string[] = []): void {
  scanned += text.length
  const found = [text, ...jsonStrings(text), ...extra].flatMap((t) => findSchoolWords(t, WORDS, orgName))
  console.log(`${found.length ? 'FAIL' : 'ok  '} wording: ${where}${found.length ? ` (${[...new Set(found)].join(', ')})` : ''}`)
  hits += found.length
}

need('/config', !!orgName, 'has no orgName')
// Never empty for anyone: the roles and the processes of a deployed organization. Staff /tasks, /requests, /documents,
// /overview and /insights may be legitimately empty for that user, so only the admin-only list and these are required.
const NON_EMPTY = new Set(['/roles', '/processes'])
for (const path of BOTH_PATHS) {
  for (const [who, token] of [['admin', ADMIN_TOKEN], ['staff', STAFF_TOKEN]] as const) {
    const body = await get(`${PUB}/api${path}`, bearer(token))
    if (NON_EMPTY.has(path)) need(`${who} ${path}`, jsonStrings(body).length > 0, 'answered nothing')
    scan(`${who} ${path}`, body)
  }
}
for (const path of ADMIN_PATHS) {
  const body = await get(`${PUB}/api${path}`, bearer(ADMIN_TOKEN))
  need(`admin ${path}`, jsonStrings(body).length > 0, 'answered nothing')
  scan(`admin ${path}`, body)
}
const taskBody = await get(`${PUB}/api/tasks/${TASK_ID}`, bearer(TASK_TOKEN))
need('a task', jsonStrings(taskBody).length > 0, 'answered nothing')
scan('a task', taskBody)
scan('public verification', await get(`${PUB}/public/verify/${DOC_ID}`))

// The pages, and every asset they name, following the imports inside the bundles.
const seen = new Set<string>()
const assets: { path: string; size: number }[] = []

async function crawl(path: string): Promise<void> {
  if (seen.has(path)) return
  seen.add(path)
  const text = await get(PUB + path)
  scan(`static ${path}`, text)
  if (/\.(js|css)$/.test(path)) assets.push({ path, size: text.length })
  for (const m of text.matchAll(/\/?assets\/[\w.-]+\.(?:js|css)/g)) await crawl(`/${m[0].replace(/^\//, '')}`)
}

await crawl('/')
await crawl(`/v/${DOC_ID}`)
const paperText = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', PDF_FILE!, '-'], { encoding: 'utf8' })
scan('the paper', paperText)
const login = new URL(`${PUB}/auth/realms/placetflow/protocol/openid-connect/auth`)
for (const [k, v] of Object.entries({ client_id: 'placetflow-web', response_type: 'code', scope: 'openid', redirect_uri: `${PUB}/` })) login.searchParams.set(k, v)
const loginPage = await get(login)
// The page as a reader sees it: tags gone (as a space and as nothing: "sinh<b></b>viên"), entities decoded.
scan('the login page', loginPage, [htmlText(loginPage), htmlText(loginPage, '')])
for (const m of missingEvidence({ assets, paperText, orgName, scanned })) need('the guard', false, `read less than it needs: ${m}`)
console.log(`Read ${scanned} characters, ${assets.length} assets: ${assets.map((a) => `${a.path} ${a.size}`).join(', ')}`)
console.log(hits ? `${hits} school words found` : 'No school word found')
if (problems.length) console.log(`${problems.length} scans read too little`)
process.exit(hits || problems.length ? 1 : 0)
