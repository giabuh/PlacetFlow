// SPDX-License-Identifier: Apache-2.0
// Facebook Graph API v21.0 publisher (and deterministic Sandbox fallback for offline/stage safety).
import type { BaiTruyenThongRow, TruyenThongCauHinh } from './types.ts'

export const GRAPH_VERSION = 'v21.0'
export const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`

export type PublishResult = {
  fbPostId: string
  fbPermalink: string
  cheDoThucTe: 'sandbox' | 'facebook'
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
