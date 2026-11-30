// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The assistant in the team chat (spec §6). The bot reads new posts over Mattermost's WebSocket and answers a direct message
// or a post that mentions @placetflow: ⏳ on the question while it works, then ✅ (⚠️ when it could not answer). An answer that may
// hold the asker's own data never goes into a shared channel: it goes by direct message and the thread gets a note. The "/"
// commands are Mattermost slash commands registered from lenh.ts COMMANDS (autocomplete shows them), answered only to the
// person who typed them. Every question runs as its writer (danh-tinh.ts), through the same troLy.hoi as the web.
// shortcut: posts written while the socket is down are not answered afterwards; read missed posts back if people notice.
import { timingSafeEqual } from 'node:crypto'
import { HttpError } from '../errors.ts'
import { COMMANDS, parse } from './lenh.ts'
import { noiDung, choDang, DA_NHAN_RIENG, CHUA_LIEN_KET, DANG_TRA_CUU, LOI } from './tra-loi-chat.ts'

export const TEAM = 'placetflow'
// Mattermost reaches the app inside the Docker network; the public gateway refuses /noi-bo (platform/apisix/apisix.yaml).
export const COMMAND_URL = process.env.CHAT_COMMAND_URL ?? 'http://app:8000/noi-bo/chat/lenh'
const APP_ORIGIN = new URL(COMMAND_URL).origin + '/'
const MENTION = /(^|\s)@placetflow(?![\p{L}\p{N}_.-])/iu
const SEEN_MAX = 2000
const BACKOFF_MS = [1000, 2000, 5000, 10_000, 30_000]
const PING_MS = 30_000
const same = (a, b) => { const x = Buffer.from(String(a ?? '')); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
const textOf = (err) => (err instanceof HttpError ? err.message : LOI)

// nguonOf(user): the asker's live readers ({ viecCho }), as the web route gives them (routes.ts).
export function createTroLyChat({ mm, troLy, danhTinh, nhatKy, log, nguonOf = () => undefined }) {
  let botId = null
  const seen = new Set()
  let tokens = []
  const me = async () => (botId ??= (await mm('GET', '/users/me')).id)
  const quiet = (what) => (err) => log?.warn({ err, detail: err.detail }, `tro ly chat: ${what}`)
  const react = (postId, emoji) => mm('POST', '/reactions', { user_id: botId, post_id: postId, emoji_name: emoji }).catch(quiet('reaction'))
  const unreact = (postId, emoji) => mm('DELETE', `/users/${botId}/posts/${postId}/reactions/${emoji}`).catch(quiet('reaction'))
  async function dm(userId, message) {
    const ch = await mm('POST', '/channels/direct', [botId, userId])
    return mm('POST', '/posts', { channel_id: ch.id, message })
  }
  const unlinked = (mmUserId, kenh, kenhTen, cauHoi) => nhatKy.ghi({ username: danhTinh.ten(mmUserId) || mmUserId, ho_ten: '', roles: [],
    kenh, kenh_ten: kenhTen, lenh: null, cau_hoi: String(cauHoi ?? '').slice(0, 2000), cach: 'luat', ket_qua: 'chua-lien-ket', tra_loi: '', so_can_cu: 0, ms: 0 })

  async function onPosted(data) {
    await me()
    let post
    try { post = JSON.parse(data?.post) } catch { return }
    if (!post?.id || post.user_id === botId || post.type || seen.has(post.id)) return
    const direct = data.channel_type === 'D'
    if (!direct && !MENTION.test(post.message ?? '')) return
    seen.add(post.id)
    if (seen.size > SEEN_MAX) seen.delete(seen.values().next().value)
    const kenh = direct ? 'rieng' : 'kenh'
    const kenhTen = data.channel_name ?? ''
    const reply = (message) => mm('POST', '/posts', { channel_id: post.channel_id, root_id: direct ? post.root_id || undefined : post.root_id || post.id, message })
    await react(post.id, 'hourglass_flowing_sand')
    let ok = false
    try {
      const user = await danhTinh.nguoi(post.user_id)
      if (!user) {
        unlinked(post.user_id, kenh, kenhTen, post.message)
        await reply(CHUA_LIEN_KET)
        return
      }
      const out = await troLy.hoi({ user, text: post.message, kenh, kenhTen, nguon: nguonOf(user) })
      const text = noiDung(out)
      if (choDang(kenh, out.rieng) === 'nhan-rieng') {
        await dm(post.user_id, text)
        await reply(DA_NHAN_RIENG)
      } else await reply(text)
      ok = true
    } catch (err) {
      if (!(err instanceof HttpError)) quiet('no answer')(err)
      await (direct ? reply(textOf(err)) : dm(post.user_id, textOf(err))).catch(quiet('reply'))
    } finally {
      await unreact(post.id, 'hourglass_flowing_sand')
      await react(post.id, ok ? 'white_check_mark' : 'warning')
    }
  }

  async function dangKyLenh() {
    const team = await mm('GET', `/teams/name/${TEAM}`)
    // The notifier makes the team on its first sync, a moment after the app starts: start() tries again until then.
    if (!team?.id) throw new Error(`team ${TEAM} not made yet`)
    const have = new Map(((await mm('GET', `/commands?team_id=${team.id}&custom_only=true`)) ?? []).map((c) => [c.trigger, c]))
    const next = []
    for (const [trigger, c] of Object.entries(COMMANDS)) {
      const want = { trigger, url: COMMAND_URL, method: 'P', auto_complete: true, auto_complete_desc: c.mo, auto_complete_hint: c.goiY,
        display_name: `Trợ lý · /${trigger}`, description: c.mo }
      const old = have.get(trigger)
      const saved = !old ? await mm('POST', '/commands', { ...want, team_id: team.id })
        : Object.entries(want).some(([k, v]) => old[k] !== v) ? await mm('PUT', `/commands/${old.id}`, { ...old, ...want }) : old
      if (saved?.token) next.push(saved.token)
    }
    tokens = next
    // Commands the app once served and no longer does (an older bot's, or one dropped from COMMANDS) would only fail.
    for (const [trigger, c] of have) {
      if (!COMMANDS[trigger] && String(c.url).startsWith(APP_ORIGIN)) await mm('DELETE', `/commands/${c.id}`).catch(quiet('old command not removed'))
    }
  }

  async function lenh(b) {
    if (!tokens.some((t) => same(b.token, t))) return { status: 401 }
    const text = `${b.command ?? ''} ${b.text ?? ''}`.trim()
    const kenhTen = b.channel_name ?? ''
    const ephemeral = (t) => ({ body: { response_type: 'ephemeral', text: t } })
    let user
    try { user = await danhTinh.nguoi(b.user_id) } catch (err) { quiet('command writer not known')(err); return ephemeral(LOI) }
    if (!user) {
      unlinked(b.user_id, 'lenh', kenhTen, text)
      return ephemeral(CHUA_LIEN_KET)
    }
    const ask = () => troLy.hoi({ user, text, kenh: 'lenh', kenhTen, nguon: nguonOf(user) }).then(noiDung, textOf)
    if (!COMMANDS[parse(text).lenh]?.ai) return ephemeral(await ask())
    ask().then((message) => mm('POST', '/posts/ephemeral', { user_id: b.user_id, post: { channel_id: b.channel_id, message } }))
      .catch(quiet('late command answer'))
    return ephemeral(DANG_TRA_CUU)
  }

  // A socket can die without a close, or hang while connecting (Mattermost restarted, the network dropped): a ping each
  // beat, and a socket that hears nothing for two beats, open or not, is dropped and opened again.
  function connect({ wsUrl, token, WebSocketImpl = globalThis.WebSocket, setTimer = setTimeout, every = setInterval, now = Date.now }) {
    let attempt = 0
    let ws = null
    let heard = 0
    let seq = 1
    const again = () => { setTimer(open, BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)])?.unref?.() }
    function open() {
      const s = (ws = new WebSocketImpl(wsUrl))
      heard = now()
      s.onopen = () => { attempt = 0; heard = now(); s.send(JSON.stringify({ seq: 1, action: 'authentication_challenge', data: { token } })) }
      s.onmessage = (e) => {
        heard = now()
        let ev
        try { ev = JSON.parse(e.data) } catch { return }
        if (ev.event === 'posted') onPosted(ev.data).catch(quiet('post not handled'))
      }
      s.onerror = () => {}
      s.onclose = () => { if (s === ws) { ws = null; again() } }
    }
    every(() => {
      if (!ws) return // a retry is already waiting
      if (now() - heard > 2 * PING_MS) {
        const dead = ws
        ws = null
        try { dead.close() } catch {}
        log?.warn('tro ly chat: the socket went silent, opening it again')
        again()
        return
      }
      if (ws.readyState === 1) ws.send(JSON.stringify({ seq: ++seq, action: 'ping' }))
    }, PING_MS)?.unref?.()
    open()
  }

  async function start({ wsUrl, token }) {
    for (let i = 0; ; i++) {
      try { await dangKyLenh(); break } catch (err) { quiet('commands not registered')(err); await new Promise((r) => setTimeout(r, Math.min(60_000, 5000 * (i + 1)))) }
    }
    connect({ wsUrl, token })
  }

  return { onPosted, dangKyLenh, lenh, connect, start }
}
