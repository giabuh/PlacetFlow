// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// An error whose status and message are meant for the HTTP response.

export class HttpError extends Error {
  constructor(status, message, { code } = {}) {
    super(message)
    this.status = status
    if (code) this.code = code // a machine-readable reason the web acts on, sent next to the message
  }
}
