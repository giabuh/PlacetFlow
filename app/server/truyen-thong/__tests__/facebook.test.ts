// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { tachSoTienVnd } from '../kiem-soat.ts'
import {
  anToanTraLoiCongKhai,
  dangBaiLenFacebook,
  guiAnhMessenger,
  guiTinMessenger,
  guiTrangThaiDangGo,
  layBinhLuanMoi,
  layHoiThoaiMessenger,
  layThongKeBaiDang,
  nhanTinRiengTuComment,
  traLoiCongKhai,
  verifyMetaSignature,
} from '../facebook.ts'
import { buildApp } from '../../index.ts'

test('verifyMetaSignature accepts valid sha256 HMAC and rejects missing, malformed, or wrong signatures', () => {
  const secret = 'fb-app-secret-test'
  const raw = Buffer.from('{"object":"page","entry":[]}', 'utf8')
  const valid = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`

  assert.equal(verifyMetaSignature(raw, valid, secret), true)
  assert.equal(verifyMetaSignature(raw, `${valid.slice(0, -1)}0`, secret), false)
  assert.equal(verifyMetaSignature(raw, undefined, secret), false)
  assert.equal(verifyMetaSignature(raw, 'md5=1234', secret), false)
  assert.equal(verifyMetaSignature(raw, valid, ''), false)
})

test('dangBaiLenFacebook in facebook mode uploads PNG multipart/form-data to /{pageId}/photos and parses post_id', async () => {
  let capturedUrl = ''
  let capturedBody: unknown = null
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url)
    capturedBody = init?.body
    return new Response(JSON.stringify({ id: '999888', post_id: '12345_999888' }), { status: 200 })
  }) as unknown as typeof fetch

  const res = await dangBaiLenFacebook({
    bai: {
      id: '11111111-2222-3333-4444-555555555555',
      ban_a: 'Nội dung bản A',
      ban_b: 'Nội dung bản B',
      phuong_an_chon: 'A',
      poster_key: 'truyen-thong/p1.png',
    },
    cauHinh: { che_do: 'facebook', page_id: '12345', page_name: 'Shop ABC' },
    env: { FB_PAGE_ACCESS_TOKEN: 'page-tok-xyz' },
    getFile: async () => new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    fetchFn: fakeFetch,
  })

  assert.equal(capturedUrl, 'https://graph.facebook.com/v21.0/12345/photos')
  assert.ok(capturedBody instanceof FormData)
  assert.equal(res.fbPostId, '12345_999888')
  assert.equal(res.fbPermalink, 'https://www.facebook.com/12345/posts/999888')
  assert.equal(res.cheDoThucTe, 'facebook')
})

test('traLoiCongKhai strips any VND price before posting, while nhanTinRiengTuComment sends EKG price via recipient.comment_id', async () => {
  const calls: Array<{ url: string; body: unknown }> = []
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body })
    return new Response(JSON.stringify({ id: 'fb_reply_1', message_id: 'm_1' }), { status: 200 })
  }) as unknown as typeof fetch

  const pub = await traLoiCongKhai(
    'cmt_101',
    'Giá sản phẩm là 4.500.000đ, bạn inbox nhé!',
    'page-tok',
    fakeFetch,
  )
  assert.equal(tachSoTienVnd(pub.message).length, 0, 'public comment reply must never expose VND price')
  assert.equal(tachSoTienVnd(anToanTraLoiCongKhai('Ưu đãi 3,8 triệu hôm nay')).length, 0)

  const privId = await nhanTinRiengTuComment(
    '12345',
    'cmt_101',
    'Chào bạn, Gói Kho Pro có giá niêm yết 4.500.000đ ạ!',
    'page-tok',
    fakeFetch,
  )
  assert.equal(privId, 'm_1')
  assert.equal(calls.length, 2)
  assert.match(calls[1].url, /\/v21\.0\/12345\/messages/)
  const privPayload = JSON.parse(String(calls[1].body)) as { recipient: { comment_id: string }; message: { text: string } }
  assert.equal(privPayload.recipient.comment_id, 'cmt_101')
  assert.match(privPayload.message.text, /4\.500\.000đ/)
})

test('layBinhLuanMoi and layHoiThoaiMessenger ignore comments and messages authored by pageId itself', async () => {
  const fakeFetch = (async (url: string | URL | Request) => {
    const u = String(url)
    if (u.includes('/comments')) {
      return new Response(JSON.stringify({
        data: [
          { id: 'c1', message: 'Giá bao nhiêu shop?', from: { id: 'user_1', name: 'Khách A' }, created_time: '2026-12-17T10:00:00Z' },
          { id: 'c2', message: 'Mình đã inbox bạn!', from: { id: 'PAGE_99', name: 'Fanpage' }, created_time: '2026-12-17T10:01:00Z' },
        ],
      }), { status: 200 })
    }
    if (u.includes('/conversations')) {
      return new Response(JSON.stringify({
        data: [{
          id: 't_1',
          messages: {
            data: [
              { id: 'm1', message: 'Chào shop, mình muốn đăng ký', from: { id: 'psid_7', name: 'Khách B' }, created_time: '2026-12-17T10:02:00Z' },
              { id: 'm2', message: 'Chào bạn, gửi bạn bảng giá', from: { id: 'PAGE_99', name: 'Fanpage' }, created_time: '2026-12-17T10:03:00Z' },
            ],
          },
        }],
      }), { status: 200 })
    }
    return new Response(JSON.stringify({ message_id: 'sent_99' }), { status: 200 })
  }) as unknown as typeof fetch

  const comments = await layBinhLuanMoi('post_1', 'PAGE_99', 'tok', fakeFetch)
  assert.deepEqual(comments.map((c) => c.id), ['c1'])
  assert.equal(comments[0].fromId, 'user_1')

  const msgs = await layHoiThoaiMessenger('PAGE_99', 'tok', fakeFetch)
  assert.deepEqual(msgs.map((m) => m.id), ['m1'])
  assert.equal(msgs[0].senderId, 'psid_7')

  const sentId = await guiTinMessenger('PAGE_99', 'psid_7', 'Cảm ơn bạn!', 'tok', fakeFetch)
  assert.equal(sentId, 'sent_99')
})

test('GET and POST /webhook/facebook bypass Keycloak JWT and enforce verify_token + sha256 HMAC', async (t) => {
  const secret = 'meta-webhook-secret'
  const verifyToken = 'my-verify-token'
  const app = await buildApp({
    logger: false,
    env: { ...process.env, FB_APP_SECRET: secret, FB_VERIFY_TOKEN: verifyToken },
    gw: (async () => []) as unknown as typeof import('../../infra/platform.ts').gw,
    bffToken: async () => 'svc',
  })
  t.after(() => app.close())

  const okVerify = await app.inject({
    method: 'GET',
    url: `/webhook/facebook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=CHALLENGE_123`,
  })
  assert.equal(okVerify.statusCode, 200)
  assert.equal(okVerify.body, 'CHALLENGE_123')

  const badVerify = await app.inject({
    method: 'GET',
    url: '/webhook/facebook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123',
  })
  assert.equal(badVerify.statusCode, 403)

  const payload = JSON.stringify({ object: 'page', entry: [{ id: '12345', messaging: [] }] })
  const sig = `sha256=${createHmac('sha256', secret).update(payload, 'utf8').digest('hex')}`

  const badSig = await app.inject({
    method: 'POST',
    url: '/webhook/facebook',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=deadbeef' },
    payload,
  })
  assert.equal(badSig.statusCode, 401)

  const okPost = await app.inject({
    method: 'POST',
    url: '/webhook/facebook',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig },
    payload,
  })
  assert.equal(okPost.statusCode, 200, okPost.body)
})

test('guiTrangThaiDangGo, guiTinMessenger quick_replies and guiAnhMessenger send valid Graph API payloads', async () => {
  const seen: Array<{ url: string; body: unknown }> = []
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), body: init?.body })
    return new Response(JSON.stringify({ message_id: 'mid_ok_1' }), { status: 200 })
  }) as unknown as typeof fetch

  const typingOk = await guiTrangThaiDangGo('PAGE_1', 'PSID_1', 'typing_on', 'tok', mockFetch)
  assert.equal(typingOk, true)
  const typingBody = JSON.parse(String(seen[0].body)) as { sender_action: string }
  assert.equal(typingBody.sender_action, 'typing_on')

  const mid = await guiTinMessenger('PAGE_1', 'PSID_1', 'Chào bạn!', 'tok', mockFetch, {
    quickReplies: [
      { title: 'Gửi SĐT', payload: 'QR_PHONE', contentType: 'user_phone_number' },
      { title: 'Đăng ký giữ chỗ ngay hôm nay', payload: 'QR_DANG_KY' },
    ],
  })
  assert.equal(mid, 'mid_ok_1')
  const msgBody = JSON.parse(String(seen[1].body)) as {
    message: { quick_replies: Array<{ content_type: string; title?: string; payload?: string }> }
  }
  assert.equal(msgBody.message.quick_replies.length, 2)
  assert.deepEqual(msgBody.message.quick_replies[0], { content_type: 'user_phone_number' })
  assert.equal('title' in msgBody.message.quick_replies[0], false, 'user_phone_number must omit title')
  assert.equal('payload' in msgBody.message.quick_replies[0], false, 'user_phone_number must omit payload')
  assert.equal(msgBody.message.quick_replies[1].content_type, 'text')
  assert.ok((msgBody.message.quick_replies[1].title ?? '').length <= 20)
  assert.equal(msgBody.message.quick_replies[1].payload, 'QR_DANG_KY')

  const imgMid = await guiAnhMessenger('PAGE_1', 'PSID_1', Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'tok', mockFetch)
  assert.equal(imgMid, 'mid_ok_1')
  assert.ok(seen[2].body instanceof FormData)
})

test('layThongKeBaiDang fetches live likes, comments and shares summary from Facebook Graph API', async () => {
  let capturedUrl = ''
  const mockFetch = (async (url: string | URL | Request) => {
    capturedUrl = String(url)
    return new Response(JSON.stringify({
      reactions: { summary: { total_count: 14 } },
      comments: { summary: { total_count: 5 } },
      shares: { count: 3 },
    }), { status: 200 })
  }) as unknown as typeof fetch

  const stats = await layThongKeBaiDang('12345_999', 'tok', mockFetch)
  assert.ok(stats)
  assert.match(capturedUrl, /\/v21\.0\/12345_999\?fields=reactions/)
  assert.equal(stats.luotThich, 14)
  assert.equal(stats.luotBinhLuan, 5)
  assert.equal(stats.luotChiaSe, 3)
  assert.equal(stats.nguon, 'facebook')

  assert.equal(await layThongKeBaiDang('sbx_post_1', 'tok', mockFetch), null)
})

test('dangBaiLenFacebook publishes multi-photo Albums via unpublished photos + attached_media and videos via /{pageId}/videos', async () => {
  const albumCalls: Array<{ url: string; body: unknown }> = []
  let photoIdx = 0
  const albumFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    albumCalls.push({ url: u, body: init?.body })
    if (u.endsWith('/photos')) {
      photoIdx++
      return new Response(JSON.stringify({ id: `media_fb_${photoIdx}` }), { status: 200 })
    }
    return new Response(JSON.stringify({ id: '12345_album_888' }), { status: 200 })
  }) as unknown as typeof fetch

  const albumRes = await dangBaiLenFacebook({
    bai: {
      id: '11111111-2222-3333-4444-555555555555',
      ban_a: 'Album thực tế 2 ảnh',
      ban_b: 'Bản B',
      phuong_an_chon: 'A',
      poster_key: 'truyen-thong/p1.png',
      media_items: [
        { key: 'truyen-thong/media/real1.jpg', loai: 'anh', mime: 'image/jpeg', ten: 'real1.jpg', nguon: 'upload', sha256: 'a', kichThuoc: 10 },
        { key: 'truyen-thong/p1.png', loai: 'anh', mime: 'image/png', ten: 'p1.png', nguon: 'ai', sha256: 'b', kichThuoc: 10 },
      ],
    },
    cauHinh: { che_do: 'facebook', page_id: '12345', page_name: 'EduFlow' },
    env: { FB_PAGE_ACCESS_TOKEN: 'tok' },
    getFile: async () => new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    fetchFn: albumFetch,
  })
  assert.equal(albumCalls.length, 3)
  assert.match(albumCalls[0].url, /\/12345\/photos$/)
  assert.match(albumCalls[1].url, /\/12345\/photos$/)
  assert.match(albumCalls[2].url, /\/12345\/feed$/)
  assert.match(String(albumCalls[2].body), /attached_media%5B0%5D=.*media_fb_1/)
  assert.match(String(albumCalls[2].body), /attached_media%5B1%5D=.*media_fb_2/)
  assert.equal(albumRes.fbPostId, '12345_album_888')

  let vidUrl = ''
  const videoFetch = (async (url: string | URL | Request) => {
    vidUrl = String(url)
    return new Response(JSON.stringify({ id: 'vid_999' }), { status: 200 })
  }) as unknown as typeof fetch

  const vidRes = await dangBaiLenFacebook({
    bai: {
      id: '22222222-2222-3333-4444-555555555555',
      brief: 'Video giới thiệu',
      ban_a: 'Caption video AI',
      ban_b: 'Bản B',
      phuong_an_chon: 'A',
      poster_key: null,
      video_meta: {
        mediaKey: 'truyen-thong/media/clip.mp4',
        mime: 'video/mp4',
        tomTatNoiDung: 'Clip thực tế',
        cues: [],
        batAutoZoom: true,
        nguonPhanTich: 'gemini',
      },
    },
    cauHinh: { che_do: 'facebook', page_id: '12345', page_name: 'EduFlow' },
    env: { FB_PAGE_ACCESS_TOKEN: 'tok' },
    getFile: async () => new Response(Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70])),
    fetchFn: videoFetch,
  })
  assert.match(vidUrl, /\/12345\/videos$/)
  assert.equal(vidRes.fbPermalink, 'https://www.facebook.com/12345/videos/vid_999')
})
