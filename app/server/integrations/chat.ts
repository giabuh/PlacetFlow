// SPDX-License-Identifier: Apache-2.0
// Team chat (Mattermost, --profile chat). The free edition signs people in only through "GitLab" SSO, so Mattermost
// is pointed at Keycloak for the login and token steps and at this route for the user lookup: Keycloak's own userinfo
// refuses tokens without the openid scope, and asking for that scope switches Mattermost to its paid OpenID provider.

import type { FastifyInstance } from 'fastify'
import type { RecordName } from '../org/record-name.ts'
import type { ChatUserResponse, GitlabUserInput } from './types.ts'

// Mattermost usernames: lowercase, start with a letter, at most 22 characters.
const MM_NAME_MAX = 22
// Names Mattermost keeps for itself; it would give such a person a random name the bot cannot find.
const MM_RESERVED = new Set(['admin', 'all', 'channel', 'here', 'matterbot', 'system', 'everyone'])

// The Mattermost username of a Keycloak username; the notifier finds people by it.
export function mmUsername(username: unknown): string {
  let name = String(username ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '-')
  if (!/^[a-z]/.test(name) || MM_RESERVED.has(name)) name = `u${name}`
  // shortcut: two Keycloak usernames sharing their first 22 characters collide; Mattermost refuses the second one.
  return name.slice(0, MM_NAME_MAX)
}

// The GitLab-shaped user Mattermost reads. `id` must be a number: the first 52 bits of the Keycloak user id stay
// exact in JSON and do not change, so the same person always lands on the same Mattermost account.
export function gitlabUser(user: GitlabUserInput): ChatUserResponse {
  const hex = String(user.id ?? '').replace(/-/g, '')
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error('token has no Keycloak user id')
  const username = mmUsername(user.username)
  // Mattermost requires an email; email notifications are off, so a placeholder only has to be well formed.
  const email = user.email || `${username}@users.invalid`
  // Mattermost splits `name` at the first space into first and last name and shows "first last": family name first
  // keeps the Vietnamese order (Nguyễn Văn An).
  return { id: parseInt(hex.slice(0, 13), 16), username, email, name: user.name || username }
}

export function chatRoutes(app: FastifyInstance, { recordName }: { recordName: RecordName }): void {
  // Called by Mattermost (server to server) with the token Keycloak issued to the placetflow-chat client.
  app.get('/api/chat/user', async (req): Promise<ChatUserResponse> => gitlabUser({ ...req.user, name: await recordName(req.user.username) }))
}
