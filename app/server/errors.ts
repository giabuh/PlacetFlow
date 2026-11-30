// SPDX-License-Identifier: Apache-2.0
// An error whose status and message are meant for the HTTP response.

export class HttpError extends Error {
  declare status: number
  declare code: string | undefined
  declare detail: string | undefined

  constructor(status: number, message: string, { code }: { code?: string } = {}) {
    super(message)
    this.status = status
    if (code) this.code = code // a machine-readable reason the web acts on, sent next to the message
  }
}
