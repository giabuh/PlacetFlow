// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { runSnippet } from '../run-snippet.ts'

const IMG = `ghcr.io/x/mst@sha256:${'a'.repeat(64)}`
const args = (runtime?: { image: string }) => ({ manifest: { id: 'mst-check', ...(runtime ? { runtime } : {}) }, clientId: 'plugin-mst-check', gatewayUrl: 'https://pf.example', tokenUrl: 'https://pf.example/auth/token' })

test('the snippet carries the hardening flags, the four variables and no secret', () => {
  const r = runSnippet(args({ image: IMG }))
  for (const part of ['--restart unless-stopped', '--read-only', '--cap-drop ALL', '--security-opt no-new-privileges:true', 'PLACETFLOW_URL', 'KEYCLOAK_TOKEN_URL', "PLUGIN_CLIENT_ID='plugin-mst-check'", IMG]) assert.ok(r.docker.includes(part), part)
  for (const part of ['restart: unless-stopped', 'read_only: true', 'cap_drop: [ALL]', 'security_opt: ["no-new-privileges:true"]', `image: "${IMG}"`]) assert.ok(r.compose.includes(part), part)
  assert.ok(r.docker.includes('<dán khoá bí mật>') && r.compose.includes('PLUGIN_CLIENT_SECRET: "<dán khoá bí mật>"'))
  assert.equal(r.note, null)
})

test('without an image there is a note and no command; a quote in a value cannot break out of the shell line', () => {
  const r = runSnippet(args())
  assert.deepEqual([r.docker, r.compose], ['', ''])
  assert.match(r.note!, /README/)
  assert.ok(runSnippet({ ...args({ image: IMG }), gatewayUrl: "x'; rm -rf /; '" }).docker.includes(`'x'\\''; rm -rf /; '\\'''`))
})

test('a localhost address gets a note to replace it', () => {
  const r = runSnippet({ ...args({ image: IMG }), gatewayUrl: 'http://localhost:9080', tokenUrl: 'http://localhost:9080/auth/token' })
  assert.match(r.note!, /localhost.*thay/)
  assert.equal(runSnippet({ ...args({ image: IMG }), gatewayUrl: 'https://localhostel.example' }).note, null)
})

test('every loopback spelling gets the note', () => {
  for (const u of ['http://127.0.0.1:9080', 'http://0.0.0.0:9080', 'http://[::1]:9080', 'http://localhost']) assert.match(runSnippet({ ...args({ image: IMG }), gatewayUrl: u }).note!, /thay/, u)
})
