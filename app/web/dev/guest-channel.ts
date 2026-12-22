// SPDX-License-Identifier: Apache-2.0
// The mock workspace lives in its original tab. No guest data is saved in browser storage.
import { apiError } from '../src/core/api-error.ts'
import { guestInput, type GuestPage, type Interest } from '../../server/studio/enrollment/guest.ts'

export const demoCustomer = '00000000-0000-4000-8000-000000000037'
export function visitor(page: string) {
  return (body?: unknown, session?: string, account?: boolean) => new Promise<unknown>((resolve, reject) => {
    const channel = new BroadcastChannel('mock-intake-' + page)
    const token = crypto.randomUUID()
    const timer = setTimeout(() => { channel.close(); reject(apiError(404,null)) }, 1600)
    channel.onmessage = ({ data }) => {
      if (data.reply !== token) return
      clearTimeout(timer)
      channel.close()
      if (data.error) reject(apiError(data.error,null))
      else resolve(data.value)
    }
    channel.postMessage({ token, body, session, account })
  })
}

export function host(page: GuestPage, inbox: Interest[], secret?: string) {
  const channel = new BroadcastChannel('mock-intake-' + page.id)
  const grants = new Set<string>()
  const seen = new Set<string>()
  channel.onmessage = ({ data }) => {
    if (!data.token) return
    const reply = data.token
    const reject = (error: number) => channel.postMessage({ reply, error })
    if (page.expires && Date.parse(page.expires)<=Date.now()) return reject(404)
    const value = { heading: page.heading, courses: page.courses }
    if (data.body?.secret !== undefined) {
      if (page.used) return reject(404)
      if (!secret || data.body.secret !== secret) return reject(403)
      const session = crypto.randomUUID()
      grants.add(session)
      if (page.mode === 'otp') page.used = new Date().toISOString()
      return channel.postMessage({ reply, value: { form: value, session } })
    }
    if (page.mode === 'customer' && data.account && page.recipient !== demoCustomer) return reject(403)
    if (page.mode !== 'public' && !grants.has(data.session) && !(page.mode === 'customer' && data.account)) {
      if (page.used) return reject(404)
      if (data.body) return reject(403)
      return channel.postMessage({ reply, value: { mode: page.mode } })
    }
    if (!data.body) return channel.postMessage({reply,value})
    const input = guestInput(data.body)
    if (!input || !page.courses.includes(input.course)) return channel.postMessage({ reply, error: true })
    const { request, ...values } = input
    if (page.mode === 'otp' && seen.size && !seen.has(request)) return reject(404)
    if (!seen.has(request)) inbox.push({ ...values, id: crypto.randomUUID(), received: new Date().toISOString() })
    seen.add(request)
    channel.postMessage({ reply, value: { received: true } })
  }
  return channel
}
