// SPDX-License-Identifier: Apache-2.0
// An error whose status and message are meant for the HTTP response.

export class HttpError extends Error {
  declare status: number
  declare code: string | undefined
  declare detail: string | undefined
  declare run: string | undefined

  constructor(status: number, message: string, { code, run }: { code?: string; run?: string } = {}) {
    super(message)
    this.status = status
    if (code) this.code = code // a machine-readable reason the web acts on, sent next to the message
    if (run) this.run = run // the case the message is about, sent as process_instance_id: the person can open it
  }
}
