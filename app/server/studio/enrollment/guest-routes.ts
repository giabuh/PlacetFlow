// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Ctx } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import { guestInput, type AccessMode, type GuestForm } from './guest.ts'
import { validId } from '../http.ts'
import { digest, freshToken, matchesVerifier } from './guest-secrets.ts'

const closed = () => new HttpError(404, 'Biểu mẫu không còn nhận đăng ký.')
const denied = () => new HttpError(403, 'Không thể mở biểu mẫu. Kiểm tra thông tin truy cập.')
const wait = () => new HttpError(429, 'Đã thử nhiều lần. Vui lòng thử lại sau.')
const reads = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }
const writes = { bodyLimit: 4096, config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }
function pageId(req: FastifyRequest, reply: FastifyReply) {
  reply.header('Cache-Control','no-store')
  const { page } = req.params as { page: string }
  if (!validId(page)) throw closed()
  return page
}
export function guestRoutes(app: FastifyInstance, { gw, bffToken }: Pick<Ctx, 'gw' | 'bffToken'>) {
  app.get('/ghi-danh/:page', (_req, reply) => reply.sendFile('ghi-danh.html'))
  async function read(req: FastifyRequest, reply: FastifyReply, customer: string | null) {
    const page = pageId(req,reply)
    const result = await gw<GuestForm | { mode: AccessMode } | null>(await bffToken(), '/data/rpc/studio_access', {
      method: 'POST', body: { p_page: page, p_customer: customer, p_digest: null },
    })
    if (!result) throw closed()
    if (customer && 'mode' in result) throw denied()
    return result
  }
  app.get('/public/ghi-danh/:page', reads, (req,reply) => read(req,reply,null))
  app.get('/api/studio/customer/:page', reads, (req,reply) => read(req,reply,req.user.id))
  app.post('/public/ghi-danh/:page/unlock', writes, async (req,reply) => {
    const page = pageId(req,reply)
    const secret = (req.body as { secret?: unknown })?.secret
    if (typeof secret !== 'string' || !secret || secret.length > 128) throw denied()
    const token = await bffToken()
    const [gate] = await gw<{ verifier: string | null }[]>(token,
      '/data/studio_guest_page?select=verifier&id=eq.' + page + '&used_at=is.null&expires=gt.now')
    if (!gate?.verifier) throw closed()
    const valid = await matchesVerifier(secret,gate.verifier)
    const session = freshToken()
    const result = await gw<GuestForm | { status: string } | null>(token, '/data/rpc/studio_unlock', {
      method: 'POST', body: { p_page: page, p_valid: valid, p_digest: digest(session) },
    })
    if (!result) throw closed()
    if ('status' in result) throw result.status === 'wait' ? wait() : denied()
    return { form: result, session }
  })
  async function submit(req: FastifyRequest, reply: FastifyReply, customer: string | null) {
    const page = pageId(req,reply)
    const data = guestInput(req.body)
    if (!data) throw new HttpError(400, 'Kiểm tra lại tên, số điện thoại và khóa học.')
    const session = req.headers['x-intake-session']
    const status = await gw<string>(await bffToken(), '/data/rpc/studio_submit', {
      method: 'POST', body: { p_page: page, p_request: data.request, p_name: data.name, p_phone: data.phone,
        p_course: data.course, p_customer: customer, p_digest: typeof session === 'string' ? digest(session) : null },
    })
    if (status === 'invalid') throw new HttpError(400, 'Chọn một khóa học trong danh sách.')
    if (status === 'denied') throw denied()
    if (status === 'full') throw new HttpError(429, 'Tạm ngừng nhận đăng ký. Vui lòng thử lại sau.')
    if (status !== 'ok') throw closed()
    return { received: true }
  }
  app.post('/public/ghi-danh/:page', writes, (req,reply) => submit(req,reply,null))
  app.post('/api/studio/customer/:page', writes, (req,reply) => submit(req,reply,req.user.id))
}
