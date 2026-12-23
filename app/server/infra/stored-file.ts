// SPDX-License-Identifier: Apache-2.0
// The answer of every route that hands out an uploaded file. The name comes from its key; where it is stored is never told.
import type { FastifyReply } from 'fastify'

// What a browser may draw by itself. Everything else is a download, and what POST /api/files does not take has no type of its own:
// a page or a drawing with a script in it never runs on this address.
const SHOWN = new Set(['application/pdf', 'image/png', 'image/jpeg'])

export async function sendStored(reply: FastifyReply, res: Response, key: string): Promise<FastifyReply> {
  const given = res.headers.get('content-type') ?? ''
  const type = given.split(';')[0]!.trim().toLowerCase()
  const known = SHOWN.has(type) || type === 'text/plain'
  return reply
    .header('Content-Type', known ? given : 'application/octet-stream')
    .header('Content-Disposition', `${SHOWN.has(type) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(key.slice(key.lastIndexOf('/') + 1))}`)
    .header('X-Content-Type-Options', 'nosniff')
    // Who may read it is asked every time, and a shared computer keeps no copy.
    .header('Cache-Control', 'no-store')
    .send(Buffer.from(await res.arrayBuffer()))
}
