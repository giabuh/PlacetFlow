// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import '../../fonts.ts'
import '../../theme.css'
import GuestAccess from './GuestAccess.vue'
import { apiError } from '../../core/api-error.ts'
const page = location.pathname.split('/').pop() ?? ''
const path = '/public/ghi-danh/' + encodeURIComponent(page)
let initialized = false
async function send(body?: unknown, session?: string, account = false) {
  if (account) {
    const { kc, api } = await import('../../core/api.ts')
    if (!initialized) {
      await kc.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false })
      initialized = true
    }
    return api('/studio/customer/' + encodeURIComponent(page), body ? { method: 'POST', body } : {})
  }
  const unlock = body && typeof body === 'object' && 'secret' in body
  const result = await fetch(path + (unlock ? '/unlock' : ''), body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(session && { 'X-Intake-Session': session }) },
    body: JSON.stringify(body),
  } : {})
  if (!result.ok) throw apiError(result.status,null)
  return result.json()
}
const transport = import.meta.env.MODE === 'mock' ? (await import('../../../dev/guest-channel.ts')).visitor(page) : send
createApp(GuestAccess, { transport }).mount('#app')
