// SPDX-License-Identifier: Apache-2.0
// Sources read from a CSV link (sql/021_nguon_ngoai.sql): the system administrator gives a name, a department, an HTTPS
// link and an optional token; the CSV becomes the view api.ngoai_<slug> in the source catalog, then goes the usual way of
// Liên thông (the AI proposes meanings, the owner's head confirms, the sync reads it). Read again every 30 minutes and on
// "Làm mới"; a read that fails keeps the last good data and leaves its error on the map.
// The link is fetched from inside the organization's network, so it may only reach the public internet: HTTPS, every
// address the name resolves to is checked when the connection is made (a name that later points inside is refused too),
// no redirect, 10 seconds, 2 MB, 5,000 rows, 40 columns.
import https from 'node:https'
import dns from 'node:dns'
import { BlockList, isIP } from 'node:net'
import { HttpError } from '../errors.js'
import { splitLine } from '../goi/parse.js'

export const LIMITS = { timeoutMs: 10_000, bytes: 2 * 1024 * 1024, rows: 5000, columns: 40 }
const REFRESH_MS = 30 * 60_000
const NAME_MAX = 40
const BLOCKED = 'Link trỏ vào mạng nội bộ hoặc chính máy chủ, không được phép'
const enc = encodeURIComponent

// Loopback, private, shared, link-local, "this network", benchmark, multicast and reserved; IPv6 unique-local, link-local,
// multicast, and NAT64, which reaches IPv4 addresses. BlockList checks an IPv4-mapped address against the IPv4 rules itself.
const DENY = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) DENY.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) DENY.addSubnet(net, bits, 'ipv6')
export const blockedAddress = (ip) => DENY.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4')

// net's lookup, refusing a name with any blocked address: the check sits where the socket connects, so no second resolution can differ.
export const guardedLookup = (lookup = dns.lookup) => (hostname, options, cb) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err)
    if (!addresses.length || addresses.some((a) => blockedAddress(a.address))) return cb(Object.assign(new Error(BLOCKED), { code: 'EBLOCKED' }))
    return options?.all ? cb(null, addresses) : cb(null, addresses[0].address, addresses[0].family)
  })
}

function readError(e) {
  if (e instanceof HttpError) return e
  if (e?.code === 'EBLOCKED') return new HttpError(400, BLOCKED)
  if (e?.code === 'ENOTFOUND' || e?.code === 'EAI_AGAIN') return new HttpError(400, 'Không tìm thấy máy chủ của link')
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return new HttpError(400, `Quá ${LIMITS.timeoutMs / 1000} giây chưa đọc xong link`)
  return new HttpError(400, 'Không đọc được link')
}

// The body of the link as text. request and lookup are node's, injected by the tests.
export function fetchCsv(url, { token = null, request = https.request, lookup = dns.lookup } = {}) {
  let u
  try { u = new URL(url) } catch { return Promise.reject(new HttpError(400, 'Link không hợp lệ')) }
  if (u.protocol !== 'https:') return Promise.reject(new HttpError(400, 'Chỉ nhận link HTTPS'))
  // An address written in the link is never looked up, so it is checked here.
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && blockedAddress(host)) return Promise.reject(new HttpError(400, BLOCKED))
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (fn, value) => { if (!done) { done = true; fn(value) } }
    const req = request(u, {
      method: 'GET',
      headers: { Accept: 'text/csv, text/plain, */*', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      lookup: guardedLookup(lookup),
      signal: AbortSignal.timeout(LIMITS.timeoutMs),
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        const moved = res.statusCode >= 300 && res.statusCode < 400
        return finish(reject, new HttpError(400, moved ? 'Link chuyển hướng sang nơi khác; hãy dán link cuối cùng' : `Máy chủ của link trả mã ${res.statusCode}`))
      }
      const chunks = []
      let size = 0
      res.on('data', (c) => {
        size += c.length
        if (size > LIMITS.bytes) {
          finish(reject, new HttpError(400, `Tệp lớn hơn ${LIMITS.bytes / 1024 / 1024} MB`))
          req.destroy()
        } else chunks.push(c)
      })
      res.on('end', () => finish(resolve, Buffer.concat(chunks).toString('utf8')))
      res.on('error', (e) => finish(reject, readError(e)))
    })
    req.on('error', (e) => finish(reject, readError(e)))
    req.end()
  })
}

const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

// "Biển số", "Biển số", "2024" → bien_so, bien_so_2, c_2024: what SQL accepts as a column, each once.
export function columnNames(headers) {
  const seen = new Set()
  return headers.map((h, i) => {
    let name = fold(h).slice(0, NAME_MAX) || `cot_${i + 1}`
    if (/^[0-9]/.test(name)) name = `c_${name}`.slice(0, NAME_MAX)
    for (let n = 2; seen.has(name); n++) name = `${name.slice(0, NAME_MAX - String(n).length - 1)}_${n}`
    seen.add(name)
    return name
  })
}

export const slugOf = (name) => {
  const s = fold(name).slice(0, NAME_MAX)
  return /^[a-z]/.test(s) ? s : `nguon_${s}`.replace(/_+$/, '').slice(0, NAME_MAX)
}

