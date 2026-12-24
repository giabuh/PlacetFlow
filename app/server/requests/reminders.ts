// SPDX-License-Identifier: Apache-2.0
// Who reminded this person of which open task, and when (D63). A reminder is a row of api.chat_outbox, with chat or without
// (ekg/ban-tin-routes.ts writes it); it is read for the person it went to only, and leaves the screen with its task.
import type { gw as platformGw } from '../infra/platform.ts'
import type { Reminder } from './types.ts'

// shortcut: the newest 200 reminders of a person; an older one no longer shows.
const LIMIT = 200

export async function remindersOf(gw: typeof platformGw, svc: string, username: string, log: { warn: (o: object, msg: string) => void }): Promise<Map<string, Reminder>> {
  // A list without its reminders is better than no list.
  const rows = await gw<{ viec: string[]; nguoi_nhac: string; created_at: string }[]>(svc,
    `/data/chat_outbox?select=viec,nguoi_nhac,created_at&viec=not.is.null&target=eq.${encodeURIComponent(`dm:${username}`)}&order=created_at.desc&limit=${LIMIT}`)
    .catch((err: unknown) => { log.warn({ err }, 'reminders unavailable'); return [] })
  const newest = new Map<string, Reminder>()
  for (const r of Array.isArray(rows) ? rows : []) for (const id of r.viec) if (!newest.has(id)) newest.set(id, { by: r.nguoi_nhac, at: r.created_at })
  return newest
}
