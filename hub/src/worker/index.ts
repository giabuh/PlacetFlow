// SPDX-License-Identifier: Apache-2.0
import type { ExecutionContext } from '@cloudflare/workers-types'
import { authRoutes } from './auth.ts'
import { apiRoutes } from './api.ts'
import { HubError, json, withSecurity } from './http.ts'
import type { HubEnv } from './types.ts'

async function route(req: Request, env: HubEnv, ctx: ExecutionContext): Promise<Response> {
  return (await authRoutes(req, env, ctx)) ?? (await apiRoutes(req, env)) ?? json({ message: 'Không tìm thấy' }, 404)
}

export default {
  async fetch(req: Request, env: HubEnv, ctx: ExecutionContext): Promise<Response> {
    try {
      return withSecurity(await route(req, env, ctx))
    } catch (e) {
      if (e instanceof HubError) return withSecurity(json({ message: e.message }, e.status))
      console.error(e)
      return withSecurity(json({ message: 'Lỗi máy chủ' }, 500))
    }
  },
}