// { columns: [{ name, label }], rows: [[text…]] } from the CSV text; a problem is a sentence for the administrator.
// shortcut: one line is one row (as goi/parse.js), so a quoted value holding a line break splits; parse quotes across lines if sources need it.
export function parseCsv(text) {
  if (text.includes('�')) throw new HttpError(400, 'Tệp không phải UTF-8. Trong Excel hãy lưu bằng "CSV UTF-8 (Comma delimited)"')
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/).filter((l) => l.replace(/[;,]/g, '').trim())
  if (!lines.length) throw new HttpError(400, 'Tệp CSV rỗng')
  const sep = lines[0].split(';').length > lines[0].split(',').length ? ';' : ','
  const header = splitLine(lines[0], sep)
  if (header.length > LIMITS.columns) throw new HttpError(400, `Tệp có ${header.length} cột, tối đa ${LIMITS.columns}`)
  if (lines.length - 1 > LIMITS.rows) throw new HttpError(400, `Tệp có ${lines.length - 1} dòng, tối đa ${LIMITS.rows}`)
  const names = columnNames(header)
  return {
    columns: header.map((label, i) => ({ name: names[i], label: label || names[i] })),
    rows: lines.slice(1).map((l) => splitLine(l, sep).slice(0, header.length)),
  }
}

const text = (v, max) => String(v ?? '').trim().slice(0, max + 1)

export function createNguonNgoai({ gw, bffToken, log = console, touch = () => {}, read = fetchCsv, now = Date.now }) {
  const iso = () => new Date(now()).toISOString()
  const patch = (svc, slug, body) => gw(svc, `/data/nguon_ngoai?slug=eq.${enc(slug)}`, { method: 'PATCH', body })

  async function load(svc, cfg) {
    const { columns, rows } = parseCsv(await read(cfg.url, { token: cfg.token }))
    return gw(svc, '/data/rpc/nguon_ngoai_nap', { method: 'POST', body: { p: { slug: cfg.slug, ten: cfg.ten, phong_ban: cfg.phong_ban,
      cot: columns.map((c) => c.name), nhan_cot: columns.map((c) => c.label), dong: rows } } })
  }

  // Nothing is kept when the first read fails: the administrator fixes the link and sends it again.
  async function add(body, user) {
    const cfg = { ten: text(body?.ten, 100), phong_ban: text(body?.phong_ban, 100), url: text(body?.url, 2000), token: text(body?.token, 4000) || null }
    if (!cfg.ten || cfg.ten.length > 100) throw new HttpError(400, 'Tên nguồn phải có, tối đa 100 ký tự')
    if (!cfg.phong_ban || cfg.phong_ban.length > 100) throw new HttpError(400, 'Phòng ban phải có, tối đa 100 ký tự')
    if (cfg.url.length > 2000) throw new HttpError(400, 'Link dài quá 2.000 ký tự')
    if (cfg.token && !/^[\x21-\x7e]{1,4000}$/.test(cfg.token)) throw new HttpError(400, 'Token chỉ gồm chữ, số và ký hiệu, không có khoảng trắng')
    cfg.slug = slugOf(cfg.ten)
    const svc = await bffToken()
    if ((await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(cfg.slug)}&select=slug`)).length) throw new HttpError(409, `Đã có nguồn tên "${cfg.ten}"; hãy đặt tên khác`)
    const rows = await load(svc, cfg)
    await gw(svc, '/data/nguon_ngoai', { method: 'POST', prefer: 'return=minimal', body: { ...cfg, doc_luc: iso(), so_dong: rows, tao_boi: user.username } })
    return { slug: cfg.slug, view: `ngoai_${cfg.slug}`, rows }
  }

  // { rows } or { error }: a failed read is a state of the source, not a failed request.
  async function refresh(slug) {
    const svc = await bffToken()
    const [cfg] = await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(slug)}&select=slug,ten,phong_ban,url,token`)
    if (!cfg) throw new HttpError(404, 'Không có nguồn này')
    try {
      const rows = await load(svc, cfg)
      await patch(svc, slug, { doc_luc: iso(), so_dong: rows, loi: null, loi_luc: null })
      touch()
      return { slug, rows, error: null }
    } catch (e) {
      const error = e instanceof HttpError ? e.message : 'Không nạp được dữ liệu vào cơ sở dữ liệu'
      log.warn({ err: e.message, detail: e.detail, slug }, 'csv source read failed, the last data is kept')
      await patch(svc, slug, { loi: error, loi_luc: iso() })
      return { slug, rows: null, error }
    }
  }

  async function refreshAll() {
    for (const { slug } of await gw(await bffToken(), '/data/nguon_ngoai?select=slug&order=slug')) await refresh(slug)
  }

  // What the map shows: never the token, only whether there is one.
  async function list(svc) {
    return (await gw(svc, '/data/nguon_ngoai?select=slug,ten,phong_ban,url,token,doc_luc,so_dong,loi,loi_luc&order=slug')).map((r) => ({
      slug: r.slug, view: `ngoai_${r.slug}`, ten: r.ten, phong_ban: r.phong_ban, url: r.url, coToken: Boolean(r.token),
      docLuc: r.doc_luc, soDong: r.so_dong, loi: r.loi, loiLuc: r.loi_luc }))
  }

  function start() {
    setInterval(() => refreshAll().catch((e) => log.warn({ err: e.message }, 'csv sources refresh failed')), REFRESH_MS).unref?.()
  }
  return { add, refresh, refreshAll, list, start }
}
