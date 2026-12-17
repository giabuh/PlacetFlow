// SPDX-License-Identifier: Apache-2.0
// Facebook Graph API v21.0 transport: publish, public comment reply (no price), private reply,
// Messenger conversations polling/send, and HMAC-SHA256 webhook signature verification.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { tachSoTienVnd } from './kiem-soat.ts'
import type { BaiTruyenThongRow, QuickReplyOption, TruyenThongCauHinh } from './types.ts'

export const GRAPH_VERSION = 'v21.0'
export const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`
export const DEFAULT_PUBLIC_REPLY =
  'Cảm ơn bạn đã quan tâm! Mình đã gửi thông tin chi tiết và báo giá qua tin nhắn riêng, bạn kiểm tra hộp thư nhé!'

export type PublishResult = {
  fbPostId: string
  fbPermalink: string
  cheDoThucTe: 'sandbox' | 'facebook'
}

export type FbCommentItem = {
  id: string
  message: string
  fromId: string
  fromName: string
  createdTime: string
}

export type FbMessageItem = {
  id: string
  message: string
  senderId: string
  senderName: string
  createdTime: string
}

export function verifyMetaSignature(
  rawBody: Buffer | string,
  sigHeader: string | undefined,
  appSecret: string,
): boolean {
  const secret = appSecret.trim()
  if (!secret || !sigHeader || !sigHeader.startsWith('sha256=')) return false
  const receivedHex = sigHeader.slice(7).trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) return false
  const expectedHex = createHmac('sha256', secret)
    .update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8'))
    .digest('hex')
  const a = Buffer.from(receivedHex, 'hex')
  const b = Buffer.from(expectedHex, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

export function anToanTraLoiCongKhai(message: string, fallback = DEFAULT_PUBLIC_REPLY): string {
  const cleaned = message.trim()
  if (!cleaned) return fallback
  if (tachSoTienVnd(cleaned).length > 0) return fallback
  return cleaned
}

export async function dangBaiLenFacebook(input: {
  bai: Pick<BaiTruyenThongRow, 'id' | 'ban_a' | 'ban_b' | 'phuong_an_chon' | 'poster_key'>
  cauHinh: Pick<TruyenThongCauHinh, 'che_do' | 'page_id' | 'page_name'>
  env?: NodeJS.ProcessEnv
  getFile: (key: string) => Promise<Response>
  fetchFn?: typeof fetch
}): Promise<PublishResult> {
  const env = input.env ?? process.env
  const fetchFn = input.fetchFn ?? fetch
  const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
  const pageId = input.cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''
  const caption = input.bai.phuong_an_chon === 'B' ? input.bai.ban_b : input.bai.ban_a

  if (input.cauHinh.che_do !== 'facebook' || !token || !pageId) {
    const fbPostId = `sbx_post_${input.bai.id.replace(/-/g, '').slice(0, 12)}`
    return {
      fbPostId,
      fbPermalink: `#/truyen-thong?post=${encodeURIComponent(fbPostId)}`,
      cheDoThucTe: 'sandbox',
    }
  }

  let res: Response
  if (input.bai.poster_key) {
    const fileRes = await input.getFile(input.bai.poster_key)
    const buf = Buffer.from(await fileRes.arrayBuffer())
    const form = new FormData()
    form.append('source', new Blob([buf], { type: 'image/png' }), `${input.bai.id}.png`)
    form.append('caption', caption)
    form.append('published', 'true')
    form.append('access_token', token)
    res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/photos`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(25_000),
    })
  } else {
    const params = new URLSearchParams({ message: caption, access_token: token })
    res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/feed`, {
      method: 'POST',
      body: params,
      signal: AbortSignal.timeout(25_000),
    })
  }

  const text = await res.text()
  if (!res.ok) {
    throw new Error(`Facebook Graph API publish HTTP ${res.status}: ${text.slice(0, 200)}`)
  }
  const data = JSON.parse(text) as { post_id?: string; id?: string }
  const fbPostId = data.post_id || data.id
  if (!fbPostId) throw new Error('Facebook Graph API returned no post_id')
  const permalinkId = fbPostId.includes('_') ? fbPostId.split('_')[1] : fbPostId
  return {
    fbPostId,
    fbPermalink: `https://www.facebook.com/${encodeURIComponent(pageId)}/posts/${encodeURIComponent(permalinkId)}`,
    cheDoThucTe: 'facebook',
  }
}

export async function layBinhLuanMoi(
  fbPostId: string,
  pageId: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<FbCommentItem[]> {
  const qs = new URLSearchParams({
    fields: 'id,message,from,created_time',
    filter: 'stream',
    limit: '50',
    access_token: token,
  })
  const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(fbPostId)}/comments?${qs.toString()}`, {
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Facebook comments HTTP ${res.status}: ${text.slice(0, 200)}`)
  const body = JSON.parse(text) as { data?: Array<{ id?: string; message?: string; from?: { id?: string; name?: string }; created_time?: string }> }
  const out: FbCommentItem[] = []
  for (const row of body.data ?? []) {
    const id = String(row.id ?? '').trim()
    const message = String(row.message ?? '').trim()
    const fromId = String(row.from?.id ?? '').trim()
    if (!id || !message) continue
    if (pageId && fromId === pageId) continue
    out.push({
      id,
      message,
      fromId: fromId || `fb_user_${id}`,
      fromName: String(row.from?.name ?? 'Khách Facebook').trim() || 'Khách Facebook',
      createdTime: String(row.created_time ?? new Date().toISOString()),
    })
  }
  return out
}

