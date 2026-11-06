// SPDX-License-Identifier: Apache-2.0
// An error whose status and message are meant for the HTTP response.

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
