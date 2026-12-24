// SPDX-License-Identifier: Apache-2.0
// What the application routes share: answers, and values read from a request.
import type { FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'

export const drafts = '/data/studio_app'
export const enc = encodeURIComponent
export const notFound = () => new HttpError(404, 'Không tìm thấy ứng dụng hoặc bạn không có quyền mở.')
export const stale = () => new HttpError(409, 'Bản nháp đã thay đổi. Mở lại bản trên máy chủ trước khi lưu hoặc đưa vào sử dụng.')
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
export const param = (req: FastifyRequest) => {
  const { id } = req.params as { id: string }
  if (!validId(id)) throw notFound()
  return id
}
export const input = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>
