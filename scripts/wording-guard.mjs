#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The wording guard (spec §4.8): nothing a company can reach holds a school word. API answers as administrator and staff,
// static HTML, the built JS and CSS those pages name, one issued paper, and the login page. Not covered: the rendered DOM
// beyond strings in the bundle, and model output. Run by scripts/e2e-sach.sh, which has the tokens and the ids.
import { execFileSync } from 'node:child_process'
import { loadWords, findSchoolWords } from '../app/server/school-words.js'

const { ADMIN_TOKEN, STAFF_TOKEN, TASK_TOKEN, TASK_ID, DOC_ID, PDF_FILE } = process.env
const PUB = 'http://localhost:8000'
const WORDS = loadWords(new URL('../app/examples/school-words.txt', import.meta.url))
const BOTH_PATHS = ['/config', '/roles', '/processes', '/tasks', '/requests', '/documents', '/overview', '/insights/processes']
// Part E1 adds /admin/builder/catalog here.
const ADMIN_PATHS = ['/admin/processes']
const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` } })

async function get(url, options) {
  const res = await fetch(url, options)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

const orgName = JSON.parse(await get(`${PUB}/api/config`, bearer(ADMIN_TOKEN))).orgName
let hits = 0

function scan(where, text) {
  const found = findSchoolWords(text, WORDS, orgName)
  console.log(`${found.length ? 'FAIL' : 'ok  '} wording: ${where}${found.length ? ` (${[...new Set(found)].join(', ')})` : ''}`)
  hits += found.length
}

for (const path of BOTH_PATHS) {
  scan(`admin ${path}`, await get(`${PUB}/api${path}`, bearer(ADMIN_TOKEN)))
  scan(`staff ${path}`, await get(`${PUB}/api${path}`, bearer(STAFF_TOKEN)))
}
for (const path of ADMIN_PATHS) scan(`admin ${path}`, await get(`${PUB}/api${path}`, bearer(ADMIN_TOKEN)))
scan('a task', await get(`${PUB}/api/tasks/${TASK_ID}`, bearer(TASK_TOKEN)))
scan('public verification', await get(`${PUB}/public/verify/${DOC_ID}`))

// The pages, and every asset they name, following the imports inside the bundles.
const seen = new Set()

async function crawl(path) {
  if (seen.has(path)) return
  seen.add(path)
  const text = await get(PUB + path)
  scan(`static ${path}`, text)
  for (const m of text.matchAll(/\/?assets\/[\w.-]+\.(?:js|css)/g)) await crawl(`/${m[0].replace(/^\//, '')}`)
}

await crawl('/')
await crawl(`/v/${DOC_ID}`)
scan('the paper', execFileSync('pdftotext', ['-layout', PDF_FILE, '-'], { encoding: 'utf8' }))
const login = new URL('http://localhost:8080/realms/dxos/protocol/openid-connect/auth')
for (const [k, v] of Object.entries({ client_id: 'dxos-web', response_type: 'code', scope: 'openid', redirect_uri: `${PUB}/` })) login.searchParams.set(k, v)
scan('the login page', await get(login))
console.log(hits ? `${hits} school words found` : 'No school word found')
process.exit(hits ? 1 : 0)
