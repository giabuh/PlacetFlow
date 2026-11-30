// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The one error shape of the API client, shared with the mock: a screen may read `.status` and `.body` (a 409 names a newer version).
export const apiError = (status, body) => Object.assign(new Error(body?.message ?? `Lỗi ${status}`), { status, body })
