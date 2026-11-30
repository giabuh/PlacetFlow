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

export const apiError = (status: number, body: ApiErrorBody | null): ApiError =>
  Object.assign(new Error(body?.message ?? `Lỗi ${status}`), { status, body })
