// SPDX-License-Identifier: Apache-2.0
// Reception, guest pages and the page assistant of the earlier enrollment Studio. Its drafts and releases use the shared routes.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { chat } from '../../ai/agent.ts'
import { requireAdmin } from '../../builder/routes.ts'
import { HttpError } from '../../errors.ts'
import type { Ctx } from '../../index.ts'
import { drafts, enc, input, notFound, param, stale, validId } from '../http.ts'
import { enrollmentOnly, type AnyDraft } from '../kind.ts'
import type { ReleaseContext } from '../routes.ts'
import { imported, portable, readDraft } from './application.ts'
import { guestRoutes } from './guest-routes.ts'
import { makeVerifier } from './guest-secrets.ts'
import { guestForm, shareOptions, type GuestPage, type Interest } from './guest.ts'
import { example } from './manifest.ts'
import { suggest } from './suggest.ts'
import { trackingRoutes } from './tracking.ts'

type Release = { source: AnyDraft; definition: string; revision: number }
export function enrollmentRoutes(app: FastifyInstance, { gw, bffToken, deps, aiLimit, releaseContext }: Ctx & { releaseContext: (req: FastifyRequest) => Promise<ReleaseContext> }) {
  trackingRoutes(app, { gw, bffToken })
  guestRoutes(app, { gw, bffToken })
  app.post('/api/admin/studio/preview', async (req) => {
    requireAdmin(req.user)
    return portable(imported(input(req).manifest))
  })
  app.get('/api/admin/studio/:id/guest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const { svc, row, base } = await releaseContext(req)
    enrollmentOnly(base)
    const [page] = await gw<GuestPage[]>(svc, '/data/studio_guest_page?select=id,heading,courses,mode,expires,recipient,used:used_at&app_id=eq.' + row.id + '&revision=eq.' + row.active)
    const [preset] = page ? [] : await gw<{ guest_preset: unknown }[]>(svc, drafts + '?select=guest_preset&id=eq.' + row.id + '&active=eq.' + row.active)
    if (!page && !preset) throw stale()
    return { active: row.active, page: page ?? null, preset: guestForm(preset?.guest_preset) }
  })
  app.post('/api/admin/studio/:id/guest', async (req,reply) => {
    reply.header('Cache-Control', 'no-store')
    const { svc, row, base } = await releaseContext(req)
    enrollmentOnly(row.source)
    const { previous, page, base: expected } = input(req)
    if (!base || expected !== row.active || row.pending || (previous !== null && !validId(previous))) throw stale()
    const form = guestForm(page)
    if (page !== null && !form) throw new HttpError(400, 'Nhập tiêu đề và từ 1 đến 10 khóa học khác nhau.')
    const options = shareOptions(page === null ? undefined : input(req).access)
    if (!options) throw new HttpError(400, 'Kiểm tra cách chia sẻ, người nhận và thời hạn.')
    const { secret, verifier } = await makeVerifier(options)
    const result = await gw<GuestPage | { closed: true } | null>(svc, '/data/rpc/studio_share', {
      method: 'POST', body: { p_app: row.id, p_revision: row.active, p_owner: req.user.id, p_previous: previous,
        p_mode: options.mode, p_recipient: options.recipient ?? null, p_minutes: options.minutes, p_verifier: verifier,
        p_heading: form?.heading ?? null, p_courses: form?.courses ?? null },
    })
    if (!result) throw stale()
    return { active: row.active, page: 'closed' in result ? null : result, secret }
  })
  app.post('/api/admin/studio/:id/suggest',aiLimit,async (req,reply) => {
    reply.header('Cache-Control','no-store')
    const {row,base,roles} = await releaseContext(req)
    enrollmentOnly(row.source)
    if (row.pending || row.active !== input(req).base) throw stale()
    const source = readDraft(input(req).source)
    return suggest(deps.chat ?? chat,source,base ? enrollmentOnly(base) : imported(example()),roles,req.user.roles,input(req).goal)
  })

  app.get('/api/studio', async (req) =>
    gw(await bffToken(), '/data/rpc/studio_forms', { method: 'POST', body: { p_roles: req.user.roles } }))

  async function activeRevision(svc: string, id: string) {
    const [app] = await gw<{ active: number | null }[]>(svc, `${drafts}?select=active&id=eq.${id}`)
    if (!app?.active) throw notFound()
    return app.active
  }
  async function reception(req: FastifyRequest) {
    const id = param(req)
    const svc = await bffToken()
    const body = input(req)
    const revision = await activeRevision(svc, id)
    const [release] = await gw<Release[]>(svc, `/data/studio_release?app_id=eq.${id}&revision=eq.${revision}&select=source,definition,revision`)
    if (!release || !enrollmentOnly(release.source).graph.process.starters?.some((role) => req.user.roles.includes(role))) throw notFound()
    if (revision !== body.revision) throw new HttpError(409, 'Phiên bản đã thay đổi. Mở lại biểu mẫu trước khi ghi danh.', { code: 'intake-changed' })
    return { id, svc, body, release }
  }
  app.post('/api/studio/:id/interests', async (req, reply) => {
    reply.header('Cache-Control','no-store')
    const { id, svc, release } = await reception(req)
    const rows = await gw<Interest[]>(svc, '/data/studio_interest?select=id,name,phone,course,received&phone=not.is.null&app_id=eq.' + id + '&order=received,id&limit=50')
    if (await activeRevision(svc,id) !== release.revision) throw notFound()
    return rows
  })
  app.post('/api/studio/:id/dismiss', async (req) => {
    const { id, svc, body, release } = await reception(req)
    if (!validId(body.interest)) throw notFound()
    const ok = await gw<boolean>(svc, '/data/rpc/studio_interest_dismiss', { method: 'POST',
      body: { p_app: id, p_revision: release.revision, p_interest: body.interest } })
    if (!ok) throw new HttpError(409, 'Yêu cầu đã thay đổi. Mở lại biểu mẫu.')
    return { dismissed: true }
  })
  async function intake(req: FastifyRequest) {
    const { id, svc, body, release } = await reception(req)
    const phone = typeof body.phone === 'string' ? body.phone.replace(/[ .-]/g, '') : ''
    if (!/^\+?[0-9]{8,15}$/.test(phone)) throw new HttpError(400, 'Kiểm tra lại số điện thoại.')
    return { id, svc, body, phone, release }
  }
  app.post('/api/studio/:id/students', async (req) => {
    const { svc, id, phone, release } = await intake(req)
    const matches = await gw(svc, `/data/studio_student?select=id,name&app_id=eq.${id}&phone=eq.${enc(phone)}&order=name,id`)
    // A release can withdraw reception access while the directory lookup is in flight.
    if (await activeRevision(svc, id) !== release.revision) throw notFound()
    return matches
  })
  app.post('/api/studio/:id/enroll', async (req) => {
    const { svc, id, phone, body, release } = await intake(req)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const fee = body.fee
    if (!validId(body.request) || (body.student != null && !validId(body.student)) || (body.student && body.create === true)
        || !name || name.length > 120 || !Number.isSafeInteger(fee) || Number(fee) < 0) throw new HttpError(400, 'Kiểm tra học viên, mã lần gửi và học phí.')
    const interest = body.interest
    if (interest !== undefined && !validId(interest)) throw notFound()
    const reserve = interest ? 'studio_interest_reserve' : 'studio_reserve'
    const result = await gw<{ state: string; id: string; student: string; run?: string; course?: string }>(svc, '/data/rpc/' + reserve, {
      method: 'POST', body: { p_app: id, p_revision: release.revision, p_actor: req.user.id, p_request: body.request,
        ...(interest && { p_interest: interest }), p_student: body.student ?? null, p_new: body.create === true, p_name: name, p_phone: phone, p_fee: fee },
    })
    if (result.state === 'repeat' && result.run) return result
    if (result.state !== 'created') throw new HttpError(409, result.state === 'repeat'
      ? 'Đã nhận yêu cầu. Cần kiểm tra lần chạy trước khi gửi lại.' : 'Kiểm tra lại phiên bản và chọn đúng học viên hoặc tạo người mới.')
    const variables = [
      { name: 'title', value: [name, result.course, result.id.slice(0, 8)].filter(Boolean).join(' · '), type: 'string' },
      { name: 'phone', value: phone, type: 'string' },
      { name: 'fee', value: fee, type: 'long' },
      { name: 'initiator', value: req.user.username, type: 'string' },
    ]
    const pi = await gw<{ id: string }>(svc, '/workflow/runtime/process-instances', {
      method: 'POST', body: { processDefinitionId: release.definition, businessKey: result.id, variables },
    })
    const [saved] = await gw<{ run: string }[]>(svc, `/data/studio_enrollment?app_id=eq.${id}&id=eq.${result.id}&run=is.null&select=run`,
      { method: 'PATCH', prefer: 'return=representation', body: { run: pi.id } })
    if (!saved) throw new HttpError(409, 'Cần kiểm tra lại lần ghi danh đã nhận.')
    return { ...result, run: pi.id }
  })
}
