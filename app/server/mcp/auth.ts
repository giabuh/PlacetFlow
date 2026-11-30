// SPDX-License-Identifier: Apache-2.0
// Who may call /mcp: a token Keycloak issued to placetflow-mcp, for this door's audience, by our issuer. Sign-in tokens
// (placetflow-web) are refused here as MCP tokens are refused on /api, so a stolen one buys nothing on the other side.
import { jwtVerify } from 'jose'
import type { JWTPayload } from 'jose'
import { HttpError } from '../errors.ts'
import { jwks } from '../infra/platform.ts'
import type { McpAuthError, McpPrincipal, VerifyMcp } from './types.ts'

type VerifyKeys = Parameters<typeof jwtVerify>[1]

export const MCP_CLIENT = 'placetflow-mcp'
export const resourceOf = (env: Record<string, string | undefined> = process.env): string => `${(env.PUBLIC_URL ?? 'http://localhost:9080').replace(/\/+$/, '')}/mcp`

export function createVerifyMcp({ jwks, issuer, resource }: { jwks: VerifyKeys; issuer: string | undefined; resource: string | undefined }): VerifyMcp {
  // jwtVerify skips a check whose option is undefined, so an empty one must stop the build, not weaken the check.
  if (!issuer || !resource) throw new Error('MCP token check needs TOKEN_ISSUER and a resource URL')
  return async (header: string | undefined): Promise<McpPrincipal> => {
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null
    const refuse = (message: string): McpAuthError => Object.assign(new HttpError(401, message), { sent: Boolean(token) })
    if (!token) throw refuse('Chưa đăng nhập')
    let payload: JWTPayload & { azp?: unknown; preferred_username?: string }
    try { ({ payload } = await jwtVerify(token, jwks, { issuer, audience: resource })) } catch { throw refuse('Token không hợp lệ') }
    if (payload.azp !== MCP_CLIENT) throw refuse('Token không dành cho cửa MCP')
    if (typeof payload.sub !== 'string' || !payload.sub) throw refuse('Token không có người dùng')
    return { sub: payload.sub, username: payload.preferred_username, exp: payload.exp }
  }
}

export const defaultVerifyMcp = (): VerifyMcp => createVerifyMcp({ jwks, issuer: process.env.TOKEN_ISSUER, resource: resourceOf() })
