// SPDX-License-Identifier: Apache-2.0
// The one error shape of the API client, shared with the mock: a screen may read `.status` and `.body` (a 409 names a newer version).
export type ApiErrorBody = {
  message?: string
  code?: string
  [key: string]: unknown
}

export type ApiError = Error & {
  status: number
  body: ApiErrorBody | null
}

// No answer came, or only part of one: a read is simply tried again, but nobody knows whether something sent arrived. status: of a
// gateway that answered in place of the server.
const NO_ANSWER = 'no-answer'
export const noAnswer = (sent: boolean, status?: number): Error & { status?: number; body: ApiErrorBody } => {
  const message = sent ? 'Mất kết nối khi đang gửi, nên chưa rõ hệ thống đã nhận hay chưa. Hãy kiểm tra trước khi gửi lại.' : 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  return Object.assign(new Error(message), { status, body: { message, code: NO_ANSWER } })
}
export const isNoAnswer = (e: unknown): boolean => (e as ApiError | null)?.body?.code === NO_ANSWER

export const apiError = (status: number, body: ApiErrorBody | null): ApiError =>
  Object.assign(new Error(body?.message ?? `Lỗi ${status}`), { status, body })
