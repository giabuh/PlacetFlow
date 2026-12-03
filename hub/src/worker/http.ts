// SPDX-License-Identifier: Apache-2.0
export class HubError extends Error {
  declare status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } })

export function withSecurity(res: Response): Response {
  const r = new Response(res.body, res)
  r.headers.set('Content-Security-Policy', "default-src 'self'; img-src 'self' https://avatars.githubusercontent.com; style-src 'self' 'unsafe-inline'")
  r.headers.set('X-Content-Type-Options', 'nosniff')
  r.headers.set('Referrer-Policy', 'same-origin')
  return r
}

export async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  const text = await req.text()
  if (new TextEncoder().encode(text).length > maxBytes) throw new HubError(413, 'Thân yêu cầu quá lớn')
  try { return JSON.parse(text) } catch { throw new HubError(400, 'Thân yêu cầu không phải JSON') }
}

export function guardWrite(req: Request): void {
  const ok = (req.method === 'DELETE' || (req.method === 'POST' && (req.headers.get('content-type') ?? '').startsWith('application/json')))
    && req.headers.get('origin') === new URL(req.url).origin
  if (!ok) throw new HubError(403, 'Yêu cầu không hợp lệ')
}