export async function traLoiCongKhai(
  commentId: string,
  message: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string; message: string }> {
  const safeMessage = anToanTraLoiCongKhai(message)
  const params = new URLSearchParams({ message: safeMessage, access_token: token })
  const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(commentId)}/comments`, {
    method: 'POST',
    body: params,
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Facebook reply HTTP ${res.status}: ${text.slice(0, 200)}`)
  const data = JSON.parse(text) as { id?: string }
  return { id: String(data.id ?? ''), message: safeMessage }
}

export async function nhanTinRiengTuComment(
  pageId: string,
  commentId: string,
  message: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipient: { comment_id: commentId },
      message: { text: message },
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Facebook private reply HTTP ${res.status}: ${text.slice(0, 200)}`)
  const data = JSON.parse(text) as { message_id?: string; id?: string }
  return String(data.message_id ?? data.id ?? '')
}

export async function layHoiThoaiMessenger(
  pageId: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<FbMessageItem[]> {
  const qs = new URLSearchParams({
    platform: 'messenger',
    fields: 'messages.limit(5){id,message,from,created_time}',
    limit: '20',
    access_token: token,
  })
  const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/conversations?${qs.toString()}`, {
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Facebook conversations HTTP ${res.status}: ${text.slice(0, 200)}`)
  const body = JSON.parse(text) as {
    data?: Array<{
      messages?: {
        data?: Array<{ id?: string; message?: string; from?: { id?: string; name?: string }; created_time?: string }>
      }
    }>
  }
  const out: FbMessageItem[] = []
  for (const conv of body.data ?? []) {
    for (const msg of conv.messages?.data ?? []) {
      const id = String(msg.id ?? '').trim()
      const message = String(msg.message ?? '').trim()
      const senderId = String(msg.from?.id ?? '').trim()
      if (!id || !message) continue
      if (pageId && senderId === pageId) continue
      out.push({
        id,
        message,
        senderId: senderId || `psid_${id}`,
        senderName: String(msg.from?.name ?? 'Khách Messenger').trim() || 'Khách Messenger',
        createdTime: String(msg.created_time ?? new Date().toISOString()),
      })
    }
  }
  return out
}

export async function guiTrangThaiDangGo(
  pageId: string,
  psid: string,
  action: 'mark_seen' | 'typing_on' | 'typing_off',
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (!pageId || !psid || !token) return false
  try {
    const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: psid },
        sender_action: action,
      }),
      signal: AbortSignal.timeout(5_000),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function guiTinMessenger(
  pageId: string,
  psid: string,
  message: string,
  token: string,
  fetchFn: typeof fetch = fetch,
  opts?: { quickReplies?: readonly QuickReplyOption[] },
): Promise<string> {
  const quickReplies = (opts?.quickReplies ?? [])
    .map((q) => ({
      content_type: 'text' as const,
      title: String(q.title ?? '').trim().slice(0, 20),
      payload: String(q.payload ?? q.title ?? '').trim().slice(0, 200),
    }))
    .filter((q) => q.title && q.payload)
    .slice(0, 4)

  const msgBody: Record<string, unknown> = { text: message }
  if (quickReplies.length) msgBody.quick_replies = quickReplies

  const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_type: 'RESPONSE',
      recipient: { id: psid },
      message: msgBody,
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Facebook Messenger send HTTP ${res.status}: ${text.slice(0, 200)}`)
  const data = JSON.parse(text) as { message_id?: string; id?: string }
  return String(data.message_id ?? data.id ?? '')
}

export async function guiAnhMessenger(
  pageId: string,
  psid: string,
  imageBuffer: Buffer,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData()
  form.append('recipient', JSON.stringify({ id: psid }))
  form.append('messaging_type', 'RESPONSE')
  form.append('message', JSON.stringify({
    attachment: { type: 'image', payload: { is_reusable: true } },
  }))
  form.append('filedata', new Blob([new Uint8Array(imageBuffer)], { type: 'image/png' }), 'poster.png')

  const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Facebook Messenger image HTTP ${res.status}: ${text.slice(0, 200)}`)
  const data = JSON.parse(text) as { message_id?: string; attachment_id?: string; id?: string }
  return String(data.message_id ?? data.attachment_id ?? data.id ?? '')
}

export type FbPostStats = {
  luotThich: number
  luotBinhLuan: number
  luotChiaSe: number
  nguon: 'facebook' | 'sandbox'
}

export async function layThongKeBaiDang(
  fbPostId: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<FbPostStats | null> {
  if (!fbPostId || fbPostId.startsWith('sbx_') || !token) return null
  try {
    const qs = new URLSearchParams({
      fields: 'reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares',
      access_token: token,
    })
    const res = await fetchFn(`${GRAPH_BASE}/${encodeURIComponent(fbPostId)}?${qs.toString()}`, {
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return null
    const data = await res.json() as {
      reactions?: { summary?: { total_count?: number } }
      comments?: { summary?: { total_count?: number } }
      shares?: { count?: number }
    }
    return {
      luotThich: Number(data.reactions?.summary?.total_count ?? 0),
      luotBinhLuan: Number(data.comments?.summary?.total_count ?? 0),
      luotChiaSe: Number(data.shares?.count ?? 0),
      nguon: 'facebook',
    }
  } catch {
    return null
  }
}
