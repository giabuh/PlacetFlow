// SPDX-License-Identifier: Apache-2.0
// The app portal (Tier 3, the first page after sign-in): every app sits behind the one gateway and the one Keycloak sign-in. The list lives in apps.json
// (docs/guides/CONFIGURATION.md); an entry with "needs": "chat" shows only while the team chat answers, "needs": "mcp" only while the MCP door is on.
import { readFileSync } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import type { AppEntry, AppIcon, AppsResponse, PortalApp, RunningServices } from './types.ts'

export const APPS: AppEntry[] = JSON.parse(readFileSync(new URL('./apps.json', import.meta.url), 'utf8'))
// The icons the web app draws (app/web/src/ui/AppIcon.vue); any other name falls back to a plain tile.
export const ICONS: readonly AppIcon[] = ['workspace', 'chat', 'account', 'app', 'growth']
const PING_TTL = 30_000

export function appsFor(apps: readonly AppEntry[], roles: readonly string[], running: RunningServices): PortalApp[] {
  return apps
    .filter((a) => a.roles.includes('*') || a.roles.some((r) => roles.includes(r)))
    .filter((a) => !a.needs || running[a.needs])
    .map(({ id, name, description, url, icon, external }) => ({ id, name, description, url, icon: ICONS.includes(icon as AppIcon) ? icon as AppIcon : 'app', external: Boolean(external) }))
}

let chatSeen: { ok: boolean; at: number } | null = null // { ok, at }
export function clearChatPing(): void { chatSeen = null }

// On when setup-chat.sh gave the bot a token and Mattermost answers; cached so the portal stays fast.
export async function chatRunning(env: NodeJS.ProcessEnv = process.env, fetcher: (input: string, init?: RequestInit) => Promise<{ ok: boolean }> = fetch): Promise<boolean> {
  if (!env.MATTERMOST_BOT_TOKEN || !env.MATTERMOST_URL) return false
  if (chatSeen && Date.now() - chatSeen.at < PING_TTL) return chatSeen.ok
  let ok = false
  try {
    ok = (await fetcher(`${env.MATTERMOST_URL}/api/v4/system/ping`, { signal: AbortSignal.timeout(1500) })).ok
  } catch { /* chat profile off or still starting */ }
  chatSeen = { ok, at: Date.now() }
  return ok
}

type AppRoutesCtx = {
  deps?: {
    isChatRunning?: () => Promise<boolean>
    mcpEnabled?: () => boolean
  }
}

export function appRoutes(app: Pick<FastifyInstance, 'get'>, { deps: { isChatRunning = chatRunning, mcpEnabled = () => process.env.MCP_ENABLED === '1' } = {} }: AppRoutesCtx = {}): void {
  app.get('/api/apps', async (req): Promise<AppsResponse> => ({ apps: appsFor(APPS, req.user.roles, { chat: await isChatRunning(), mcp: mcpEnabled() }) }))
}
