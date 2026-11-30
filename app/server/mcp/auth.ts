// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Who may call /mcp: a token Keycloak issued to placetflow-mcp, for this door's audience, by our issuer. Sign-in tokens
// (placetflow-web) are refused here as MCP tokens are refused on /api, so a stolen one buys nothing on the other side.
import { jwtVerify } from 'jose'
import { HttpError } from '../errors.ts'
import { jwks } from '../infra/platform.ts'

export const MCP_CLIENT = 'placetflow-mcp'
export const resourceOf = (env = process.env) => `${(env.PUBLIC_URL ?? 'http://localhost:9080').replace(/\/+$/, '')}/mcp`

export function createVerifyMcp({ jwks, issuer, resource }) {
  // jwtVerify skips a check whose option is undefined, so an empty one must stop the build, not weaken the check.
  if (!issuer || !resource) throw new Error('MCP token check needs TOKEN_ISSUER and a resource URL')
  return async (header) => {
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null
    const refuse = (message) => Object.assign(new HttpError(401, message), { sent: Boolean(token) })
    if (!token) throw refuse('Chưa đăng nhập')
    let payload
    try { ({ payload } = await jwtVerify(token, jwks, { issuer, audience: resource })) } catch { throw refuse('Token không hợp lệ') }
    if (payload.azp !== MCP_CLIENT) throw refuse('Token không dành cho cửa MCP')
    if (typeof payload.sub !== 'string' || !payload.sub) throw refuse('Token không có người dùng')
    return { sub: payload.sub, username: payload.preferred_username, exp: payload.exp }
  }
}

export const defaultVerifyMcp = () => createVerifyMcp({ jwks, issuer: process.env.TOKEN_ISSUER, resource: resourceOf() })
