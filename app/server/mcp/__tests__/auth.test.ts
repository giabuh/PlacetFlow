// SPDX-License-Identifier: Apache-2.0
// The /mcp token verifier: only a token issued to placetflow-mcp, for the door's audience, by our issuer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } from 'jose'
import { createVerifyMcp, MCP_CLIENT, resourceOf } from '../auth.ts'
import type { McpAuthError } from '../types.ts'

const issuer = 'http://kc/realms/placetflow'
const resource = 'http://localhost:9080/mcp'
const { publicKey, privateKey } = await generateKeyPair('RS256')
const jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256' }] })
const verify = createVerifyMcp({ jwks, issuer, resource })

const sign = ({ aud = [resource, 'x'], azp = MCP_CLIENT, iss = issuer, exp = '5m' }: { aud?: string | string[]; azp?: string; iss?: string; exp?: string | number } = {}) =>
  new SignJWT({ azp, preferred_username: 'nv.mkt' }).setProtectedHeader({ alg: 'RS256' })
    .setSubject('u1').setIssuer(iss).setAudience(aud).setExpirationTime(exp).sign(privateKey)
const refused = async (p: Promise<unknown>, sent = true) => assert.rejects(p, (e: McpAuthError) => e.status === 401 && e.sent === sent)

test('verifyMcp accepts a token for the door and returns the person', async () => {
  const r = await verify(`Bearer ${await sign()}`)
  assert.deepEqual({ sub: r.sub, username: r.username }, { sub: 'u1', username: 'nv.mkt' })
  assert.equal(typeof r.exp, 'number')
})

test('verifyMcp refuses a web token', async () => refused(verify(`Bearer ${await sign({ azp: 'placetflow-web', aud: resource })}`)))

test('verifyMcp refuses another audience', async () => refused(verify(`Bearer ${await sign({ aud: 'https://other/mcp' })}`)))

test('verifyMcp refuses another issuer and an expired token', async () => {
  await refused(verify(`Bearer ${await sign({ iss: 'http://evil/realms/x' })}`))
  await refused(verify(`Bearer ${await sign({ exp: Math.floor(Date.now() / 1000) - 60 })}`))
})

test('verifyMcp without a header is a 401 with sent false', async () => {
  await refused(verify(undefined), false)
  await refused(verify('Basic abc'), false)
})

test('the right client with another audience, and the right audience from another client, are both refused', async () => {
  await refused(verify(`Bearer ${await sign({ azp: MCP_CLIENT, aud: 'placetflow-web' })}`))
  await refused(verify(`Bearer ${await sign({ azp: 'placetflow-bff', aud: resource })}`))
})

test('a verifier without an issuer or without a resource cannot be built', () => {
  assert.throws(() => createVerifyMcp({ jwks, issuer: '', resource }))
  assert.throws(() => createVerifyMcp({ jwks, issuer, resource: '' }))
})

test('resourceOf follows PUBLIC_URL', () => {
  assert.equal(resourceOf({}), 'http://localhost:9080/mcp')
  assert.equal(resourceOf({ PUBLIC_URL: 'https://x.y' }), 'https://x.y/mcp')
})

test('F5 verifyMcp refuses a token that names no person', async () => {
  const t = (sub?: string) => new SignJWT({ azp: MCP_CLIENT, ...(sub !== undefined && { sub }) }).setProtectedHeader({ alg: 'RS256' }).setIssuer(issuer).setAudience(resource).setExpirationTime('5m').sign(privateKey)
  await refused(verify(`Bearer ${await t()}`))
  await refused(verify(`Bearer ${await t('')}`))
})

test('resourceOf drops trailing slashes of PUBLIC_URL', () => {
  assert.equal(resourceOf({ PUBLIC_URL: 'https://x.example///' }), 'https://x.example/mcp')
  assert.equal(resourceOf({}), 'http://localhost:9080/mcp')
})
