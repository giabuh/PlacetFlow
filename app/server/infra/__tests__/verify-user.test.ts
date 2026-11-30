// SPDX-License-Identifier: Apache-2.0
// verifyUser keeps the step-up claims (acr, auth_time, sid) that the passkey check reads; a local key set stands in for Keycloak.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from 'jose'
import { verifyUser } from '../platform.ts'

import type { HttpError } from '../../errors.ts'

const { publicKey, privateKey } = await generateKeyPair('RS256')
const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', use: 'sig', kid: 'k1' }
const keys = createLocalJWKSet({ keys: [jwk] })
const sign = (claims: Record<string, unknown>) => new SignJWT({ preferred_username: 'tp', realm_access: { roles: ['tp'] }, ...claims })
  .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject('u-1').setExpirationTime('5m').sign(privateKey)
const user = async (claims: Record<string, unknown>) => verifyUser(`Bearer ${await sign(claims)}`, keys)

test('verifyUser returns acr, authTime and sid from the token', async () => {
  const u = await user({ acr: 'passkey', auth_time: 1_800_000_000, sid: 's-1' })
  assert.deepEqual([u.id, u.acr, u.authTime, u.sid], ['u-1', 'passkey', 1_800_000_000, 's-1'])
})

test('a missing or wrongly typed claim reads as null, never as a proof', async () => {
  assert.deepEqual(Object.values(await user({})).slice(-3), [null, null, null])
  const u = await user({ acr: 1, auth_time: '1800000000', sid: 7 })
  assert.deepEqual([u.acr, u.authTime, u.sid], [null, null, null])
})

test('a plugin token is refused and a token signed by another key is invalid', async () => {
  await assert.rejects(user({ azp: 'plugin-x' }), (e: unknown) => (e as HttpError).status === 403)
  const other = await generateKeyPair('RS256')
  const forged = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject('u').setExpirationTime('5m').sign(other.privateKey)
  await assert.rejects(verifyUser(`Bearer ${forged}`, keys), (e: unknown) => (e as HttpError).status === 401)
})

test('verifyUser returns azp, which the /api hook needs to refuse MCP tokens', async () => {
  assert.equal((await user({ azp: 'placetflow-mcp' })).azp, 'placetflow-mcp')
})
